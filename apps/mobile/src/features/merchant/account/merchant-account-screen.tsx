/**
 * Merchant Account screen — login identity and credentials.
 *
 * Distinct from the PUBLIC store profile:
 * - account phone / email + password are managed HERE (PATCH /me,
 *   POST /auth/change-password),
 * - store contact_phone (what customers see) is managed in the profile.
 *
 * Presentation is delegated to the shared account components used by the
 * Customer surface: verification flags are read-only server truth, and a
 * changed email stays pending until its one-time link is consumed. A
 * successful password change revokes sessions, so this device logs out and
 * returns to the real /login route.
 */

import { color, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AccountContactSection } from '../../account/account-contact-section';
import {
  hasAccountFieldErrors,
  normalizeEmail,
  normalizePhone,
  validateContactDraft,
  validatePasswordDraft,
  type AccountContactField,
  type AccountPasswordField,
} from '../../account/account-validation';
import { ChangePasswordCard } from '../../account/change-password-card';

import {
  EMPTY_ACCOUNT_CONTACT_DRAFT,
  EMPTY_PASSWORD_DRAFT,
  draftFromAccount,
  type MerchantAccountContactDraft,
  type MerchantPasswordDraft,
} from './merchant-account-types';
import { useMerchantAccountViewModel } from './use-merchant-account-view-model';

import { useAuthStore } from '@/lib/auth-store';
import {
  ActionButton,
  AppHeader,
  Card,
  ListError,
  ListLoading,
  MenuRow,
  PageTitle,
  SectionHeading,
} from '@/ui';
import { type } from '@/ui/typography';

