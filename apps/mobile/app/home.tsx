/**
 * Route entry: /home — compatibility redirect.
 *
 * `/home` is a plausible-but-undeclared path for the app's home surface
 * (the real home is the role-resolved `/(customer)` / `(technician)` /
 * `(merchant)` index at `/`). Before this route existed, deep links to
 * `/home` hit the server before the SPA router ran: the static export
 * only emits HTML for DECLARED routes, and the deployed SPA fallback
 * was not part of every deploy mode, so `/home` (and other unknown
 * authed paths) returned a server 404.
 *
 * Declaring the route makes the static export emit `/home.html`, so
 * every deploy mode serves the app; this screen then hands the visitor
 * to `/` where the root AuthGate resolves the role home for their
 * session (splash → onboarding for anonymous, role home for authed).
 */

import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

export default function HomeRedirectRoute() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/');
  }, [router]);

  return <View style={styles.root} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
});
