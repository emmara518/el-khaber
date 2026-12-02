/**
 * Route-level code splitting helper for the static web export.
 *
 * Expo Router v4 (SDK 52) renders the whole route graph into ONE entry
 * bundle on web: `experiments.asyncRoutes` is native-only in this SDK and
 * metro emits a single `entry-*.js` no matter how many routes exist, so
 * every route paid for every screen (~2.6 MB decoded). This helper makes
 * the heavy per-role presentation modules async chunks instead: the route
 * files stay synchronous (router table, static HTML shells and typed
 * routes are unchanged) while the screen implementation is fetched on
 * first navigation.
 *
 * Verified against SDK 52 metro web (2026-12-02): a dynamic `import()` of
 * a module reachable ONLY through this loader is emitted as its own
 * chunk under `_expo/static/js/web/` and loaded by `@expo/metro-runtime`'s
 * async-require on both the client and the static export. Modules also
 * reachable from the synchronous graph stay in the entry bundle.
 *
 * The fallback is a plain centered spinner — chunks are tens of KB and
 * the flash is brief. It renders on the exported route HTML too (SSG),
 * which is honest: the real screen is one small chunk away.
 */

import { color } from '@khabir/ui-tokens';
import {
  lazy,
  Suspense,
  type ComponentProps,
  type ComponentType,
} from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface.base,
  },
});

function ScreenFallback() {
  return (
    <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel="جارٍ التحميل">
      <ActivityIndicator size="large" color={color.brand.navy} />
    </View>
  );
}

/**
 * Wrap a dynamic screen loader in `React.lazy` + `Suspense`.
 *
 * The loader MUST target a module that is not statically imported
 * anywhere else in the app (that would pull it back into the entry
 * bundle). The returned value has the wrapped screen's own component
 * type, so callers render it with the screen's real props — including
 * nothing at all for prop-less screens.
 */
export function lazyScreen<T extends
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- React.lazy's loader contract requires ComponentType<any>; `never` props break variance.
  ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
): T {
  const Screen = lazy(loader);
  const LazyScreen = (props: ComponentProps<T>) => (
    <Suspense fallback={<ScreenFallback />}>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the
          props/instance relationship is erased here by design: `lazy`
          gives us the component, the cast only reattaches the loader's
          prop type for callers. */}
      <Screen {...(props as any)} />
    </Suspense>
  );
  return LazyScreen as unknown as T;
}
