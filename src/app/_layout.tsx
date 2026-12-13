import { Stack } from 'expo-router';
import { useEffect } from 'react';

import { loadGoogleIdentity } from '../auth';
import { onOnline } from '../connectivity';
import { useTheme } from '../theme';

export default function RootLayout() {
  const theme = useTheme();

  useEffect(() => {
    // Load early so a later tap can open Google's popup straight away; try again when back online.
    // Failures are ignored here; the Sign in tap shows the message.
    const load = () => loadGoogleIdentity().catch(() => {});
    load();
    return onOnline(load);
  }, []);

  // Screens draw their own title row.
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }} />;
}
