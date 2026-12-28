import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { formatNotificationMessage } from '@/domain/notification-format';
import type { AppNotification } from '@/infra/api-client';
import { services } from '@/infra/services';
import { formatCardTime } from '@/ui/cards';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function NotificationsModal(props: {
  visible: boolean;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
}) {
  const { visible, onClose, onUnreadChange } = props;
  const styles = useStyles();
  const { language, t } = useI18n();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    services
      .loadNotifications()
      .then((notifRes) => {
        if (!active) return;
        if (notifRes.result === 'done' && notifRes.page) {
          setItems(notifRes.page.notifications);
          setUnreadCount(notifRes.page.unread_count);
          onUnreadChange?.(notifRes.page.unread_count);
        } else {
          setError(t('notificationsLoadError'));
        }
      })
      .catch(() => {
        if (active) setError(t('notificationsLoadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, onUnreadChange, t]);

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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('notifications')}</Text>
            <View style={styles.buttonRow}>
              {unreadCount > 0 ? (
                <Pressable accessibilityRole="button" style={styles.softButton} onPress={markAllRead}>
                  <Text style={styles.softButtonText}>{t('markAllRead')}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
                <Text style={styles.softButtonText}>{t('close')}</Text>
              </Pressable>
            </View>
          </View>

          {error ? <Text style={styles.commentError}>{error}</Text> : null}

          {loading ? (
            <ActivityIndicator />
          ) : (
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {items.length === 0 ? (
                <Text style={styles.notifMeta}>{t('noNotifications')}</Text>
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
                      <Text style={styles.notifMessage}>{formatNotificationMessage(n, language)}</Text>
                      <Text style={styles.notifMeta}>{formatCardTime(n.created_at, new Date())}</Text>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}
