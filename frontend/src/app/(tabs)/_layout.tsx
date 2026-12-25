import { useEffect } from 'react';
import { Tabs } from 'expo-router';

import { getIdToken } from '@/infra/auth';
import { services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { useTheme } from '@/ui/theme';

// Bottom tabs: Log | History | Activity. Sign in is outside this group, so it has no tabs.
export default function TabsLayout() {
  const theme = useTheme();
  const { t } = useI18n();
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
      <Tabs.Screen name="log" options={{ title: t('tabLog') }} />
      <Tabs.Screen name="history" options={{ title: t('tabHistory') }} />
      <Tabs.Screen name="activity" options={{ title: t('tabActivity') }} />
    </Tabs>
  );
}
