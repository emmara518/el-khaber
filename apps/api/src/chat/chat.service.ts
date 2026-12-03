/**
 * Chat service (Task 10H; extended for merchant product conversations, Phase D).
 * Source: docs/07_API.md §11; docs/06_DATABASE.md §15.
 *
 * Architecture: ONE shared chat domain. A conversation is scoped to EITHER:
 *   • a service request (participants = the request customer + technician), OR
 *   • a product (participants = the initiating customer/technician + the
 *     merchant who owns the product).
 * There are no arbitrary user-to-user conversations. Conversations are created
 * lazily on first access.
 *
 * Authorization is enforced server-side:
 *   • service-request conversations → membership derived from the request,
 *   • product conversations → the caller must hold a participant row.
 * Speaking (send) always uses the verified JWT subject as sender.
 *
 * NO realtime: HTTP persistence/read/send only. Opening a conversation marks
 * the peer's messages read (server-authoritative unread counts).
 */

import { buildPageMeta } from '@khabir/shared-types';
import { Injectable, NotFoundException } from '@nestjs/common';

import { ConflictException, isUniqueConstraintError } from '../common/errors';
import { PrismaService } from '../database/prisma.service';
import { isConversationReadOnly } from '../service-requests/request-state';

import type { ConversationDto, ConversationSummaryDto, MessageDto } from './types';
import type { SendMessageInput } from '@khabir/shared-validation';
import type { Prisma, ServiceRequestStatus } from '@prisma/client';

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  senderUserId: true,
  messageType: true,
  body: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

interface RequestUserRef {
  id: string;
  role: 'customer' | 'technician' | 'merchant';
}

/** Arabic label for a peer participant role (no invented identity). */
function peerLabelForRole(roleSnapshot: string | null): string {
  if (roleSnapshot === 'technician') return 'فني';
  return 'عميل';
}

/** Rows resolved for the whole inbox page (batched, in-memory keyed). */
interface InboxIdentityData {
  requests: Map<
    string,
    {
      customerId: string;
      technicianId: string | null;
      problemTitle: string | null;
      problemDescription: string | null;
    }
  >;
  products: Map<string, { nameAr: string | null; merchantId: string }>;
  technicianById: Map<string, { displayName: string | null; avatarUrl: string | null }>;
  technicianByUserId: Map<string, { displayName: string | null; avatarUrl: string | null }>;
  customerAvatars: Map<string, string | null>;
  merchants: Map<string, { businessName: string | null; logoUrl: string | null }>;
  peerRoles: Map<string, string>;
  unreadByConversation: Map<string, number>;
  participantsByConversation: Map<string, Array<{ userId: string; roleSnapshot: string | null }>>;
  lastMessageByConversation: Map<string, { body: string | null; createdAt: Date }>;
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(key(row));
    if (list === undefined) {
      map.set(key(row), [row]);
    } else {
      list.push(row);
    }
  }
  return map;
}

