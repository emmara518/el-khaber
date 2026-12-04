/**
 * Technician account screen — shared account contact editing + password
 * rotation in the Customer/Technician visual language.
 *
 * Reuses the role-neutral `AccountContactSection` and `ChangePasswordCard`
 * so every role edits credentials through one presentation + contract.
 * Verification flags (including a pending new email) are server-owned
 * and read-only. Changing phone/email requires the current password;
 * changing the password revokes all sessions, so the device logs out and
 * returns to the real login route. Explicit logout does the same.
 */

import { color, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AccountContactSection } from '../../account/account-contact-section';
import { ChangePasswordCard } from '../../account/change-password-card';

import { useTechnicianAccountViewModel } from './use-technician-account-view-model';

import { useAuthStore } from '@/lib/auth-store';
import {
  ActionButton,
  AppHeader,
  Card,
  ListError,
  ListLoading,
  PageTitle,
  SectionHeading,
} from '@/ui';
import { FORM_MAX_WIDTH } from '@/ui/layout';

export default function TechnicianAccountScreen() {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const vm = useTechnicianAccountViewModel();
  const [loggingOut, setLoggingOut] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(technician)/settings');
  };

  const handleChangePassword = () => {
    void (async () => {
      const changed = await vm.changePassword();
      if (!changed) return;
      await logout();
      router.replace('/login');
    })();
  };

  const handleLogout = () => {
    if (loggingOut) return;
    setLoggingOut(true);
    void logout().finally(() => {
      router.replace('/login');
    });
  };

  const header = (
    <AppHeader
      onPressBack={goBack}
      onPressAvatar={() => router.push('/(technician)/profile')}
    />
  );

  if (vm.loadStatus === 'loading') {
    return (
      <View style={styles.root}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <PageTitle eyebrow="الحساب" title="بيانات الحساب" />
          <ListLoading label="جارٍ تحميل بيانات الحساب" />
        </ScrollView>
      </View>
    );
  }

  if (vm.loadStatus === 'error' || vm.account === null) {
    return (
      <View style={styles.root}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <PageTitle eyebrow="الحساب" title="بيانات الحساب" />
          <ListError
            title="تعذّر تحميل بيانات الحساب"
            message={vm.loadError?.message ?? ''}
            retryLabel="إعادة المحاولة"
            onRetry={vm.reload}
          />
        </ScrollView>
      </View>
    );
  }

  const account = vm.account;

  return (
    <View style={styles.root}>
      {header}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <PageTitle
          eyebrow="الحساب"
          title="بيانات الحساب"
          body="عدّل رقم الهاتف أو البريد الإلكتروني وكلمة المرور. حالة التوثيق يحددها الخادم ولا يمكن تعديلها من هنا."
        />

        <AccountContactSection
          phone={vm.phone}
          email={vm.email}
          currentPassword={vm.currentPassword}
          phoneVerified={account.phoneVerified}
          emailVerified={account.emailVerified}
          emailChangePending={account.emailChangePending}
          pendingEmail={account.pendingEmail}
          errors={vm.contactErrors}
          status={vm.contactStatus}
          error={vm.contactError}
          dirty={vm.contactDirty}
          onChangePhone={vm.setPhone}
          onChangeEmail={vm.setEmail}
          onChangeCurrentPassword={vm.setCurrentPassword}
          onSave={vm.saveContact}
        />

        <ChangePasswordCard
          currentPassword={vm.passwordCurrent}
          newPassword={vm.passwordNext}
          confirmPassword={vm.passwordConfirm}
          errors={vm.passwordErrors}
          status={vm.passwordStatus}
          error={vm.passwordError}
          onChangeCurrentPassword={vm.setPasswordCurrent}
          onChangeNewPassword={vm.setPasswordNext}
          onChangeConfirmPassword={vm.setPasswordConfirm}
          onSubmit={handleChangePassword}
        />

        <View style={styles.section}>
          <SectionHeading
            title="الجلسة"
            eyebrow="تسجيل الدخول"
            body="تسجيل الخروج ينهي الجلسة على هذا الجهاز فقط، ويمكنك الدخول مجددًا بنفس البيانات."
          />
          <Card background={color.surface.base} padded style={styles.card}>
            <ActionButton
              variant="destructive"
              icon="log-out"
              label="تسجيل الخروج"
              loading={loggingOut}
              loadingLabel="جارٍ تسجيل الخروج"
              accessibilityLabel="تسجيل الخروج"
              onPress={handleLogout}
            />
          </Card>
        </View>

        <View style={styles.bottomSpacer} />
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
  section: { gap: spacing[3] },
  card: { gap: spacing[3] },
  bottomSpacer: { height: spacing[2] },
});
