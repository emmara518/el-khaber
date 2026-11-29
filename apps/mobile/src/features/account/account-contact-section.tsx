/**
 * AccountContactSection — shared account contact editor for every role.
 *
 * Owns presentation only: the phone/email drafts, current-password
 * confirmation, validation errors and save lifecycle stay in the caller's
 * view-model. Verification state is rendered as server truth — the UI
 * never claims an unverified or pending channel is active.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';

import {
  type AccountContactField,
  type AccountSaveStatus,
} from './account-validation';

import { ActionButton, Card, FormField, Icon, SectionHeading } from '@/ui';
import { type } from '@/ui/typography';

export interface AccountContactSectionProps {
  phone: string;
  email: string;
  currentPassword: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  emailChangePending: boolean;
  /** Address awaiting verification when the server exposes it. */
  pendingEmail: string | null;
  errors: Partial<Record<AccountContactField, string>>;
  status: AccountSaveStatus;
  error: string | null;
  dirty: boolean;
  onChangePhone: (value: string) => void;
  onChangeEmail: (value: string) => void;
  onChangeCurrentPassword: (value: string) => void;
  onSave: () => void;
}

export function AccountContactSection({
  phone,
  email,
  currentPassword,
  phoneVerified,
  emailVerified,
  emailChangePending,
  pendingEmail,
  errors,
  status,
  error,
  dirty,
  onChangePhone,
  onChangeEmail,
  onChangeCurrentPassword,
  onSave,
}: AccountContactSectionProps) {
  const saving = status === 'saving';

  return (
    <View style={styles.section}>
      <SectionHeading
        title="بيانات الاتصال"
        eyebrow="بيانات الدخول"
        body="رقم الهاتف والبريد الإلكتروني المستخدمان لتسجيل الدخول واستعادة الحساب."
      />
      <Card background={color.surface.base} padded style={styles.card}>
        <FormField
          label="رقم الهاتف"
          value={phone}
          onChangeText={onChangePhone}
          editable={!saving}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={20}
          error={errors.phone}
        />
        <VerificationRow channel="رقم الهاتف" value={phone} verified={phoneVerified} />

        <FormField
          label="البريد الإلكتروني"
          value={email}
          onChangeText={onChangeEmail}
          editable={!saving}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          maxLength={254}
          error={errors.email}
        />
        <VerificationRow
          channel="البريد الإلكتروني"
          value={email}
          verified={emailVerified}
        />

        {emailChangePending ? (
          <View style={styles.pendingNote}>
            <Icon
              name="mail"
              size={16}
              color={color.warning.ink}
              accessible={false}
            />
            <View style={styles.pendingCopy}>
              <Text style={styles.pendingTitle}>البريد الإلكتروني الجديد بانتظار التحقق</Text>
              <Text style={styles.pendingBody}>
                {pendingEmail !== null && pendingEmail.trim().length > 0
                  ? `تم إرسال رابط تحقق إلى ${pendingEmail.trim()}. `
                  : 'تم إرسال رابط تحقق إلى البريد الجديد. '}
                لن يصبح البريد الجديد نشطًا حتى تأكيد الرابط، ويظل البريد الحالي هو المعتمد
                لتسجيل الدخول.
              </Text>
            </View>
          </View>
        ) : null}

        <Text style={styles.note}>
          تغيير رقم الهاتف أو البريد يلغي توثيق هذه القناة حتى إعادة التأكيد. قد يصل رابط
          تأكيد إلى البريد الجديد.
        </Text>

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
          hint="مطلوبة عند تغيير رقم الهاتف أو البريد الإلكتروني."
          error={errors.currentPassword}
        />

        {errors.form !== undefined ? (
          <View accessibilityRole="alert" style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errors.form}</Text>
          </View>
        ) : null}

        {status === 'saved' ? (
          <View accessibilityRole="alert" style={styles.savedBanner}>
            <Icon name="check-circle" size={16} color={color.success.ink} accessible={false} />
            <Text style={styles.savedText}>تم حفظ بيانات الاتصال.</Text>
          </View>
        ) : null}

        {status === 'error' && error !== null ? (
          <View accessibilityRole="alert" style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        <ActionButton
          label="حفظ بيانات الاتصال"
          icon="save"
          loading={saving}
          loadingLabel="جارٍ الحفظ"
          disabled={!dirty || saving}
          accessibilityLabel="حفظ بيانات الاتصال"
          onPress={onSave}
        />
        {!dirty ? (
          <Text style={styles.hint}>عدّل رقم الهاتف أو البريد الإلكتروني لتفعيل الحفظ.</Text>
        ) : null}
      </Card>
    </View>
  );
}

function VerificationRow({
  channel,
  value,
  verified,
}: {
  channel: string;
  value: string;
  verified: boolean;
}) {
  const added = value.trim().length > 0;
  const label = !added ? 'غير مضاف' : verified ? 'موثّق' : 'غير موثّق';
  const icon = !added ? 'minus-circle' : verified ? 'check-circle' : 'alert-circle';
  const tint = !added
    ? color.text.secondary
    : verified
      ? color.success.DEFAULT
      : color.warning.DEFAULT;

  return (
    <View
      accessible
      accessibilityLabel={`${channel}: ${label}`}
      style={styles.verificationRow}
    >
      <Icon name={icon} size={15} color={tint} accessible={false} />
      <Text style={styles.verificationText}>
        {channel}: {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[3] },
  card: { gap: spacing[3] },
  verificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1] + 2,
    marginTop: -spacing[1],
  },
  verificationText: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  pendingNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    backgroundColor: color.brand.goldSoft,
    borderWidth: 1,
    borderColor: color.brand.gold,
    borderRadius: radius.md,
    padding: spacing[3],
  },
  pendingCopy: { flex: 1, gap: spacing[1] },
  pendingTitle: {
    ...type.label,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  pendingBody: {
    ...type.caption,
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
  hint: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: color.success.soft,
    borderWidth: 1,
    borderColor: color.success.DEFAULT,
    borderRadius: radius.md,
    padding: spacing[3],
  },
  savedText: {
    ...type.bodyMedium,
    color: color.success.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
    flexShrink: 1,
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