/** Newest-first rows → one row per conversation (deterministic id tiebreak). */
function firstPerConversation(
  rows: Array<{ conversationId: string; body: string | null; createdAt: Date }>,
): Map<string, { body: string | null; createdAt: Date }> {
  const map = new Map<string, { body: string | null; createdAt: Date }>();
  for (const row of rows) {
    if (!map.has(row.conversationId)) {
      map.set(row.conversationId, { body: row.body, createdAt: row.createdAt });
    }
  }
  return map;
}

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveTechnicianProfileId(userId: string): Promise<string | null> {
    const profile = await this.prisma.technicianProfile.findFirst({
      where: { userId },
      select: { id: true },
    });
    return profile?.id ?? null;
  }

  /**
   * Participant check derived from the REQUEST (never from the
   * conversation id alone): the customer owner or the targeted/assigned
   * technician. Returns the request row when authorized.
   */
  private async authorizeParticipant(
    user: RequestUserRef,
    serviceRequestId: string,
  ): Promise<
    Prisma.ServiceRequestGetPayload<{
      select: { id: true; customerId: true; technicianId: true; status: true };
    }>
  > {
    if (user.role === 'customer') {
      const request = await this.prisma.serviceRequest.findFirst({
        where: { id: serviceRequestId, customerId: user.id },
        select: { id: true, customerId: true, technicianId: true, status: true },
      });
      if (request !== null) {
        return request;
      }
      throw new NotFoundException('Conversation not found');
    }
    if (user.role === 'technician') {
      const profileId = await this.resolveTechnicianProfileId(user.id);
      if (profileId !== null) {
        const request = await this.prisma.serviceRequest.findFirst({
          where: { id: serviceRequestId, technicianId: profileId },
          select: { id: true, customerId: true, technicianId: true, status: true },
        });
        if (request !== null) {
          return request;
        }
      }
      throw new NotFoundException('Conversation not found');
    }
    // Merchants have no service-request participation.
    throw new NotFoundException('Conversation not found');
  }

  private async conversationDto(
    conversationId: string,
    requestStatus: ServiceRequestStatus | null,
  ): Promise<ConversationDto> {
    const row = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
      select: { id: true, serviceRequestId: true, productId: true, createdAt: true },
    });
    return {
      id: row.id,
      serviceRequestId: row.serviceRequestId,
      productId: row.productId,
      requestStatus,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /**
   * Returns the request's conversation, creating it (plus participant
   * rows) on first access. Lazy creation is the documented
   * Tracking/Active Service → Chat flow; no arbitrary conversations exist.
   */
  async getForRequest(user: RequestUserRef, serviceRequestId: string): Promise<ConversationDto> {
    const request = await this.authorizeParticipant(user, serviceRequestId);

    const existing = await this.prisma.conversation.findFirst({
      where: { serviceRequestId },
    });
    if (existing !== null) {
      return this.conversationDto(existing.id, request.status);
    }

    // Participants: the request customer + the request technician's account.
    const technicianProfile =
      request.technicianId === null
        ? null
        : await this.prisma.technicianProfile.findFirst({
            where: { id: request.technicianId },
            select: { userId: true },
          });
    let created: { id: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const conversation = await tx.conversation.create({
          data: { serviceRequestId },
        });
        const participants: Array<{
          conversationId: string;
          userId: string;
          roleSnapshot: string;
        }> = [
          { conversationId: conversation.id, userId: request.customerId, roleSnapshot: 'customer' },
        ];
        if (technicianProfile !== null) {
          participants.push({
            conversationId: conversation.id,
            userId: technicianProfile.userId,
            roleSnapshot: 'technician',
          });
        }
        for (const participant of participants) {
          await tx.conversationParticipant.create({ data: participant });
        }
        return conversation;
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      const existingRow = await this.prisma.conversation.findFirst({
        where: { serviceRequestId },
        select: { id: true },
      });
      if (existingRow === null) {
        throw error;
      }
      return this.conversationDto(existingRow.id, request.status);
    }
    return this.conversationDto(created.id, request.status);
  }

  /**
   * Returns (or lazily creates) the caller's conversation with the merchant
   * who owns `productId`. Customers and technicians may initiate; the
   * merchant is the other participant. Idempotent per (product, initiator).
   */
  async getForProduct(user: RequestUserRef, productId: string): Promise<ConversationDto> {
    if (user.role !== 'customer' && user.role !== 'technician') {
      // Only the buyer side initiates a product conversation.
      throw new NotFoundException('Conversation not found');
    }
    const product = await this.prisma.product.findFirst({
      where: { id: productId, status: 'active' },
      select: { id: true, merchantId: true },
    });
    if (product === null) {
      throw new NotFoundException('Product not found');
    }
    const merchant = await this.prisma.merchantProfile.findFirst({
      where: { id: product.merchantId },
      select: { userId: true },
    });
    if (merchant === null) {
      throw new NotFoundException('Product not found');
    }

    const existing = await this.prisma.conversation.findFirst({
      where: { productId, initiatorUserId: user.id },
      select: { id: true },
    });
    if (existing !== null) {
      return this.conversationDto(existing.id, null);
    }

    let created: { id: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const conversation = await tx.conversation.create({
          data: { productId, initiatorUserId: user.id },
        });
        await tx.conversationParticipant.create({
          data: { conversationId: conversation.id, userId: user.id, roleSnapshot: user.role },
        });
        await tx.conversationParticipant.create({
          data: {
            conversationId: conversation.id,
            userId: merchant.userId,
            roleSnapshot: 'merchant',
          },
        });
        return conversation;
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      const existingRow = await this.prisma.conversation.findFirst({
        where: { productId, initiatorUserId: user.id },
        select: { id: true },
      });
      if (existingRow === null) {
        throw error;
      }
      return this.conversationDto(existingRow.id, null);
    }
    return this.conversationDto(created.id, null);
  }

  /**
   * The caller's conversations (any type), newest activity first.
   * Paginated (docs/07_API.md §19): the inbox list is bounded per page.
   *
   * Latency chain (perf-remediation): the previous per-conversation
   * fan-out (participants + last message + unread count + a sequential
   * 1–3 query identity chain, for EVERY row) is replaced by two fixed
   * concurrent waves of `in`-filtered batch reads + `groupBy` aggregates.
   * The cost is INDEPENDENT of the page size instead of ~5 queries × page
   * size against a cross-region database. In-memory assembly replicates
   * the previous per-row resolution exactly (same fallback labels, same
   * role branching, same context titles); the only refinement is a
   * deterministic `id DESC` tiebreak for same-timestamp last messages
   * (the previous per-row read left the tie to storage order).
   */
  async listConversations(
    user: RequestUserRef,
    query: { page: number; limit: number },
  ): Promise<{ items: ConversationSummaryDto[]; meta: ReturnType<typeof buildPageMeta> }> {
    const participations = await this.prisma.conversationParticipant.findMany({
      where: { userId: user.id },
      select: { conversationId: true },
    });
    const ids = participations.map((p) => p.conversationId);
    if (ids.length === 0) {
      return { items: [], meta: buildPageMeta(query.page, query.limit, 0) };
    }
    const where: Prisma.ConversationWhereInput = { id: { in: ids } };
    const [total, conversations] = await Promise.all([
      this.prisma.conversation.count({ where }),
      this.prisma.conversation.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: { id: true, serviceRequestId: true, productId: true, updatedAt: true },
      }),
    ]);
    if (conversations.length === 0) {
      return { items: [], meta: buildPageMeta(query.page, query.limit, total) };
    }
    const pageIds = conversations.map((c) => c.id);
    const requestIds = conversations
      .map((c) => c.serviceRequestId)
      .filter((id): id is string => id !== null);
    const productIds = conversations
      .map((c) => c.productId)
      .filter((id): id is string => id !== null);

    // Wave 1 — everything derivable from the page ids alone.
    const [participantRows, requestRows, productRows, unreadRows, lastStampRows] =
      await Promise.all([
        this.prisma.conversationParticipant.findMany({
          where: { conversationId: { in: pageIds } },
          select: { conversationId: true, userId: true, roleSnapshot: true },
        }),
        requestIds.length > 0
          ? this.prisma.serviceRequest.findMany({
              where: { id: { in: requestIds } },
              select: {
                id: true,
                customerId: true,
                technicianId: true,
                problemTitle: true,
                problemDescription: true,
              },
            })
          : Promise.resolve([]),
        productIds.length > 0
          ? this.prisma.product.findMany({
              where: { id: { in: productIds } },
              select: { id: true, nameAr: true, merchantId: true },
            })
          : Promise.resolve([]),
        this.prisma.message.groupBy({
          by: ['conversationId'],
          where: {
            conversationId: { in: pageIds },
            readAt: null,
            senderUserId: { not: user.id },
          },
          _count: { _all: true },
        }),
        this.prisma.message.groupBy({
          by: ['conversationId'],
          where: { conversationId: { in: pageIds } },
          _max: { createdAt: true },
        }),
      ]);

    // Wave 2 — reads keyed by wave-1 results. Peer roles (merchant view of
    // product threads) arrive here; both candidate identity profiles for a
    // peer are fetched speculatively so the wave stays single-roundtrip.
    const peerUserIds = [
      ...new Set(
        participantRows
          .map((p) => p.userId)
          .filter((id) => id !== user.id),
      ),
    ];
    const technicianProfileIds = [
      ...new Set(
        requestRows
          .map((r) => r.technicianId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const customerUserIds = [
      ...new Set([
        ...requestRows.map((r) => r.customerId),
        ...peerUserIds,
      ]),
    ];
    const merchantIds = [...new Set(productRows.map((p) => p.merchantId))];
    const lastMessagePairs = lastStampRows
      .map((row) => ({ conversationId: row.conversationId, createdAt: row._max.createdAt }))
      .filter((p): p is { conversationId: string; createdAt: Date } => p.createdAt !== null);

    const [peerUserRows, techByIdRows, techByUserRows, customerRows, merchantRows, lastMessageRows] =
      await Promise.all([
        peerUserIds.length > 0
          ? this.prisma.user.findMany({ where: { id: { in: peerUserIds } }, select: { id: true, role: true } })
          : Promise.resolve([]),
        technicianProfileIds.length > 0
          ? this.prisma.technicianProfile.findMany({
              where: { id: { in: technicianProfileIds } },
              select: { id: true, userId: true, displayName: true, avatarUrl: true },
            })
          : Promise.resolve([]),
        peerUserIds.length > 0
          ? this.prisma.technicianProfile.findMany({
              where: { userId: { in: peerUserIds } },
              select: { id: true, userId: true, displayName: true, avatarUrl: true },
            })
          : Promise.resolve([]),
        customerUserIds.length > 0
          ? this.prisma.customerProfile.findMany({
              where: { userId: { in: customerUserIds } },
              select: { userId: true, avatarUrl: true },
            })
          : Promise.resolve([]),
        merchantIds.length > 0
          ? this.prisma.merchantProfile.findMany({
              where: { id: { in: merchantIds } },
              select: { id: true, businessName: true, logoUrl: true },
            })
          : Promise.resolve([]),
        lastMessagePairs.length > 0
          ? this.prisma.message.findMany({
              where: { OR: lastMessagePairs },
              select: { conversationId: true, body: true, createdAt: true, id: true },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            })
          : Promise.resolve([]),
      ]);

    const data: InboxIdentityData = {
      requests: new Map(requestRows.map((r) => [r.id, r])),
      products: new Map(productRows.map((p) => [p.id, p])),
      technicianById: new Map(techByIdRows.map((t) => [t.id, t])),
      technicianByUserId: new Map(techByUserRows.map((t) => [t.userId, t])),
      customerAvatars: new Map(customerRows.map((c) => [c.userId, c.avatarUrl])),
      merchants: new Map(merchantRows.map((m) => [m.id, m])),
      peerRoles: new Map(peerUserRows.map((u) => [u.id, u.role])),
      unreadByConversation: new Map(
        unreadRows.map((row) => [row.conversationId, Number(row._count._all)]),
      ),
      participantsByConversation: groupBy(participantRows, (p) => p.conversationId),
      lastMessageByConversation: firstPerConversation(lastMessageRows),
    };

    const items = conversations.map((conversation) => {
      const participants = data.participantsByConversation.get(conversation.id) ?? [];
      const peer = participants.find((p) => p.userId !== user.id) ?? null;
      const peerIdentity = this.peerIdentityFrom(user, conversation, peer?.userId ?? null, data);
      const lastMessage = data.lastMessageByConversation.get(conversation.id) ?? null;
      return {
        id: conversation.id,
        peerNameAr: peerIdentity.nameAr,
        peerAvatarUrl: peerIdentity.avatarUrl,
        lastMessageAr: lastMessage?.body ?? null,
        lastMessageAt: lastMessage ? lastMessage.createdAt.toISOString() : null,
        unreadCount: data.unreadByConversation.get(conversation.id) ?? 0,
        productId: conversation.productId,
        serviceRequestId: conversation.serviceRequestId,
        contextTitleAr: peerIdentity.contextTitleAr,
        updatedAt: conversation.updatedAt.toISOString(),
      };
    });
    return { items, meta: buildPageMeta(query.page, query.limit, total) };
  }

  /**
   * Pure in-memory replica of the previous per-conversation identity
   * resolution (resolvePeerIdentity): same branches, same Arabic fallback
   * labels, same context-title precedence (problemTitle →
   * problemDescription → product name → none).
   */
  private peerIdentityFrom(
    user: RequestUserRef,
    conversation: { serviceRequestId: string | null; productId: string | null },
    peerUserId: string | null,
    data: InboxIdentityData,
  ): { nameAr: string; avatarUrl: string | null; contextTitleAr: string | null } {
    if (conversation.serviceRequestId !== null) {
      const request = data.requests.get(conversation.serviceRequestId);
      const contextTitleAr = request?.problemTitle ?? request?.problemDescription ?? null;
      if (user.role === 'customer') {
        const tech =
          request?.technicianId !== null && request?.technicianId !== undefined
            ? data.technicianById.get(request.technicianId)
            : undefined;
        return {
          nameAr: tech?.displayName ?? 'فني',
          avatarUrl: tech?.avatarUrl ?? null,
          contextTitleAr,
        };
      }
      if (user.role === 'technician') {
        const avatarUrl =
          request !== undefined ? (data.customerAvatars.get(request.customerId) ?? null) : null;
        return { nameAr: 'عميل', avatarUrl, contextTitleAr };
      }
      return { nameAr: peerLabelForRole(null), avatarUrl: null, contextTitleAr };
    }

    if (conversation.productId !== null) {
      const product = data.products.get(conversation.productId);
      const contextTitleAr = product?.nameAr ?? null;
      if (user.role === 'merchant') {
        if (peerUserId === null) {
          return { nameAr: 'عميل', avatarUrl: null, contextTitleAr };
        }
        if (data.peerRoles.get(peerUserId) === 'technician') {
          const tech = data.technicianByUserId.get(peerUserId);
          return {
            nameAr: tech?.displayName ?? 'فني',
            avatarUrl: tech?.avatarUrl ?? null,
            contextTitleAr,
          };
        }
        const avatarUrl = data.customerAvatars.get(peerUserId) ?? null;
        return { nameAr: 'عميل', avatarUrl, contextTitleAr };
      }
      if (product !== undefined) {
        const merchant = data.merchants.get(product.merchantId);
        return {
          nameAr: merchant?.businessName ?? 'التاجر',
          avatarUrl: merchant?.logoUrl ?? null,
          contextTitleAr,
        };
      }
      return { nameAr: 'التاجر', avatarUrl: null, contextTitleAr };
    }

    return { nameAr: peerLabelForRole(null), avatarUrl: null, contextTitleAr: null };
  }

  /** Access check for message routes: participant-derived, IDOR-safe. */
  private async assertConversationAccess(
    user: RequestUserRef,
    conversationId: string,
  ): Promise<{ serviceRequestId: string | null; productId: string | null }> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId },
      select: { id: true, serviceRequestId: true, productId: true },
    });
    if (conversation === null) {
      throw new NotFoundException('Conversation not found');
    }
    if (conversation.serviceRequestId !== null) {
      await this.authorizeParticipant(user, conversation.serviceRequestId);
      return conversation;
    }
    const participant = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId: user.id },
      select: { id: true },
    });
    if (participant === null) {
      throw new NotFoundException('Conversation not found');
    }
    return conversation;
  }

  /**
   * Bounded, deterministic history (newest first; id tie-break). Opening the
   * conversation marks the peer's messages as read for truthful unread counts.
   */
  async listMessages(
    user: RequestUserRef,
    conversationId: string,
    query: { page: number; limit: number },
  ): Promise<{ items: MessageDto[]; meta: ReturnType<typeof buildPageMeta> }> {
    await this.assertConversationAccess(user, conversationId);

    await this.prisma.message.updateMany({
      where: { conversationId, readAt: null, senderUserId: { not: user.id } },
      data: { readAt: new Date() },
    });

    const { page, limit } = query;
    const where: Prisma.MessageWhereInput = { conversationId };
    const [total, rows] = await Promise.all([
      this.prisma.message.count({ where }),
      this.prisma.message.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: MESSAGE_SELECT,
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        conversationId: r.conversationId,
        senderUserId: r.senderUserId,
        messageType: 'text' as const,
        body: r.body ?? '',
        createdAt: r.createdAt.toISOString(),
      })),
      meta: buildPageMeta(page, limit, total),
    };
  }

  /**
   * Server-authoritative message creation: sender = verified JWT subject.
   *
   * A rejected service request keeps its conversation readable but
   * read-only — no new messages from either participant. Access is still
   * checked first so strangers receive the same 404 as a missing thread.
   */
  async sendMessage(
    user: RequestUserRef,
    conversationId: string,
    input: SendMessageInput,
  ): Promise<MessageDto> {
    const conversation = await this.assertConversationAccess(user, conversationId);

    const row =
      conversation.serviceRequestId === null
        ? await this.prisma.message.create({
            data: {
              conversationId,
              senderUserId: user.id,
              messageType: 'text',
              body: input.body,
            },
            select: MESSAGE_SELECT,
          })
        : await this.prisma.$transaction(
            async (tx) => {
              // Serialize the read-only decision with lifecycle transitions.
              // The rejection transaction updates the same service_request row
              // and therefore holds its row lock until commit. Once rejection
              // commits, this SELECT ... FOR UPDATE observes `rejected` and
              // no message can be inserted.
              const locked = await tx.$queryRaw<Array<{ status: ServiceRequestStatus }>>`
                SELECT status
                FROM "service_requests"
                WHERE id = ${conversation.serviceRequestId}::uuid
                FOR UPDATE
              `;
              const status = locked[0]?.status;
              if (status === undefined) {
                throw new NotFoundException('Conversation not found');
              }
              if (isConversationReadOnly(status)) {
                throw new ConflictException(
                  'Conversation is read-only because the service request was rejected',
                );
              }
              const message = await tx.message.create({
                data: {
                  conversationId,
                  senderUserId: user.id,
                  messageType: 'text',
                  body: input.body,
                },
                select: MESSAGE_SELECT,
              });
              await tx.conversation.updateMany({
                where: { id: conversationId },
                data: { updatedAt: new Date() },
              });
              return message;
            },
            { maxWait: 10_000, timeout: 10_000 },
          );

    if (conversation.serviceRequestId === null) {
      await this.prisma.conversation.updateMany({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
    }

    return {
      id: row.id,
      conversationId: row.conversationId,
      senderUserId: row.senderUserId,
      messageType: 'text' as const,
      body: row.body ?? '',
      createdAt: row.createdAt.toISOString(),
    };
  }
}
