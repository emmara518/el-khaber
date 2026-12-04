/**
 * Customer Account screen (`/(customer)/account`).
 *
 * Real account management on top of the existing contracts:
 * - personal data → `GET`/`PATCH /customer/profile`,
 * - contact data → `PATCH /me` with the current password on any change,
 * - security → `POST /auth/change-password` (success logs out to `/login`),
 * - locations → the dedicated `/(customer)/locations` surface, where the
 *   preferred location is managed.
 *
 * Verification flags are read-only server state. A changed email is never
 * presented as active until its verification link is consumed.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AccountContactSection } from '../../account/account-contact-section';
import { ChangePasswordCard } from '../../account/change-password-card';

import { useCustomerAccountViewModel } from './use-customer-account-view-model';

import { joinNonEmpty } from '@/lib/api-format';
import { useAuthStore } from '@/lib/auth-store';
import {
  ActionButton,
  AppHeader,
  Avatar,
  Card,
  FormField,
  Icon,
  ListError,
  ListLoading,
  MenuRow,
  PageTitle,
  SectionHeading,
  type,
} from '@/ui';
import { FORM_MAX_WIDTH } from '@/ui/layout';

export default function CustomerAccountScreen() {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const vm = useCustomerAccountViewModel();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(customer)/profile');
  };

  const handleChangePassword = () => {
    void (async () => {
      const changed = await vm.changePassword();
      if (!changed) return;
      await logout();
      router.replace('/login');
    })();
  };

  const header = (
    <AppHeader
      onPressBack={goBack}
      onPressAvatar={() => router.push('/(customer)/profile')}
    />
  );

  if (vm.loadStatus === 'loading') {
    return (
      <View style={styles.root}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <PageTitle eyebrow="حسابي" title="تعديل الحساب" />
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
          <PageTitle eyebrow="حسابي" title="تعديل الحساب" />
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
  const savingName = vm.nameStatus === 'saving';
  const identityMeta = joinNonEmpty([account.phone, account.email]) || 'حساب عميل';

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
          eyebrow="حسابي"
          title="تعديل الحساب"
          body="حدّث اسمك وبيانات الاتصال وكلمة المرور، وأدر مواقعك المحفوظة من مكان واحد."
        />

        <Card
          background={color.brand.navy}
          borderColor={color.brand.navy}
          padded
          style={styles.identityCard}
        >
          <Avatar
            initials={account.initialsAr}
            imageUrl={account.avatarUrl}
            size={56}
            background={color.brand.gold}
            foreground={color.brand.navy}
            accessibilityLabel={`صورة ${account.displayNameAr}`}
          />
          <View style={styles.identityCopy}>
            <Text style={styles.identityName}>{account.displayNameAr}</Text>
            <Text style={styles.identityMeta}>{identityMeta}</Text>
          </View>
        </Card>

        <View style={styles.section}>
          <SectionHeading
            title="البيانات الشخصية"
            eyebrow="الهوية"
            body="الاسم الذي يظهر للفنيين وفي تفاصيل طلباتك."
          />
          <Card background={color.surface.base} padded style={styles.card}>
            <FormField
              label="الاسم الأول"
              value={vm.firstName}
              onChangeText={vm.setFirstName}
              editable={!savingName}
              autoComplete="given-name"
              textContentType="givenName"
              maxLength={128}
              error={vm.nameErrors.firstName}
            />
            <FormField
              label="اسم العائلة"
              value={vm.lastName}
              onChangeText={vm.setLastName}
              editable={!savingName}
              autoComplete="family-name"
              textContentType="familyName"
              maxLength={128}
              hint="اختياري، ويظهر بجانب الاسم الأول."
              error={vm.nameErrors.lastName}
            />

            {vm.nameStatus === 'saved' ? (
              <SuccessBanner message="تم حفظ البيانات الشخصية." />
            ) : null}

            {vm.nameStatus === 'error' && vm.nameError !== null ? (
              <ErrorBanner message={vm.nameError} />
            ) : null}

            <ActionButton
              label="حفظ البيانات الشخصية"
              icon="save"
              loading={savingName}
              loadingLabel="جارٍ الحفظ"
              disabled={!vm.nameDirty || savingName}
              accessibilityLabel="حفظ البيانات الشخصية"
              onPress={vm.saveName}
            />
            {!vm.nameDirty ? (
              <Text style={styles.hint}>عدّل الاسم لتفعيل الحفظ.</Text>
            ) : null}
          </Card>
        </View>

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
            title="المواقع"
            eyebrow="العنوان المفضل"
            body="الموقع المفضل يُدار من صفحة المواقع المحفوظة."
          />
          <Card background={color.surface.base} style={styles.menuCard}>
            <MenuRow
              icon="map-pin"
              label="إدارة المواقع المحفوظة"
              hint="أضف موقعًا أو اختر الموقع الافتراضي لطلبات الخدمة"
              onPress={() => router.push('/(customer)/locations')}
            />
          </Card>
          <Text style={styles.hint}>
            الموقع المفضل المستخدم في طلبات الخدمة يُحدَّد من صفحة المواقع، وليس من هذه الصفحة.
          </Text>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <View accessibilityRole="alert" style={styles.savedBanner}>
      <Icon name="check-circle" size={16} color={color.success.ink} accessible={false} />
      <Text style={styles.savedText}>{message}</Text>
    </View>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <View accessibilityRole="alert" style={styles.errorBanner}>
      <Text style={styles.errorBannerText}>{message}</Text>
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
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  identityCopy: { flex: 1, gap: spacing[1] },
  identityName: {
    ...type.h3,
    color: color.surface.base,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  identityMeta: {
    ...type.label,
    color: color.brand.goldSoft,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  section: { gap: spacing[3] },
  card: { gap: spacing[3] },
  hint: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  menuCard: { paddingHorizontal: 0, paddingVertical: spacing[1] },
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
  bottomSpacer: { height: spacing[2] },
});
