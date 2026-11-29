/**
 * ChangePasswordCard — shared password rotation form for every role.
 *
 * Presentation only: drafts, validation errors and the save lifecycle stay
 * in the caller's view-model. The caller performs logout + login redirect
 * after `onSubmit` resolves successfully, because the backend revokes every
 * existing session when the password changes.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';

import {
  type AccountPasswordField,
  type AccountPasswordStatus,
} from './account-validation';

import { ActionButton, Card, FormField, SectionHeading } from '@/ui';
import { type } from '@/ui/typography';

export interface ChangePasswordCardProps {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  errors: Partial<Record<AccountPasswordField, string>>;
  status: AccountPasswordStatus;
  error: string | null;
  onChangeCurrentPassword: (value: string) => void;
  onChangeNewPassword: (value: string) => void;
  onChangeConfirmPassword: (value: string) => void;
  onSubmit: () => void;
}

export function ChangePasswordCard({
  currentPassword,
  newPassword,
  confirmPassword,
  errors,
  status,
  error,
  onChangeCurrentPassword,
  onChangeNewPassword,
  onChangeConfirmPassword,
  onSubmit,
}: ChangePasswordCardProps) {
  const saving = status === 'saving';

  return (
    <View style={styles.section}>
      <SectionHeading
        title="كلمة المرور"
        eyebrow="الأمان"
        body="١٠ أحرف على الأقل، وتحتوي على حرف ورقم."
      />
      <Card background={color.surface.base} padded style={styles.card}>
        <FormField
          label="كلمة المرور الحالية"
          value={currentPassword}
          onChangeText={onChangeCurrentPassword}
          editable={!saving}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          maxLength={128}
          error={errors.current}
        />
        <FormField
          label="كلمة المرور الجديدة"
          value={newPassword}
          onChangeText={onChangeNewPassword}
          editable={!saving}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          maxLength={128}
          hint="١٠ أحرف على الأقل، وتحتوي على حرف ورقم."
          error={errors.next}
        />
        <FormField
          label="تأكيد كلمة المرور الجديدة"
          value={confirmPassword}
          onChangeText={onChangeConfirmPassword}
          editable={!saving}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          maxLength={128}
          error={errors.confirm}
        />

        {status === 'error' && error !== null ? (
          <View accessibilityRole="alert" style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        <ActionButton
          label="تغيير كلمة المرور"
          icon="lock"
          loading={saving}
          loadingLabel="جارٍ تغيير كلمة المرور"
          success={status === 'changed'}
          successLabel="تم تغيير كلمة المرور"
          accessibilityLabel="تغيير كلمة المرور"
          onPress={onSubmit}
        />
        <Text style={styles.hint}>
          بعد نجاح التغيير سيتم تسجيل خروجك من جميع الجلسات وستحتاج إلى تسجيل الدخول بكلمة
          المرور الجديدة.
        </Text>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[3] },
  card: { gap: spacing[3] },
  hint: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  errorBanner: {
    backgroundColor: color.error.soft,
    borderWidth: 1,
    borderColor: color.error.DEFAULT,
    borderRadius: radius.md,
    padding: spacing[3],
  },
  errorBannerText: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});
