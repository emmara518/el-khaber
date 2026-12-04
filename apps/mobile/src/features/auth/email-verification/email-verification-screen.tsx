/**
 * Email-verification screen (`/verify-email?token=…`).
 *
 * Public route reached from the email link. Reads the token from the URL,
 * calls `POST /auth/verify-email` once on mount (no auth header), and renders
 * explicit loading / success / error states in Arabic RTL. A missing or empty
 * token is surfaced as an error without any API call or fake success.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useGlobalSearchParams, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  normalizeEmailVerificationToken,
  useEmailVerificationViewModel,
} from './use-email-verification-view-model';

import { ActionButton, AppHeader, Card, Icon, PageTitle, type } from '@/ui';
import { FORM_MAX_WIDTH } from '@/ui/layout';

export function EmailVerificationScreen() {
  const router = useRouter();
  const localParams = useLocalSearchParams<{ token?: string | string[] }>();
  const globalParams = useGlobalSearchParams<{ token?: string | string[] }>();
  // Expo Router does not expose a static route's query string through
  // useLocalSearchParams on the web export in every navigation mode. Read
  // the browser query after mount so server HTML and first hydration agree;
  // native still uses router params.
  const [browserToken, setBrowserToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setBrowserToken(
      typeof window === 'undefined'
        ? null
        : new URLSearchParams(window.location.search).get('token'),
    );
  }, []);
  const routerToken =
    [localParams.token, globalParams.token]
      .map(normalizeEmailVerificationToken)
      .find((value): value is string => value !== null) ?? null;
  const resolving = routerToken === null && browserToken === undefined;
  const token = routerToken ?? normalizeEmailVerificationToken(browserToken) ?? undefined;
  const vm = useEmailVerificationViewModel(token, resolving);

  const goToLogin = () => router.replace('/login');

  return (
    <View style={styles.root}>
      <AppHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <PageTitle
          eyebrow="الحساب"
          title="تأكيد البريد الإلكتروني"
          body="نتحقق من رابط التأكيد المرسل إلى بريدك الإلكتروني. لا تغلق الصفحة أثناء التحقق."
        />

        <Card padded style={styles.card}>
          {vm.status === 'verifying' ? (
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel="جارٍ تأكيد البريد الإلكتروني"
              accessibilityLiveRegion="polite"
              style={styles.state}
            >
              <View style={[styles.iconWrap, styles.iconNeutral]}>
                <ActivityIndicator color={color.brand.navy} />
              </View>
              <Text style={styles.stateTitle}>جارٍ تأكيد بريدك الإلكتروني…</Text>
              <Text style={styles.stateBody}>قد يستغرق التحقق لحظات. يرجى الانتظار.</Text>
            </View>
          ) : null}

          {vm.status === 'success' ? (
            <View
              accessible
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.state}
            >
              <View style={[styles.iconWrap, styles.iconSuccess]}>
                <Icon name="check-circle" size={28} color={color.success.ink} accessible={false} />
              </View>
              <Text style={styles.stateTitle}>تم تأكيد بريدك الإلكتروني بنجاح</Text>
              <Text style={styles.stateBody}>
                أصبح عنوان البريد الجديد هو البريد المعتمد لحسابك، ويمكنك متابعة استخدام التطبيق.
              </Text>
            </View>
          ) : null}

          {vm.status === 'error' ? (
            <View
              accessible
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              style={styles.state}
            >
              <View style={[styles.iconWrap, styles.iconError]}>
                <Icon name="alert-circle" size={28} color={color.error.ink} accessible={false} />
              </View>
              <Text style={styles.stateTitle}>تعذّر تأكيد البريد الإلكتروني</Text>
              <Text style={styles.stateBody}>{vm.error ?? 'حدث خطأ غير متوقع. حاول مجددًا.'}</Text>
              <Text style={styles.hint}>
                إن استمرت المشكلة، اطلب رابط تحقق جديدًا من إعدادات الحساب.
              </Text>
            </View>
          ) : null}
        </Card>

        <View style={styles.actions}>
          {vm.status === 'error' && vm.retryable ? (
            <ActionButton
              label="إعادة المحاولة"
              variant="secondary"
              icon="refresh-cw"
              onPress={vm.retry}
            />
          ) : null}
          <ActionButton
            label={vm.status === 'success' ? 'الانتقال إلى تسجيل الدخول' : 'رجوع إلى تسجيل الدخول'}
            variant={vm.status === 'verifying' ? 'secondary' : 'primary'}
            icon="log-in"
            onPress={goToLogin}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface.subtle },
  content: {
    width: '100%',
    maxWidth: FORM_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    paddingBottom: spacing[8],
    gap: spacing[4],
  },
  card: { gap: spacing[4] },
  state: {
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconNeutral: { backgroundColor: color.surface.subtle },
  iconSuccess: { backgroundColor: color.success.soft },
  iconError: { backgroundColor: color.error.soft },
  stateTitle: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  stateBody: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  hint: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  actions: { gap: spacing[3] },
});
