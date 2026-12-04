/**
 * Pending email-verification screen.
 *
 * Signup with email is not a fully authenticated state: the account is
 * `pending` and protected API calls are denied until the one-time link is
 * consumed. This screen is the only destination for that state; it offers a
 * rate-limited resend and a path to login after verification. It never
 * receives or renders a verification token.
 */

import { color, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';


import { toArabicAuthError } from '../src/features/auth/auth-recovery-api';
import { AuthAlert, AuthButton, AuthLink } from '../src/features/auth/components/auth-feedback';
import { AuthScreen } from '../src/features/auth/components/auth-screen';
import { useAuthStore } from '../src/lib/auth-store';
import { type } from '../src/ui/typography';

export default function VerifyEmailPendingRoute() {
  const router = useRouter();
  const pendingEmail = useAuthStore((s) => s.pendingEmail);
  const resendVerification = useAuthStore((s) => s.resendVerification);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function handleResend() {
    setLoading(true);
    setFailure(null);
    setNotice(null);
    try {
      await resendVerification();
      setNotice('إذا كان الحساب موجوداً، فسيصل رابط تحقق جديد إلى بريدك الإلكتروني.');
    } catch (err) {
      setFailure(toArabicAuthError(err, 'تعذر إرسال رابط التحقق. حاول مرة أخرى.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen
      title="تحقق من بريدك الإلكتروني"
      subtitle="تم إنشاء الحساب، لكنه غير مفعّل بعد. افتح رابط التحقق المرسل إلى بريدك لإكمال التسجيل."
      headingLabel="تحقق من بريدك الإلكتروني"
      centerHeading
    >
      <View style={styles.card}>
        <Text style={styles.emailLabel}>البريد الإلكتروني</Text>
        <Text style={styles.emailValue}>{pendingEmail ?? 'البريد المسجل في الحساب'}</Text>
        <Text style={styles.body}>
          لا يمكن استخدام التطبيق أو الوصول إلى بيانات الحساب قبل تأكيد ملكية البريد
          الإلكتروني. تحقق من صندوق الوارد أو مجلد الرسائل غير المرغوب فيها.
        </Text>
        {notice !== null ? <AuthAlert kind="success" message={notice} /> : null}
        {failure !== null ? <AuthAlert kind="error" message={failure} /> : null}
        <AuthButton
          label="إعادة إرسال رابط التحقق"
          onPress={() => void handleResend()}
          loading={loading}
        />
        <View style={styles.loginRow}>
          <Text style={styles.loginHint}>أكملت التحقق بالفعل؟</Text>
          <AuthLink label="تسجيل الدخول" onPress={() => router.replace('/login')} />
        </View>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing[3],
  },
  emailLabel: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  emailValue: {
    ...type.body,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  body: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[2],
    justifyContent: 'center',
  },
  loginHint: {
    ...type.caption,
    color: color.text.secondary,
    writingDirection: 'rtl',
  },
});
