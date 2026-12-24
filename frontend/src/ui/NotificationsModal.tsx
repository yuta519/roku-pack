import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import type { AppNotification, NotificationPrefs } from '@/infra/api-client';
import { services } from '@/infra/services';
import { formatCardTime } from '@/ui/cards';
import { useStyles } from '@/ui/styles';

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  friend_activity: true,
  kudos: true,
  comments: true,
};

export function NotificationsModal(props: {
  visible: boolean;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
}) {
  const { visible, onClose, onUnreadChange } = props;
  const styles = useStyles();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([services.loadNotifications(), services.loadNotificationPrefs()])
      .then(([notifRes, prefsRes]) => {
        if (!active) return;
        if (notifRes.result === 'done' && notifRes.page) {
          setItems(notifRes.page.notifications);
          setUnreadCount(notifRes.page.unread_count);
          onUnreadChange?.(notifRes.page.unread_count);
        } else {
          setError('Could not load notifications.');
        }
        if (prefsRes.result === 'done' && prefsRes.prefs) {
          setPrefs(prefsRes.prefs);
        }
      })
      .catch(() => {
        if (active) setError('Could not load notifications.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, onUnreadChange]);

  async function markOneRead(n: AppNotification) {
    if (n.read) return;
    const prevItems = items;
    const prevCount = unreadCount;
    const nextCount = Math.max(0, unreadCount - 1);
    setItems(items.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    setUnreadCount(nextCount);
    onUnreadChange?.(nextCount);
    try {
      const res = await services.markNotificationsRead({ ids: [n.id] });
      if (res.result !== 'done') {
        setItems(prevItems);
        setUnreadCount(prevCount);
        onUnreadChange?.(prevCount);
      }
    } catch {
      setItems(prevItems);
      setUnreadCount(prevCount);
      onUnreadChange?.(prevCount);
    }
  }

  async function markAllRead() {
    if (unreadCount <= 0) return;
    const prevItems = items;
    const prevCount = unreadCount;
    setItems(items.map((x) => ({ ...x, read: true })));
    setUnreadCount(0);
    onUnreadChange?.(0);
    try {
      const res = await services.markNotificationsRead({ all: true });
      if (res.result !== 'done') {
        setItems(prevItems);
        setUnreadCount(prevCount);
        onUnreadChange?.(prevCount);
      }
    } catch {
      setItems(prevItems);
      setUnreadCount(prevCount);
      onUnreadChange?.(prevCount);
    }
  }

  async function togglePref(key: keyof NotificationPrefs, value: boolean) {
    const prev = prefs;
    const next: NotificationPrefs = { ...prefs, [key]: value };
    setPrefs(next);
    try {
      const res = await services.saveNotificationPrefs(next);
      if (res.result === 'done' && res.prefs) {
        setPrefs(res.prefs);
      } else {
        setPrefs(prev);
        setError('Could not save notification settings.');
      }
    } catch {
      setPrefs(prev);
      setError('Could not save notification settings.');
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel="Close notifications" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>Notifications</Text>
            <View style={styles.buttonRow}>
              {unreadCount > 0 ? (
                <Pressable accessibilityRole="button" style={styles.softButton} onPress={markAllRead}>
                  <Text style={styles.softButtonText}>Mark all read</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
                <Text style={styles.softButtonText}>Close</Text>
              </Pressable>
            </View>
          </View>

          {error ? <Text style={styles.commentError}>{error}</Text> : null}

          {loading ? (
            <ActivityIndicator />
          ) : (
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {items.length === 0 ? (
                <Text style={styles.notifMeta}>No notifications yet.</Text>
              ) : (
                items.map((n) => (
                  <Pressable
                    key={n.id}
                    accessibilityRole="button"
                    style={[styles.notifRow, !n.read && styles.notifRowUnread]}
                    onPress={() => markOneRead(n)}
                  >
                    {!n.read ? <View style={styles.notifDot} /> : null}
                    <View style={styles.notifBody}>
                      <Text style={styles.notifMessage}>{n.message}</Text>
                      <Text style={styles.notifMeta}>{formatCardTime(n.created_at, new Date())}</Text>
                    </View>
                  </Pressable>
                ))
              )}

              <View style={styles.notifSection}>
                <Text style={styles.notifSectionTitle}>Notification settings</Text>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>Notifications</Text>
                  <Switch value={prefs.enabled} onValueChange={(v) => togglePref('enabled', v)} />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>Friend activity</Text>
                  <Switch
                    value={prefs.friend_activity}
                    disabled={!prefs.enabled}
                    onValueChange={(v) => togglePref('friend_activity', v)}
                  />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>Kudos</Text>
                  <Switch
                    value={prefs.kudos}
                    disabled={!prefs.enabled}
                    onValueChange={(v) => togglePref('kudos', v)}
                  />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>Comments</Text>
                  <Switch
                    value={prefs.comments}
                    disabled={!prefs.enabled}
                    onValueChange={(v) => togglePref('comments', v)}
                  />
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}
