import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { forgetSignedInUser, getSignedInUser } from '@/infra/auth';
import { useStyles } from '@/ui/styles';
import { Avatar } from '@/ui/Avatar';import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { forgetSignedInUser, getSignedInUser } from '@/infra/auth';
import { services } from '@/infra/services';
import { useStyles } from '@/ui/styles';
import { Avatar } from '@/ui/Avatar';
import { NotificationsModal } from '@/ui/NotificationsModal';
import { useSessionChange } from '@/ui/use-session';

// Top right on the tabs: the user's Google picture (or initial); a tap opens name, email, Notifications,
// Switch account and Sign out.
export function AccountMenu() {
  const styles = useStyles();
  const [user, setUser] = useState(getSignedInUser);
  const [open, setOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const insets = useSafeAreaInsets();
  useSessionChange(() => {
    setUser(getSignedInUser());
    setOpen(false);
    setNotifOpen(false);
    setUnreadCount(0);
  });

  useEffect(() => {
    if (!user) return;
    let active = true;
    services
      .loadNotifications()
      .then((res) => {
        if (active && res.result === 'done' && res.page) {
          setUnreadCount(res.page.unread_count);
        }
      })
      .catch(() => {
        // Fail silently so the account menu never breaks.
      });
    return () => {
      active = false;
    };
  }, [user, open]);

  if (!user) return null;

  // Both forget this account on the phone (its waiting and open Workouts stay for it) and open Sign in.
  function leave(reason: 'switch' | 'signedOut') {
    setOpen(false);
    forgetSignedInUser();
    router.replace({ pathname: '/', params: { reason } });
  }

  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" style={styles.headerButton} onPress={() => setOpen((o) => !o)}>
        <Avatar name={user.name || user.email} picture={user.picture} size={36} />
      </Pressable>
      {/* Over the whole screen, so a tap outside the menu closes it. */}
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close the account menu" style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.menu, { top: insets.top + 56, right: 16 }]}>
          <Text style={styles.menuName}>{user.name}</Text>
          <Text style={styles.menuEmail}>{user.email}</Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.menuButton, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
            onPress={() => {
              setOpen(false);
              setNotifOpen(true);
            }}
          >
            <Text style={styles.menuButtonText}>Notifications</Text>
            {unreadCount > 0 ? (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>{unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.menuButton} onPress={() => leave('switch')}>
            <Text style={styles.menuButtonText}>Switch account</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.menuButton} onPress={() => leave('signedOut')}>
            <Text style={styles.menuButtonText}>Sign out</Text>
          </Pressable>
        </View>
      </Modal>
      <NotificationsModal
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
        onUnreadChange={setUnreadCount}
      />
    </View>
  );
}
import { useSessionChange } from '@/ui/use-session';

// Top right on the tabs: the user's Google picture (or initial); a tap opens name, email, Switch account and
// Sign out.
export function AccountMenu() {
  const styles = useStyles();
  const [user, setUser] = useState(getSignedInUser);
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  useSessionChange(() => {
    setUser(getSignedInUser());
    setOpen(false);
  });
  if (!user) return null;

  // Both forget this account on the phone (its waiting and open Workouts stay for it) and open Sign in.
  function leave(reason: 'switch' | 'signedOut') {
    setOpen(false);
    forgetSignedInUser();
    router.replace({ pathname: '/', params: { reason } });
  }

  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" style={styles.headerButton} onPress={() => setOpen((o) => !o)}>
        <Avatar name={user.name || user.email} picture={user.picture} size={36} />
      </Pressable>
      {/* Over the whole screen, so a tap outside the menu closes it. */}
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close the account menu" style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.menu, { top: insets.top + 56, right: 16 }]}>
          <Text style={styles.menuName}>{user.name}</Text>
          <Text style={styles.menuEmail}>{user.email}</Text>
          <Pressable accessibilityRole="button" style={styles.menuButton} onPress={() => leave('switch')}>
            <Text style={styles.menuButtonText}>Switch account</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.menuButton} onPress={() => leave('signedOut')}>
            <Text style={styles.menuButtonText}>Sign out</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}
