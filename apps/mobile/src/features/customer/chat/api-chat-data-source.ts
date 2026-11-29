/**
 * Real API `ChatDataSource` (Task 10J) — request-scoped 1:1 chat.
 *
 * Endpoints (docs/07 §11, all authenticated, HTTP only — no realtime):
 * - GET /service-requests/:id/conversation — lazily-created 1:1
 *   conversation (participants derived server-side from the request),
 * - GET /conversations/:id/messages — newest-first paginated history,
 * - POST /conversations/:id/messages — send; sender identity is the
 *   verified JWT subject and is NEVER taken from the client payload.
 *
 * The existing UI opens the dialog with the tracking key
 * `req-chat-<requestId>` (Batch-E contract); this adapter resolves
 * that key to the real conversation server-side. Sender sides are
 * derived by comparing `senderUserId` with the signed-in user id from
 * the auth store — the server remains the sender authority.
 */

import { getApi } from '../../../lib/api-client';
import { formatArTime } from '../../../lib/api-format';
import { buildQuery, drainPages } from '../../../lib/api-query';
import { useAuthStore } from '../../../lib/auth-store';

import { ChatSendError } from './mock-chat-data-source';

import type { ChatDataSource, ChatMessage, ChatRole } from './chat-types';
import type { ConversationDto, MessageDto } from '@khabir/shared-types';

export { ChatSendError };

const CHAT_KEY_PREFIX = 'req-chat-';
const PRODUCT_KEY_PREFIX = 'product-chat-';
const CONVERSATION_KEY_PREFIX = 'conv-';
const LOAD_FALLBACK_AR = 'تعذر تحميل المحادثة. تحقق من الاتصال وحاول مجددًا';

/** Extract the service-request id from the UI conversation key. */
export function requestIdFromChatKey(conversationId: string): string {
  return conversationId.startsWith(CHAT_KEY_PREFIX)
    ? conversationId.slice(CHAT_KEY_PREFIX.length)
    : conversationId;
}

export class ApiChatDataSource implements ChatDataSource {
  private readonly conversations = new Map<string, Promise<string>>();

  /**
   * Resolve (and cache) a conversation id from a UI key:
   *   • `req-chat-<requestId>`     → service-request conversation,
   *   • `product-chat-<productId>` → product ↔ merchant conversation,
   *   • `conv-<conversationId>`    → an already-known conversation id.
   */
  private conversationIdFor(key: string): Promise<string> {
    const cached = this.conversations.get(key);
    if (cached !== undefined) return cached;
    let promise: Promise<string>;
    if (key.startsWith(CHAT_KEY_PREFIX)) {
      const requestId = key.slice(CHAT_KEY_PREFIX.length);
      promise = getApi()
        .request<ConversationDto>('GET', `/service-requests/${requestId}/conversation`)
        .then((res) => res.data.id);
    } else if (key.startsWith(PRODUCT_KEY_PREFIX)) {
      const productId = key.slice(PRODUCT_KEY_PREFIX.length);
      promise = getApi()
        .request<ConversationDto>('GET', `/products/${productId}/conversation`)
        .then((res) => res.data.id);
    } else if (key.startsWith(CONVERSATION_KEY_PREFIX)) {
      promise = Promise.resolve(key.slice(CONVERSATION_KEY_PREFIX.length));
    } else {
      promise = Promise.resolve(key);
    }
    promise = promise.catch((err: unknown) => {
      this.conversations.delete(key); // allow retry on next call
      throw new ChatSendError(toLoadMessage(err));
    });
    this.conversations.set(key, promise);
    return promise;
  }

  async getMessages(input: {
    role: ChatRole;
    conversationId: string;
  }): Promise<ReadonlyArray<ChatMessage>> {
    const conversationId = await this.conversationIdFor(input.conversationId);
    try {
      const messages = await drainPages<MessageDto>((page, limit) =>
        getApi()
          .request<MessageDto[]>(
            'GET',
            `/conversations/${conversationId}/messages${buildQuery({ page, limit })}`,
          )
          .then((res) => ({ items: res.data, meta: res.meta })),
      );
      const myUserId = useAuthStore.getState().user?.id ?? null;
      // API returns newest-first; the dialog renders oldest-first.
      return [...messages]
        .reverse()
        .map((dto) => this.toChatMessage(dto, input.role, myUserId, input.conversationId));
    } catch (err: unknown) {
      if (err instanceof ChatSendError) throw err;
      throw new ChatSendError(toLoadMessage(err));
    }
  }

  async sendMessage(input: {
    role: ChatRole;
    conversationId: string;
    textAr: string;
  }): Promise<ChatMessage> {
    const conversationId = await this.conversationIdFor(input.conversationId);
    try {
      const res = await getApi().request<MessageDto>(
        'POST',
        `/conversations/${conversationId}/messages`,
        // Sender identity is server-derived from the JWT (never sent).
        { body: input.textAr },
      );
      return this.toChatMessage(res.data, input.role, res.data.senderUserId, input.conversationId);
    } catch (err: unknown) {
      if (err instanceof ChatSendError) throw err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? (err as { status?: unknown }).status
          : undefined;
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined;
      // The API refuses writes on a rejected request's conversation.
      if (status === 409 || code === 'INVALID_STATE_TRANSITION') {
        throw new ChatSendError(
          'هذه المحادثة للقراءة فقط. تم رفض الطلب ولا يمكن إرسال رسائل جديدة.',
        );
      }
      throw new ChatSendError(
        err instanceof Error && err.message.includes('2000')
          ? 'الرسالة أطول من الحد المسموح'
          : 'فشل إرسال الرسالة. تحقق من الاتصال وحاول مجددًا',
      );
    }
  }

  private toChatMessage(
    dto: MessageDto,
    role: ChatRole,
    myUserId: string | null,
    uiConversationId: string,
  ): ChatMessage {
    const mine = dto.senderUserId === myUserId;
    return {
      id: dto.id,
      conversationId: uiConversationId,
      // Own messages render on the signed-in side; the peer is the other
      // side of the 1:1 conversation (server-authorized).
      sender: mine ? role : role === 'customer' ? 'technician' : 'customer',
      textAr: dto.body,
      timeAr: formatArTime(dto.createdAt),
      status: 'sent',
    };
  }
}

function toLoadMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim().length > 0) return err.message;
  return LOAD_FALLBACK_AR;
}
