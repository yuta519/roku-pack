import { useEffect } from 'react';
import { Tabs } from 'expo-router';

import { getIdToken } from '@/infra/auth';
import { services } from '@/infra/services';
import { useTheme } from '@/ui/theme';

// Bottom tabs: Log | History | Activity. Sign in is outside this group, so it has no tabs.
export default function TabsLayout() {
  const theme = useTheme();
  useEffect(() => {
    const token = getIdToken();
    if (token && !token.startsWith('rp1.')) {
      void services.checkMembership();
    }
  }, []);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: { backgroundColor: theme.background, borderTopColor: theme.border },
        tabBarLabelStyle: { fontSize: 15, fontWeight: '700' },
        tabBarIconStyle: { display: 'none' },
        sceneStyle: { backgroundColor: theme.background },
      }}
    >
      <Tabs.Screen name="log" options={{ title: 'Log' }} />
      <Tabs.Screen name="history" options={{ title: 'History' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
    </Tabs>
  );
}
