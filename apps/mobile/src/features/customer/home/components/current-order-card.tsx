import { color, radius, spacing } from '@khabir/ui-tokens';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, Card, statusBrandAsset, StatusUnit } from '../../../../ui';
import { type } from '../../../../ui/typography';

import type { CurrentOrderItem } from '../data/customer-home-types';

interface CurrentOrderCardProps {
  order: CurrentOrderItem;
  onPress: () => void;
}

/**
 * Card for the "طلباتك الحالية" list. Mirrors the reference:
 * appliance image tile (left), title + model + status badge (center),
 * technician avatar + task + scheduled time (right).
 */
export function CurrentOrderCard({ order, onPress }: CurrentOrderCardProps) {
  // Format the ISO time as "غداً 2:00 م" or "اليوم 2:00 م" for
  // friendliness. We avoid a heavy date library; the format is
  // sufficient for the Home screen presentation.
  const scheduled = formatScheduleAr(order.scheduledAtIso);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`تتبع الطلب: ${order.taskAr}، الحالة: ${order.statusLabelAr}`}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      <Card background={color.surface.base} padded style={styles.card}>
        <View style={styles.row}>
          <View style={styles.iconSlot}>
            <Avatar initials={initialFor(order.applianceAr)} size={56} />
          </View>
          <View style={styles.middle}>
            <Text style={styles.task}>{order.taskAr}</Text>
            <Text style={styles.model}>{order.brandAndModel} {order.modelCode}</Text>
            <Text style={styles.techLine}>{order.technicianName}</Text>
          </View>
        <View style={styles.right}>
          <StatusUnit status={order.status} label={order.statusLabelAr} icon={statusBrandAsset(order.status)} />
          <Text style={styles.time}>{scheduled}</Text>
        </View>
        </View>
      </Card>
    </Pressable>
  );
}

function initialFor(label: string): string {
  return label.slice(0, 1);
}

function formatScheduleAr(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      return iso;
    }
    const now = new Date();
    const dayDiff = Math.round(
      (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
        Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
        86_400_000,
    );
    const dayLabel =
      dayDiff === 0
        ? 'اليوم'
        : dayDiff === 1
          ? 'غداً'
          : dayDiff > 1
            ? `${dayDiff} يوم`
            : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
    const hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const period = hours >= 12 ? 'م' : 'ص';
    const h12 = ((hours + 11) % 12) + 1;
    return `${dayLabel} ${h12}:${minutes} ${period}`;
  } catch {
    return iso;
  }
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconSlot: {
    marginEnd: spacing[3],
  },
  middle: {
    flex: 1,
  },
  right: {
    alignItems: 'flex-end',
    marginStart: spacing[3],
  },
  task: {
    ...type.cardTitle,
    color: color.text.primary,
  },
  model: {
    marginTop: spacing[1],
    ...type.caption,
    color: color.text.secondary,
  },
  techLine: {
    marginTop: spacing[1],
    ...type.caption,
    color: color.text.secondary,
  },
  time: {
    marginTop: spacing[2],
    ...type.caption,
    color: color.text.secondary,
  },
  pressed: {
    opacity: 0.9,
  },
});
