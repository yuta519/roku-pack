import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { loadGoogleIdentity } from '../auth';
import { onOnline } from '../connectivity';
import { DEMO_MODE } from '../demo/demo-mode';
import { styles } from '../styles';

export default function RootLayout() {
  useEffect(() => {
    // Load early so a later tap can open Google's popup straight away; try again when back online.
    // Failures are ignored here; the Sign in tap shows the message.
    const load = () => loadGoogleIdentity().catch(() => {});
    load();
    return onOnline(load);
  }, []);

  return (
    <Stack
      screenOptions={
        DEMO_MODE ? { headerRight: () => <Text style={[styles.demoLabel, { marginRight: 12 }]}>Demo mode</Text> } : {}
      }
    >
      <Stack.Screen name="index" options={{ title: 'Roku Pack' }} />
      <Stack.Screen name="log" options={{ title: 'Log', headerBackVisible: false }} />
      <Stack.Screen name="history" options={{ title: 'History' }} />
    </Stack>
  );
}
