/**
 * Contextual chat dialog (Batch E) — docs/04_UI_UX.md §21 pattern:
 * dismissible modal over the current service context with scrim,
 * technician header, close control, conversation area, composer,
 * and send button. Closing never leaves the tracking screen.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { reactNativeAppState } from './chat-app-state';
import { useChatViewModel } from './use-chat-view-model';

import type { ChatDataSource, ChatMessage, ChatRole } from './chat-types';

import { BrandImage } from '@/ui/brand-image';
import { Icon } from '@/ui/icon';
import { type } from '@/ui/typography';

export function ChatDialog({
  visible,
  onClose,
  conversationId,
  technicianNameAr,
  serviceTitle,
  source,
  role = 'customer',
  peerNameAr,
  readOnly = false,
}: {
  visible: boolean;
  onClose: () => void;
  conversationId: string;
  technicianNameAr: string;
  serviceTitle?: string;
  source?: ChatDataSource;
  /** Signed-in side of the 1:1 conversation. Defaults to `customer`. */
  role?: ChatRole;
  /** Display name of the other participant; falls back to `technicianNameAr`. */
  peerNameAr?: string;
  /** Rejected request: history stays readable, composer is hidden. */
  readOnly?: boolean;
}) {
  const peer = peerNameAr ?? technicianNameAr;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      accessibilityLabel={`محادثة مع ${peer}`}
      onRequestClose={onClose}
    >
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          {visible ? (
            <ChatBody
              conversationId={conversationId}
              technicianNameAr={peer}
              serviceTitle={serviceTitle}
              onClose={onClose}
              source={source}
              role={role}
              readOnly={readOnly}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

export function ChatBody({
  conversationId,
  technicianNameAr,
  serviceTitle,
  onClose,
  source,
  role = 'customer',
  readOnly = false,
}: {
  conversationId: string;
  technicianNameAr: string;
  serviceTitle?: string;
  onClose: () => void;
  source?: ChatDataSource;
  role?: ChatRole;
  readOnly?: boolean;
}) {
  const focusRef = useRef(true);
  const firstFocus = useRef(true);
  const isFocused = useCallback(() => focusRef.current, []);
  const vm = useChatViewModel(conversationId, role, source, reactNativeAppState, isFocused);
  const scrollRef = useRef<ScrollView>(null);
  const refresh = vm.refresh;

  // No polling while the dialog's screen is blurred. Returning to the
  // screen refreshes immediately instead of waiting for the next tick.
  useFocusEffect(
    useCallback(() => {
      const isFirst = firstFocus.current;
      firstFocus.current = false;
      focusRef.current = true;
      if (!isFirst) refresh();
      return () => {
        focusRef.current = false;
      };
    }, [refresh]),
  );

  return (
    <View style={styles.body}>
      <View style={styles.header}>
        <View style={styles.headerIdentity}>
          <BrandImage name="technician" size={46} style={styles.headerAvatar} />
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{technicianNameAr}</Text>
            <Text style={styles.headerSub}>{serviceTitle ?? 'محادثة الطلب الحالي'}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق المحادثة"
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Icon name="x" size={20} color={color.surface.base} accessible={false} />
        </Pressable>
      </View>

      <View style={styles.history}>
        {vm.loadStatus === 'loading' ? (
          <ActivityIndicator accessibilityLabel="جارٍ تحميل المحادثة" color={color.brand.navy} />
        ) : null}
        {vm.loadStatus === 'error' ? (
          <View style={styles.center}>
            <Text accessibilityRole="alert" style={styles.errorText}>
              تعذر تحميل المحادثة
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إعادة تحميل المحادثة"
              onPress={vm.reload}
              style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>إعادة المحاولة</Text>
            </Pressable>
          </View>
        ) : null}
        {vm.loadStatus === 'loaded' ? (
          vm.messages.length === 0 ? (
            <View style={styles.center}>
              <View style={styles.emptyScene}>
                <BrandImage name="messages" size={84} />
              </View>
              <Text style={styles.emptyTitle}>ابدأ المحادثة</Text>
              <Text style={styles.muted}>
                {role === 'merchant'
                  ? 'لا توجد رسائل بعد. رد على استفسار العميل.'
                  : role === 'technician'
                    ? 'لا توجد رسائل بعد. تواصل مع العميل لتأكيد الوصول أو تفاصيل الخدمة.'
                    : 'لا توجد رسائل بعد. اسأل الفني عن موعد الوصول أو تفاصيل الخدمة.'}
              </Text>
            </View>
          ) : (
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.messages}
              showsVerticalScrollIndicator={false}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            >
              {vm.messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  role={role}
                  onRetry={() => vm.retryFailed(message.id)}
                />
              ))}
            </ScrollView>
          )
        ) : null}
      </View>

      {readOnly ? (
        <View style={styles.readOnlyNotice} accessibilityRole="alert">
          <Icon name="lock" size={18} color={color.error.ink} accessible={false} />
          <Text style={styles.readOnlyText}>
            هذه المحادثة للقراءة فقط. تم رفض الطلب، ويمكنك إنشاء طلب جديد مع فني آخر.
          </Text>
        </View>
      ) : (
        <>
          {vm.sendError !== null ? (
            <Text accessibilityRole="alert" style={styles.sendError}>
              {vm.sendError}
            </Text>
          ) : null}
          <View style={styles.composer}>
            <TextInput
              accessibilityLabel="اكتب رسالتك"
              placeholder="اكتب رسالتك…"
              placeholderTextColor={color.text.secondary}
              value={vm.draft}
              onChangeText={vm.setDraft}
              style={styles.input}
              textAlign="right"
              multiline
              editable={!vm.sending}
              returnKeyType="send"
              blurOnSubmit={false}
              onSubmitEditing={vm.send}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إرسال الرسالة"
              accessibilityState={{ disabled: vm.draft.trim().length === 0 || vm.sending }}
              onPress={vm.send}
              disabled={vm.draft.trim().length === 0 || vm.sending}
              style={({ pressed }) => [
                styles.send,
                (vm.draft.trim().length === 0 || vm.sending) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              {vm.sending ? (
                <ActivityIndicator color={color.surface.base} size="small" />
              ) : (
                <Icon
                  name="send"
                  size={20}
                  color={color.surface.base}
                  style={styles.sendIcon}
                  accessible={false}
                />
              )}
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function MessageBubble({
  message,
  role,
  onRetry,
}: {
  message: ChatMessage;
  role: ChatRole;
  onRetry: () => void;
}) {
  const outgoing = message.sender === role;
  return (
    <View style={[styles.bubbleRow, outgoing ? styles.outgoingRow : styles.incomingRow]}>
      <View
        accessibilityLabel={`${outgoing ? 'رسالتك' : 'رسالة الطرف الآخر'}: ${message.textAr}، ${message.timeAr}${
          message.status === 'error'
            ? '، فشل الإرسال'
            : message.status === 'sending'
              ? '، جارٍ الإرسال'
              : ''
        }`}
        style={[styles.bubble, outgoing ? styles.outgoing : styles.incoming]}
      >
        <Text style={[styles.bubbleText, outgoing ? styles.outgoingText : styles.incomingText]}>
          {message.textAr}
        </Text>
        <Text style={[styles.bubbleTime, outgoing ? styles.outgoingText : styles.incomingText]}>
          {message.timeAr}
          {message.status === 'sending' ? ' · جارٍ الإرسال…' : ''}
        </Text>
        {message.status === 'error' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إعادة إرسال الرسالة"
            onPress={onRetry}
            style={styles.bubbleRetry}
          >
            <Icon name="rotate-ccw" size={13} color={color.brand.gold} />
            <Text style={styles.bubbleRetryText}>إعادة الإرسال</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: color.overlay.scrim,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: color.surface.subtle,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '85%',
    minHeight: '60%',
  },
  body: {
    flex: 1,
    padding: spacing[4],
    gap: spacing[3],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.brand.navy,
    borderRadius: radius.lg,
    padding: spacing[4],
  },
  headerText: {
    flex: 1,
  },
  headerIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  headerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: color.brand.gold,
    backgroundColor: color.brand.navyDeep,
  },
  emptyScene: {
    width: 120,
    height: 120,
    borderRadius: radius.lg,
    backgroundColor: color.surface.subtle,
    borderWidth: 1,
    borderColor: color.border.default,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: spacing[2],
  },
  headerTitle: {
    ...type.h3,
    color: color.surface.base,
    textAlign: 'right',
  },
  headerSub: {
    ...type.caption,
    color: color.brand.goldSoft,
    marginTop: spacing[1],
    textAlign: 'right',
  },
  close: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  history: {
    flex: 1,
    minHeight: 200,
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    gap: spacing[2],
  },
  messages: {
    gap: spacing[2],
    paddingVertical: spacing[2],
    flexGrow: 1,
    justifyContent: 'flex-start',
  },
  bubbleRow: {
    flexDirection: 'row',
  },
  incomingRow: {
    justifyContent: 'flex-start',
  },
  outgoingRow: {
    justifyContent: 'flex-end',
  },
  bubble: {
    maxWidth: '80%',
    borderRadius: radius.lg,
    padding: spacing[3],
  },
  incoming: {
    backgroundColor: color.surface.base,
    borderWidth: 1,
    borderColor: color.border.default,
  },
  outgoing: {
    backgroundColor: color.brand.navy,
  },
  bubbleText: {
    ...type.body,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  incomingText: {
    color: color.text.primary,
  },
  outgoingText: {
    color: color.surface.base,
  },
  bubbleTime: {
    ...type.caption,
    marginTop: spacing[1],
    textAlign: 'right',
    opacity: 0.8,
  },
  bubbleRetry: {
    marginTop: spacing[1],
    minHeight: 44,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  bubbleRetryText: {
    ...type.label,
    color: color.brand.goldInk,
  },
  sendError: {
    ...type.caption,
    color: color.error.ink,
    textAlign: 'right',
  },
  readOnlyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: color.error.soft,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  readOnlyText: {
    ...type.caption,
    flex: 1,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  errorText: {
    ...type.bodyMedium,
    color: color.error.ink,
  },
  muted: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'center',
  },
  retry: {
    backgroundColor: color.brand.navy,
    borderRadius: radius.md,
    minHeight: 44,
    paddingHorizontal: spacing[5],
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    ...type.bodyMedium,
    color: color.surface.base,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing[2],
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: color.border.default,
    borderRadius: radius.lg,
    backgroundColor: color.surface.base,
    color: color.text.primary,
    ...type.body,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    minHeight: 52,
    maxHeight: 120,
  },
  send: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: color.brand.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  sendIcon: {
    transform: [{ scaleX: -1 }],
  },
});
