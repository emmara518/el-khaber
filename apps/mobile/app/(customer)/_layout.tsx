import { color } from '@khabir/ui-tokens';
import { Slot, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CustomerTabBar } from '@/features/customer/customer-tab-bar';
import { isCustomerFlowRoute, tabIdForPathname } from '@/features/customer/customer-tab-routing';

/**
 * Customer route group layout.
 *
 * Uses the reusable `CustomerTabBar` for the bottom navigation defined
 * in `docs/04_UI_UX.md` §10 and the approved visual reference
 * (الرئيسية, المفضلة, طلب خدمة, طلباتي, حسابي — implemented as home,
 * favorites, requests, maintenance, messages, profile). Expo Router owns
 * navigation state through `Slot`; this layout only renders the active
 * route and the shared tab bar.
 *
 * Navigation uses group-qualified paths (`/(customer)/…`) so the
 * role-aware root shell never resolves a Customer tab into another
 * role's group: Technician/Merchant shells intentionally expose the
 * same URL segments (e.g. `/messages`, `/profile`) per Expo Router
 * group semantics, and the active group disambiguates them.
 */
export default function CustomerTabsLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const active = tabIdForPathname(pathname);
  // Isolated flows (request wizard, order tracking) render full-screen
  // with no global tab bar; their own navigation owns the journey.
  const isFlow = isCustomerFlowRoute(pathname);

  if (isFlow) {
    return (
      <View style={styles.root}>
        <StatusBar style="dark" />
        <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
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
        <CustomerTabBar
          active={active}
          onChange={(id) => {
            router.replace(id === 'home' ? '/(customer)' : `/(customer)/${id}`);
          }}
        />
      </SafeAreaView>
    </View>
  );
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