export default function MerchantAccountScreen() {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const vm = useMerchantAccountViewModel();
  const [contactDraft, setContactDraft] = useState<MerchantAccountContactDraft>(
    EMPTY_ACCOUNT_CONTACT_DRAFT,
  );
  const [contactErrors, setContactErrors] = useState<
    Partial<Record<AccountContactField, string>>
  >({});
  const [passwordDraft, setPasswordDraft] = useState<MerchantPasswordDraft>(EMPTY_PASSWORD_DRAFT);
  const [passwordErrors, setPasswordErrors] = useState<
    Partial<Record<AccountPasswordField, string>>
  >({});
  const [loggingOut, setLoggingOut] = useState(false);
  const redirecting = useRef(false);

  useEffect(() => {
    if (vm.account === null) return;
    setContactDraft(draftFromAccount(vm.account));
    setContactErrors({});
    setPasswordDraft(EMPTY_PASSWORD_DRAFT);
    setPasswordErrors({});
  }, [vm.account]);

  useEffect(() => {
    if (vm.passwordStatus !== 'changed' || redirecting.current) return;
    redirecting.current = true;
    setLoggingOut(true);
    void logout().finally(() => {
      router.replace('/login');
    });
  }, [vm.passwordStatus, logout, router]);

  if (vm.loadStatus === 'loading') {
    return (
      <View style={styles.root}>
        <AppHeader onPressBack={goBack(router)} />
        <ScrollView contentContainerStyle={[styles.content, styles.padded]}>
          <PageTitle eyebrow="الحساب" title="بيانات الحساب" />
          <ListLoading label="جارٍ تحميل بيانات الحساب" />
        </ScrollView>
      </View>
    );
  }

  if (vm.loadStatus === 'error' || vm.account === null) {
    return (
      <View style={styles.root}>
        <AppHeader onPressBack={goBack(router)} />
        <ScrollView contentContainerStyle={[styles.content, styles.padded]}>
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
  const contactDirty =
    normalizePhone(contactDraft.phoneAr) !== normalizePhone(account.phone ?? '') ||
    normalizeEmail(contactDraft.emailAr) !== normalizeEmail(account.email ?? '');

  function patchContact(patch: Partial<MerchantAccountContactDraft>) {
    setContactDraft((d) => ({ ...d, ...patch }));
    setContactErrors({});
    if (vm.contactSaveStatus !== 'idle') vm.resetContactSaveStatus();
  }

  function patchPassword(patch: Partial<MerchantPasswordDraft>) {
    setPasswordDraft((d) => ({ ...d, ...patch }));
    setPasswordErrors({});
    if (vm.passwordStatus === 'error') vm.resetPasswordStatus();
  }

  function handleSaveContact() {
    const validation = validateContactDraft(
      {
        phone: contactDraft.phoneAr,
        email: contactDraft.emailAr,
        currentPassword: contactDraft.currentPassword,
      },
      { phone: account.phone ?? '', email: account.email ?? '' },
    );
    setContactErrors(validation.errors);
    if (hasAccountFieldErrors(validation.errors)) return;
    vm.saveContact({
      phoneAr: validation.phone,
      emailAr: validation.email,
      currentPassword: contactDraft.currentPassword,
    });
  }

  function handleChangePassword() {
    const errors = validatePasswordDraft(passwordDraft);
    setPasswordErrors(errors);
    if (hasAccountFieldErrors(errors)) return;
    vm.changePassword(passwordDraft);
  }

  function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    void logout().finally(() => {
      router.replace('/login');
    });
  }

  return (
    <View style={styles.root}>
      <AppHeader onPressBack={goBack(router)} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <PageTitle
            eyebrow="الحساب"
            title="بيانات الحساب"
            body="بيانات الدخول إلى حسابك: رقم الهاتف والبريد الإلكتروني وكلمة المرور."
          />
        </View>

        <View style={styles.editorial}>
          <Card background={color.brand.goldSoft} borderColor={color.brand.gold} padded>
            <Text style={styles.noteTitle}>هاتف المتجر ليس هاتف الحساب</Text>
            <Text style={styles.noteBody}>
              رقم المتجر الظاهر للعملاء يُعدَّل من ملف المتجر. أما هنا فتُعدَّل بيانات الدخول:
              رقم الحساب والبريد الإلكتروني وكلمة المرور.
            </Text>
          </Card>

          <Card background={color.surface.base} style={styles.menu}>
            <MenuRow
              icon="shopping-bag"
              label="هاتف المتجر (للعملاء)"
              hint="يُعدَّل من ملف المتجر"
              onPress={() => router.push('/(merchant)/profile')}
            />
          </Card>

          <AccountContactSection
            phone={contactDraft.phoneAr}
            email={contactDraft.emailAr}
            currentPassword={contactDraft.currentPassword}
            phoneVerified={account.phoneVerified}
            emailVerified={account.emailVerified}
            emailChangePending={account.emailChangePending}
            pendingEmail={account.pendingEmail}
            errors={contactErrors}
            status={vm.contactSaveStatus}
            error={vm.contactSaveError}
            dirty={contactDirty}
            onChangePhone={(value) => patchContact({ phoneAr: value })}
            onChangeEmail={(value) => patchContact({ emailAr: value })}
            onChangeCurrentPassword={(value) => patchContact({ currentPassword: value })}
            onSave={handleSaveContact}
          />

          <ChangePasswordCard
            currentPassword={passwordDraft.currentPassword}
            newPassword={passwordDraft.newPassword}
            confirmPassword={passwordDraft.confirmPassword}
            errors={passwordErrors}
            status={vm.passwordStatus}
            error={vm.passwordError}
            onChangeCurrentPassword={(value) => patchPassword({ currentPassword: value })}
            onChangeNewPassword={(value) => patchPassword({ newPassword: value })}
            onChangeConfirmPassword={(value) => patchPassword({ confirmPassword: value })}
            onSubmit={handleChangePassword}
          />

          <SectionHeading title="الجلسة" eyebrow="الأمان" />
          <Card background={color.surface.base} padded>
            <Text style={styles.logoutNote}>
              تسجيل الخروج ينهي الجلسة على هذا الجهاز ويعيدك إلى شاشة تسجيل الدخول.
            </Text>
            <ActionButton
              variant="destructive"
              icon="log-out"
              label="تسجيل الخروج"
              loading={loggingOut}
              loadingLabel="جارٍ تسجيل الخروج"
              disabled={
                loggingOut ||
                vm.contactSaveStatus === 'saving' ||
                vm.passwordStatus === 'saving'
              }
              onPress={handleLogout}
              style={styles.actionGap}
            />
          </Card>

          <View style={styles.bottomSpacer} />
        </View>
      </ScrollView>
    </View>
  );
}

function goBack(router: ReturnType<typeof useRouter>): () => void {
  return () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(merchant)/settings');
    }
  };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface.subtle },
  content: { paddingBottom: spacing[8] },
  padded: { paddingHorizontal: spacing[5], paddingTop: spacing[6] },
  header: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[6],
    paddingBottom: spacing[3],
  },
  editorial: {
    paddingHorizontal: spacing[5],
    gap: spacing[3],
  },
  noteTitle: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  noteBody: {
    ...type.body,
    color: color.text.primary,
    marginTop: spacing[1],
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  menu: { paddingHorizontal: 0, paddingVertical: spacing[2] },
  actionGap: { marginTop: spacing[3] },
  logoutNote: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  bottomSpacer: { height: spacing[6] },
});
