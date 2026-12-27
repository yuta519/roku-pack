import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';

import { loadGoogleIdentity } from '@/infra/auth';
import { onOnline } from '@/infra/connectivity';
import { useTheme } from '@/ui/theme';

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

// A crash shows this instead of a white screen; Reload fetches the newest deploy.
export function ErrorBoundary({ error }: ErrorBoundaryProps) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.background,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        gap: 16,
      }}
    >
      <Text style={{ color: theme.text, fontSize: 20, fontWeight: '800' }}>Something went wrong</Text>
      <Text style={{ color: theme.muted, fontSize: 14, textAlign: 'center' }}>{error.message}</Text>
      <Pressable
        accessibilityLabel="Reload"
        onPress={() => (globalThis as { location?: { reload(): void } }).location?.reload()}
        style={{ backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 28 }}
      >
        <Text style={{ color: theme.onAccent, fontSize: 17, fontWeight: '700' }}>Reload</Text>
      </Pressable>
    </View>
  );
}
