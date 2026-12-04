/**
 * Mock `ConversationsDataSource` (Batch A).
 *
 * Identities match the Home + Requests fixtures (محمد عبد الله /
 * order-001) so threads read as continuations of real orders.
 */

import { type ConversationsDataSource, type ConversationsViewModel } from './conversations-types';

const CONVERSATIONS_FIXTURE: ConversationsViewModel = {
  conversations: [
    {
      id: 'conv-001',
      technicianNameAr: 'محمد عبد الله',
      initialsAr: 'م',
      avatarUrl: null,
      lastMessageAr: 'تم تغيير القطعة، الغسالة تعمل الآن بشكل طبيعي',
      timeAr: '٢:٣٠ م',
      unreadCount: 2,
      orderRefAr: 'طلب رقم SR-2024-1258',
      online: true,
    },
    {
      id: 'conv-002',
      technicianNameAr: 'سامي محمود',
      initialsAr: 'س',
      avatarUrl: null,
      lastMessageAr: 'سأصل خلال نصف ساعة تقريبًا',
      timeAr: '١:١٥ م',
      unreadCount: 0,
      orderRefAr: 'صيانة مكيف سبليت',
      online: true,
    },
    {
      id: 'conv-003',
      technicianNameAr: 'أحمد الجمال',
      initialsAr: 'أ',
      avatarUrl: null,
      lastMessageAr: 'شكرًا لك، تم إغلاق الطلب بنجاح',
      timeAr: 'أمس',
      unreadCount: 0,
      orderRefAr: 'تنظيف فلتر الغسالة',
      online: false,
    },
  ],
};

export class MockConversationsDataSource implements ConversationsDataSource {
  async getConversations(_input: { role: 'customer' }): Promise<ConversationsViewModel> {
    return JSON.parse(JSON.stringify(CONVERSATIONS_FIXTURE)) as ConversationsViewModel;
  }
}
