/**
 * Add/Edit location dialog (label + optional address parts only).
 *
 * Validation and persistence stay in the view model; this component owns
 * the form chrome, keyboard-safe layout and the Arabic error surface.
 * No map or coordinates: the approved scope is label/address-only.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { LocationDraft, LocationDraftErrors, LocationDraftField } from '../location-validation';
import type { LocationFormMode } from '../use-locations-view-model';

import { ActionButton, Card, FormField, type } from '@/ui';

interface LocationFormDialogProps {
  mode: LocationFormMode;
  draft: LocationDraft;
  errors: LocationDraftErrors;
  saving: boolean;
  saveError: string | null;
  onChangeField: (field: LocationDraftField, value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function LocationFormDialog({
  mode,
  draft,
  errors,
  saving,
  saveError,
  onChangeField,
  onClose,
  onSubmit,
}: LocationFormDialogProps) {
  const title = mode === 'create' ? 'إضافة موقع' : 'تعديل الموقع';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      accessibilityLabel={title}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.fill}
      >
        <View style={styles.scrim}>
          <Card background={color.surface.base} padded style={styles.dialog}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.content}
            >
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              <Text style={styles.body}>
                اكتب اسمًا واضحًا للموقع، وأضف العنوان التفصيلي إن أردت.
              </Text>

              <FormField
                label="اسم الموقع"
                hint="مطلوب، حتى ١٢٨ حرفًا"
                placeholder="مثال: المنزل"
                value={draft.label}
                error={errors.label ?? null}
                onChangeText={(value) => onChangeField('label', value)}
                editable={!saving}
                accessibilityLabel="اسم الموقع"
              />

              <FormField
                label="العنوان التفصيلي (اختياري)"
                placeholder="الشارع ورقم المبنى وأي علامة مميزة"
                value={draft.addressText}
                error={errors.addressText ?? null}
                onChangeText={(value) => onChangeField('addressText', value)}
                editable={!saving}
                multiline
                accessibilityLabel="العنوان التفصيلي"
              />

              <View style={styles.fieldRow}>
                <View style={styles.fieldCell}>
                  <FormField
                    label="المدينة (اختياري)"
                    placeholder="مثال: الرياض"
                    value={draft.city}
                    error={errors.city ?? null}
                    onChangeText={(value) => onChangeField('city', value)}
                    editable={!saving}
                    accessibilityLabel="المدينة"
                  />
                </View>
                <View style={styles.fieldCell}>
                  <FormField
                    label="المنطقة (اختياري)"
                    placeholder="مثال: حي النرجس"
                    value={draft.region}
                    error={errors.region ?? null}
                    onChangeText={(value) => onChangeField('region', value)}
                    editable={!saving}
                    accessibilityLabel="المنطقة"
                  />
                </View>
              </View>

              {saveError !== null ? (
                <View accessibilityRole="alert" style={styles.errorBox}>
                  <Text style={styles.errorText}>{saveError}</Text>
                </View>
              ) : null}

              <ActionButton
                variant="primary"
                label="حفظ الموقع"
                loading={saving}
                loadingLabel="جارٍ الحفظ…"
                onPress={onSubmit}
              />
              <ActionButton
                variant="secondary"
                label="إلغاء"
                disabled={saving}
                onPress={onClose}
              />
            </ScrollView>
          </Card>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  scrim: {
    flex: 1,
    backgroundColor: color.overlay.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[6],
  },
  dialog: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '100%',
  },
  content: {
    gap: spacing[3],
  },
  title: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  body: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  fieldRow: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  fieldCell: {
    flex: 1,
    minWidth: 0,
  },
  errorBox: {
    backgroundColor: color.error.soft,
    borderWidth: 1,
    borderColor: color.error.DEFAULT,
    borderRadius: radius.sm,
    padding: spacing[3],
  },
  errorText: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});
