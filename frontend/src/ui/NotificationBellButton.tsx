import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { getSignedInUser } from '@/infra/auth';
import { useI18n } from '@/ui/i18n';
import { NotificationsModal } from '@/ui/NotificationsModal';
import { useNotifications } from '@/ui/notifications-context';
import { useStyles } from '@/ui/styles';
import { useSessionChange } from '@/ui/use-session';

// Header bell icon next to the avatar: shows an unread badge and opens NotificationsModal on tap.
export function NotificationBellButton() {
  const styles = useStyles();
  const { t } = useI18n();
  const [user, setUser] = useState(getSignedInUser);
  const [notifOpen, setNotifOpen] = useState(false);
  const { unreadCount, setUnreadCount, refreshUnread } = useNotifications();

  useSessionChange(() => {
    setUser(getSignedInUser());
    setNotifOpen(false);
  });

  if (!user) return null;

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unreadCount > 0 ? `${t('notifications')} (${unreadCount})` : t('notifications')}
        style={[styles.headerButton, styles.notifBellTouchTarget]}
        onPress={() => {
          setNotifOpen(true);
          refreshUnread();
        }}
      >
        <View style={styles.notifBellButton}>
          <Text style={styles.notifBellIcon}>🔔</Text>
          {unreadCount > 0 ? (
            <View style={styles.notifBellBadge}>
              <Text style={styles.notifBellBadgeText}>{badgeLabel}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <NotificationsModal visible={notifOpen} onClose={() => setNotifOpen(false)} onUnreadChange={setUnreadCount} />
    </View>
  );
}
