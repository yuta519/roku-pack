import { useEffect } from 'react';
import { Tabs } from 'expo-router';

import { getIdToken } from '@/infra/auth';
import { services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { NotificationsProvider, useNotifications } from '@/ui/notifications-context';
import { useTheme } from '@/ui/theme';

function TabsWithNotifications() {
  const theme = useTheme();
  const { t } = useI18n();
  const { unreadCount } = useNotifications();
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
      <Tabs.Screen
        name="activity"
        options={{
          title: t('tabActivity'),
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: theme.accent, color: theme.onAccent, fontSize: 11, fontWeight: '700' },
        }}
      />
    </Tabs>
  );
}

// Bottom tabs: Log | History | Activity. Sign in is outside this group, so it has no tabs.
export default function TabsLayout() {
  return (
    <NotificationsProvider>
      <TabsWithNotifications />
    </NotificationsProvider>
  );
}
