/**
 * Delete confirmation for a saved location.
 *
 * Deletion is irreversible from the customer's point of view (the backend
 * soft-deletes), so it always requires an explicit confirmation. The
 * in-flight and failure states stay inside the dialog.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { locationDisplayName } from '../location-presentation';

import type { CustomerLocation } from '../location-types';

import { ActionButton, Card, type } from '@/ui';

interface DeleteLocationDialogProps {
  location: CustomerLocation;
  /** The server clears the preferred location when it is archived. */
  isDefault: boolean;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteLocationDialog({
  location,
  isDefault,
  busy,
  error,
  onCancel,
  onConfirm,
}: DeleteLocationDialogProps) {
  const name = locationDisplayName(location);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      accessibilityLabel="تأكيد حذف الموقع"
      onRequestClose={onCancel}
    >
      <View style={styles.scrim}>
        <Card background={color.surface.base} padded style={styles.dialog}>
          <Text accessibilityRole="header" style={styles.title}>
            حذف الموقع
          </Text>
          <Text style={styles.body}>
            سيُحذف «{name}» من مواقعك المحفوظة. لا يمكن التراجع عن هذا الإجراء.
          </Text>
          {isDefault ? (
            <Text style={styles.note}>
              هذا هو موقعك الافتراضي وسيُلغى تعيينه بعد الحذف.
            </Text>
          ) : null}

          {error !== null ? (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <ActionButton
            variant="destructiveSolid"
            label="نعم، احذف الموقع"
            loading={busy}
            loadingLabel="جارٍ الحذف…"
            onPress={onConfirm}
          />
          <ActionButton
            variant="secondary"
            label="إلغاء"
            disabled={busy}
            onPress={onCancel}
          />
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: color.overlay.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    gap: spacing[2],
  },
  title: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  body: {
    ...type.body,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  note: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  errorBox: {
    backgroundColor: color.error.soft,
    borderWidth: 1,
    borderColor: color.error.DEFAULT,
    borderRadius: radius.md,
    padding: spacing[3],
  },
  errorText: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});
