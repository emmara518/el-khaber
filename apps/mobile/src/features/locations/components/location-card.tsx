/**
 * One saved location card.
 *
 * Identity (label + real address parts), the default badge, and the three
 * owner actions: set/clear default, edit, delete. Actions carry the location
 * name in their accessibility labels so screen-reader users never act on an
 * anonymous "edit" button.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';

import { locationDetailLine, locationDisplayName } from '../location-presentation';

import type { CustomerLocation } from '../location-types';

import { ActionButton, Card, Icon, Pill, type } from '@/ui';

interface LocationCardProps {
  location: CustomerLocation;
  isDefault: boolean;
  /** This card's preferred-location action is in flight. */
  defaultLoading: boolean;
  /** Another preferred-location action is in flight. */
  defaultDisabled: boolean;
  onSetDefault: (location: CustomerLocation) => void;
  onClearDefault: (location: CustomerLocation) => void;
  onEdit: (location: CustomerLocation) => void;
  onDelete: (location: CustomerLocation) => void;
}

export function LocationCard({
  location,
  isDefault,
  defaultLoading,
  defaultDisabled,
  onSetDefault,
  onClearDefault,
  onEdit,
  onDelete,
}: LocationCardProps) {
  const name = locationDisplayName(location);
  const detail = locationDetailLine(location);

  return (
    <Card background={color.surface.base} padded style={styles.card}>
      <View style={styles.headRow}>
        <View style={styles.iconTile}>
          <Icon name="map-pin" size={20} color={color.brand.navy} />
        </View>
        <View style={styles.headCopy}>
          <Text numberOfLines={2} style={styles.title}>
            {name}
          </Text>
          <Text numberOfLines={2} style={styles.detail}>
            {detail.length > 0 ? detail : 'لا يوجد عنوان تفصيلي'}
          </Text>
        </View>
        {isDefault ? (
          <Pill
            background={color.brand.goldSoft}
            color={color.brand.navy}
            accessibilityLabel="الموقع الافتراضي"
          >
            الافتراضي
          </Pill>
        ) : null}
      </View>

      <View style={styles.divider} />

      <ActionButton
        variant={isDefault ? 'secondary' : 'accent'}
        icon={isDefault ? 'x-circle' : 'star'}
        label={isDefault ? 'إلغاء الافتراضي' : 'تعيين كافتراضي'}
        loading={defaultLoading}
        loadingLabel="جارٍ التحديث…"
        disabled={defaultDisabled}
        accessibilityLabel={
          isDefault
            ? `إلغاء تعيين ${name} كموقع افتراضي`
            : `تعيين ${name} كموقع افتراضي`
        }
        onPress={() => (isDefault ? onClearDefault(location) : onSetDefault(location))}
      />

      <View style={styles.actionRow}>
        <ActionButton
          variant="secondary"
          icon="edit-2"
          label="تعديل"
          accessibilityLabel={`تعديل ${name}`}
          onPress={() => onEdit(location)}
          style={styles.actionButton}
        />
        <ActionButton
          variant="destructive"
          icon="trash-2"
          label="حذف"
          accessibilityLabel={`حذف ${name}`}
          onPress={() => onDelete(location)}
          style={styles.actionButton}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing[3],
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: color.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
    gap: spacing[1],
  },
  title: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  detail: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.border.default,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  actionButton: {
    flex: 1,
  },
});
