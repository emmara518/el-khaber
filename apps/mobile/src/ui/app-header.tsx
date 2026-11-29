/**
 * AppHeader — the shared navy identity bar used by every role's
 * top-level screens. Structural only (no photography): notification
 * action, the centred El-Khabir wordmark, and the user context
 * (optional availability pill + avatar initials).
 *
 * Role-neutral by design: Customer, Technician and Merchant differ only
 * in the props they pass, never in a separate header system.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';


import { Icon } from './icon';
import { fontFamily, type } from './typography';
import { UnreadBadge } from './unread-badge';

import { formatArNumber } from '@/lib/api-format';

interface AppHeaderProps {
  /** Centred brand wordmark. Defaults to الخبير. */
  title?: string;
  /** Small line under the wordmark. */
  subtitle?: string;
  /** Optional availability pill label shown next to the avatar. */
  availabilityLabel?: string;
  avatarInitials?: string;
  /** Unread notification count; a badge shows when > 0. */
  notificationCount?: number;
  /** When provided, a back affordance replaces the notifications action. */
  onPressBack?: () => void;
  onPressNotifications?: () => void;
  onPressAvatar?: () => void;
  style?: StyleProp<ViewStyle>;
}

const SLOT = 44;

export function AppHeader({
  title = 'الخبير',
  subtitle = 'صيانة • فنيين • متجر',
  availabilityLabel,
  avatarInitials,
  notificationCount = 0,
  onPressBack,
  onPressNotifications,
  onPressAvatar,
  style,
}: AppHeaderProps) {
  return (
    <SafeAreaView edges={['top']} style={[styles.safe, style]}>
      <View style={styles.row}>
        <View style={styles.slot}>
          {onPressBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="رجوع"
              onPress={onPressBack}
              hitSlop={8}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Icon name="arrow-right" size={18} color={color.brand.navy} />
            </Pressable>
          ) : onPressNotifications ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                notificationCount > 0
                  ? `الإشعارات، ${formatArNumber(notificationCount)} غير مقروء`
                  : 'الإشعارات'
              }
              onPress={onPressNotifications}
              hitSlop={8}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Icon name="bell" size={18} color={color.brand.navy} />
              <UnreadBadge
                count={notificationCount}
                format={(n) => (n > 9 ? `${formatArNumber(9)}+` : formatArNumber(n))}
                style={styles.badge}
              />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.brandSlot}>
          <Text accessibilityRole="header" accessibilityLabel={title} style={styles.wordmark}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.tagline}>{subtitle}</Text> : null}
        </View>

        <View style={[styles.slot, styles.slotEnd]}>
          {availabilityLabel ? (
            <View style={styles.availability}>
              <View style={styles.availabilityDot} />
              <Text style={styles.availabilityText} numberOfLines={1}>
                {availabilityLabel}
              </Text>
            </View>
          ) : null}
          {onPressAvatar || avatarInitials ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="الملف الشخصي"
              onPress={onPressAvatar}
              disabled={!onPressAvatar}
              hitSlop={8}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <View style={styles.avatar}>
                {avatarInitials !== undefined && avatarInitials.trim().length > 0 ? (
                  <Text style={styles.avatarText}>{avatarInitials}</Text>
                ) : (
                  <Icon name="user" size={18} color={color.brand.navy} />
                )}
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: color.brand.navy },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[2],
  },
  slot: { width: SLOT, alignItems: 'center', justifyContent: 'center' },
  slotEnd: {
    width: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    justifyContent: 'flex-end',
  },
  brandSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  wordmark: {
    ...type.display,
    fontSize: 24,
    lineHeight: 34,
    color: color.surface.base,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  tagline: {
    ...type.caption,
    color: color.brand.goldSoft,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: color.surface.base,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: color.brand.gold,
  },
  avatarText: { ...type.label, color: color.brand.navy, fontFamily: fontFamily.bold },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: color.surface.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  availability: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1] + 2,
    backgroundColor: color.brand.goldSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    maxWidth: 120,
  },
  availabilityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: color.success.DEFAULT,
  },
  availabilityText: {
    ...type.label,
    color: color.brand.navy,
    writingDirection: 'rtl',
    flexShrink: 1,
  },
  badge: {
    position: 'absolute',
    top: -4,
    end: -4,
  },
  pressed: { opacity: 0.7 },
});
