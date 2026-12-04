/**
 * Async chunk entry for the messages/chat area (all three roles).
 *
 * The three messages routes lazy-import THIS module: the conversation
 * screens and the shared `ChatDialog` (imported by the store product
 * detail, order tracking and active service screens too) are emitted
 * ONCE here instead of being duplicated into every screen chunk that
 * opens a chat.
 */

export { default as CustomerMessagesRouteScreen } from '@/features/customer/messages/conversations-screen';
export { default as MerchantMessagesRouteScreen } from '@/features/merchant/messages/merchant-messages-screen';
export { default as TechnicianMessagesRouteScreen } from '@/features/technician/messages/technician-messages-screen';
