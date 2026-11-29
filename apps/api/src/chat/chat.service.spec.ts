/**
 * Chat authorization tests (DB-free): a rejected service request keeps its
 * conversation readable but read-only for both participants.
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatService } from './chat.service';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const PROFILE = '33333333-3333-4333-8333-333333333333';
const REQUEST = '44444444-4444-4444-8444-444444444444';
const CONVERSATION = '55555555-5555-4555-8555-555555555555';
const PRODUCT = '66666666-6666-4666-8666-666666666666';
const MESSAGE = '77777777-7777-4777-8777-777777777777';

interface Mocks {
  service: ChatService;
  requestStatus: { value: string };
  conversationFindFirst: ReturnType<typeof vi.fn>;
  conversationUpdateMany: ReturnType<typeof vi.fn>;
  messageCreate: ReturnType<typeof vi.fn>;
  messageUpdateMany: ReturnType<typeof vi.fn>;
  participantFindFirst: ReturnType<typeof vi.fn>;
}

function createService(): Mocks {
  const requestStatus = { value: 'rejected' };
  const conversationFindFirst = vi.fn().mockResolvedValue({
    id: CONVERSATION,
    serviceRequestId: REQUEST,
    productId: null,
  });
  const conversationFindUniqueOrThrow = vi.fn().mockResolvedValue({
    id: CONVERSATION,
    serviceRequestId: REQUEST,
    productId: null,
    createdAt: new Date('2026-11-01T09:00:00.000Z'),
  });
  const conversationUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const messageCreate = vi.fn().mockResolvedValue({
    id: MESSAGE,
    conversationId: CONVERSATION,
    senderUserId: CUSTOMER,
    messageType: 'text',
    body: 'مرحبًا',
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
  });
  const messageFindMany = vi.fn().mockResolvedValue([
    {
      id: MESSAGE,
      conversationId: CONVERSATION,
      senderUserId: OTHER,
      messageType: 'text',
      body: 'رسالة سابقة',
      createdAt: new Date('2026-11-01T09:00:00.000Z'),
    },
  ]);
  const messageCount = vi.fn().mockResolvedValue(1);
  const messageUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const participantFindFirst = vi.fn().mockResolvedValue({ id: 'p1' });
  const profileFindFirst = vi.fn().mockResolvedValue({ id: PROFILE });

  const prisma = {
    conversation: {
      findFirst: conversationFindFirst,
      findUniqueOrThrow: conversationFindUniqueOrThrow,
      updateMany: conversationUpdateMany,
    },
    conversationParticipant: { findFirst: participantFindFirst },
    serviceRequest: {
      findFirst: vi.fn(async () => ({
        id: REQUEST,
        customerId: CUSTOMER,
        technicianId: PROFILE,
        status: requestStatus.value,
      })),
      findUnique: vi.fn(async () => ({ status: requestStatus.value })),
    },
    technicianProfile: { findFirst: profileFindFirst },
    message: {
      create: messageCreate,
      findMany: messageFindMany,
      count: messageCount,
      updateMany: messageUpdateMany,
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    $queryRaw: vi.fn(async () => [{ status: requestStatus.value }]),
  };

  return {
    service: new ChatService(prisma as never),
    requestStatus,
    conversationFindFirst,
    conversationUpdateMany,
    messageCreate,
    messageUpdateMany,
    participantFindFirst,
  };
}

describe('rejected conversation is read-only', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('refuses sends from the customer (409, no message row)', async () => {
    await expect(
      mocks.service.sendMessage({ id: CUSTOMER, role: 'customer' }, CONVERSATION, {
        body: 'هل يمكنك إعادة النظر؟',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.messageCreate).not.toHaveBeenCalled();
    expect(mocks.conversationUpdateMany).not.toHaveBeenCalled();
  });

  it('refuses sends from the technician too', async () => {
    await expect(
      mocks.service.sendMessage({ id: OTHER, role: 'technician' }, CONVERSATION, {
        body: 'اعتذر عن الطلب',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
    expect(mocks.messageCreate).not.toHaveBeenCalled();
  });

  it('still returns the message history (read-only, not inaccessible)', async () => {
    const page = await mocks.service.listMessages(
      { id: CUSTOMER, role: 'customer' },
      CONVERSATION,
      { page: 1, limit: 20 },
    );
    expect(page.items).toHaveLength(1);
    expect(mocks.messageUpdateMany).toHaveBeenCalledOnce();
  });

  it('keeps the conversation DTO status visible so clients can render read-only UI', async () => {
    const dto = await mocks.service.getForRequest({ id: CUSTOMER, role: 'customer' }, REQUEST);
    expect(dto.serviceRequestId).toBe(REQUEST);
    expect(dto.requestStatus).toBe('rejected');
  });
});

describe('non-rejected conversations stay writable', () => {
  it('creates a message for an accepted request', async () => {
    const mocks = createService();
    mocks.requestStatus.value = 'accepted';

    const message = await mocks.service.sendMessage(
      { id: CUSTOMER, role: 'customer' },
      CONVERSATION,
      { body: 'شكرًا' },
    );

    expect(mocks.messageCreate).toHaveBeenCalledWith({
      data: {
        conversationId: CONVERSATION,
        senderUserId: CUSTOMER,
        messageType: 'text',
        body: 'شكرًا',
      },
      select: expect.any(Object),
    });
    expect(message.id).toBe(MESSAGE);
  });

  it('keeps product conversations writable (no request status involved)', async () => {
    const mocks = createService();
    mocks.conversationFindFirst.mockResolvedValue({
      id: CONVERSATION,
      serviceRequestId: null,
      productId: PRODUCT,
    });

    const message = await mocks.service.sendMessage(
      { id: CUSTOMER, role: 'customer' },
      CONVERSATION,
      { body: 'هل المنتج متوفر؟' },
    );

    expect(mocks.participantFindFirst).toHaveBeenCalledOnce();
    expect(mocks.messageCreate).toHaveBeenCalledOnce();
    expect(message.id).toBe(MESSAGE);
  });
});
