/**
 * Merchant route group layout.
 *
 * Destinations (الرئيسية, المنتجات, الرسائل, الملف الشخصي) through the shared
 * `RoleTabBar` navy surface — the same bottom-navigation visual system as the
 * Customer and Technician experiences. Active state comes from the tested
 * `merchant-tab-routing` module.
 */

import { color } from '@khabir/ui-tokens';
import { Slot, usePathname, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isMerchantFlowRoute, tabIdForPathname } from '@/features/merchant/merchant-tab-routing';
import { RoleTabBar, type ShellTab } from '@/features/shell/role-tab-bar';

const TABS: ReadonlyArray<ShellTab> = [
  { id: 'home', labelAr: 'الرئيسية', icon: 'home' },
  { id: 'products', labelAr: 'المنتجات', icon: 'package' },
  { id: 'messages', labelAr: 'الرسائل', icon: 'message-circle' },
  { id: 'profile', labelAr: 'حسابي', icon: 'user' },
];

export default function MerchantTabsLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const active = tabIdForPathname(pathname);
  // Isolated flows (onboarding, product detail/form, settings) render
  // full-screen with no global tab bar; their own navigation owns the
  // journey. `/products` (the catalog list) stays a tab root.
  const isFlow = isMerchantFlowRoute(pathname);

  if (isFlow) {
    return (
      <View style={styles.root}>
        <SafeAreaView edges={['bottom']} style={styles.safe}>
          <View style={styles.content}>
            <Slot />
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['bottom']} style={styles.safe}>
        <View style={styles.content}>
          <Slot />
        </View>
        <RoleTabBar
          tabs={TABS}
          active={active}
          onChange={(id) => {
            router.replace(merchantTarget(id));
          }}
        />
      </SafeAreaView>
    </View>
  );
}

function merchantTarget(
  id: string,
): '/(merchant)' | '/(merchant)/products' | '/(merchant)/messages' | '/(merchant)/profile' {
  if (id === 'products') return '/(merchant)/products';
  if (id === 'messages') return '/(merchant)/messages';
  if (id === 'profile') return '/(merchant)/profile';
  return '/(merchant)';
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.surface.subtle,
  },
  safe: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
