import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ChatService } from '../src/chat/chat.service';

import { readTestDatabaseUrl, withTestPoolLimit } from './real-db-url';

const realDbUrl = withTestPoolLimit(readTestDatabaseUrl());
const hasRealDb = realDbUrl !== '';
const PROBE = 'chat-race';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe.skipIf(!hasRealDb)('rejected chat concurrency (isolated test database)', () => {
  let prisma: PrismaClient;
  let chat: ChatService;
  let customerId = '';
  let conversationId = '';
  let requestId = '';

  beforeAll(async () => {
    if (!hasRealDb) return;
    prisma = new PrismaClient({ datasources: { db: { url: realDbUrl } } });
    chat = new ChatService(prisma as never);
    await clean();
    await seed();
  });

  afterAll(async () => {
    if (!hasRealDb) return;
    await clean();
    await prisma.$disconnect();
  });

  async function clean(): Promise<void> {
    await prisma.serviceRequest.deleteMany({
      where: { customer: { email: { startsWith: `${PROBE}-` } } },
    });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${PROBE}-` } } });
  }

  async function seed(): Promise<void> {
    const customer = await prisma.user.create({
      data: {
        email: `${PROBE}-customer@example.com`,
        passwordHash: 'probe',
        role: 'customer',
        status: 'active',
      },
    });
    const technician = await prisma.user.create({
      data: {
        email: `${PROBE}-technician@example.com`,
        passwordHash: 'probe',
        role: 'technician',
        status: 'active',
      },
    });
    const profile = await prisma.technicianProfile.create({
      data: { userId: technician.id, displayName: PROBE, verificationStatus: 'verified' },
    });
    const category = await prisma.applianceCategory.findFirstOrThrow({ select: { id: true } });
    const location = await prisma.location.create({
      data: { userId: customer.id, label: PROBE, latitude: 24.7, longitude: 46.7 },
    });
    const request = await prisma.serviceRequest.create({
      data: {
        customerId: customer.id,
        technicianId: profile.id,
        applianceCategoryId: category.id,
        locationId: location.id,
        status: 'pending',
        problemTitle: PROBE,
        problemDescription: PROBE,
      },
    });
    requestId = request.id;
    customerId = customer.id;
    const conversation = await prisma.conversation.create({
      data: { serviceRequestId: request.id },
    });
    conversationId = conversation.id;
    await prisma.conversationParticipant.createMany({
      data: [
        { conversationId: conversation.id, userId: customer.id, roleSnapshot: 'customer' },
        { conversationId: conversation.id, userId: technician.id, roleSnapshot: 'technician' },
      ],
    });
  }

  it('blocks a send behind rejection and rejects it after rejection commits', async () => {
    if (!hasRealDb) return;

    const rejection = prisma.$transaction(
      async (tx) => {
        const updated = await tx.serviceRequest.updateMany({
          where: { id: requestId, status: 'pending' },
          data: { status: 'rejected' },
        });
        expect(updated.count).toBe(1);
        await delay(500);
      },
      { maxWait: 10_000, timeout: 20_000 },
    );

    await delay(100);
    const send = chat.sendMessage(
      { id: customerId, role: 'customer' },
      conversationId,
      { body: 'message racing a rejection' },
    );
    const state = await Promise.race([
      send.then(() => 'resolved').catch(() => 'rejected'),
      delay(150).then(() => 'pending'),
    ]);
    expect(state).toBe('pending');

    await rejection;
    await expect(send).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    await expect(prisma.message.count({ where: { conversationId } })).resolves.toBe(0);
    const final = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(final.status).toBe('rejected');
  });

  it('allows a send that acquires the row lock before rejection', async () => {
    if (!hasRealDb) return;

    await prisma.serviceRequest.update({
      where: { id: requestId },
      data: { status: 'pending' },
    });

    const lock = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "service_requests" WHERE id = ${requestId}::uuid FOR UPDATE`;
        await delay(400);
      },
      { maxWait: 10_000, timeout: 20_000 },
    );

    await delay(100);
    const send = chat.sendMessage(
      { id: customerId, role: 'customer' },
      conversationId,
      { body: 'legitimate pre-rejection message' },
    );
    const state = await Promise.race([
      send.then(() => 'resolved').catch(() => 'rejected'),
      delay(150).then(() => 'pending'),
    ]);
    expect(state).toBe('pending');

    await lock;
    await expect(send).resolves.toMatchObject({ body: 'legitimate pre-rejection message' });
    await expect(prisma.message.count({ where: { conversationId } })).resolves.toBe(1);
  });

  it('keeps the rejected conversation readable after the race', async () => {
    if (!hasRealDb) return;
    await prisma.serviceRequest.update({
      where: { id: requestId },
      data: { status: 'rejected' },
    });
    const page = await chat.listMessages(
      { id: customerId, role: 'customer' },
      conversationId,
      { page: 1, limit: 20 },
    );
    expect(page.items.length).toBe(1);
  });
});
