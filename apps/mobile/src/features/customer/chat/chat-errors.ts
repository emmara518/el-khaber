/**
 * Chat error types shared by the real and mock adapters.
 *
 * Lives apart from `mock-chat-data-source` so the production bundle can
 * depend on the error identity without pulling the mock seed data
 * (conversations, echo replies) into shipped code.
 */

export class ChatSendError extends Error {
  constructor(message = 'فشل إرسال الرسالة. تحقق من الاتصال وحاول مجددًا') {
    super(message);
    this.name = 'ChatSendError';
  }
}
