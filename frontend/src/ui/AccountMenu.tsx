import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DEFAULT_THEME_PREFERENCE, type ThemePreference } from '@/domain/user-preferences';
import { forgetSignedInUser, getSignedInUser } from '@/infra/auth';
import { loadUserPreferences, saveThemePreference, subscribeThemePreference } from '@/infra/log-preferences';
import { Avatar } from '@/ui/Avatar';
import { ConnectAiModal } from '@/ui/ConnectAiModal';
import { useI18n } from '@/ui/i18n';
import { NotificationsModal } from '@/ui/NotificationsModal';
import { useNotifications } from '@/ui/notifications-context';
import { ProfileModal } from '@/ui/ProfileModal';
import { ProgressModal } from '@/ui/ProgressModal';
import { SettingsModal } from '@/ui/SettingsModal';
import { useStyles } from '@/ui/styles';
import { useSessionChange } from '@/ui/use-session';

// Top right on the tabs: the user's Google picture (or initial); a tap opens name, email, Notifications,
// Settings, Switch account and Sign out.
export function AccountMenu() {
  const styles = useStyles();
  const { language, t } = useI18n();
  const [user, setUser] = useState(getSignedInUser);
  const [open, setOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectAiOpen, setConnectAiOpen] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  const { unreadCount, setUnreadCount, refreshUnread } = useNotifications();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    let active = true;
    loadUserPreferences()
      .then((prefs) => {
        if (active) setThemePref(prefs.theme);
      })
      .catch(() => {});
    const unsubscribe = subscribeThemePreference(setThemePref);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  useSessionChange(() => {
    setUser(getSignedInUser());
    setOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    setProgressOpen(false);
    setSettingsOpen(false);
    setConnectAiOpen(false);
  });

  useEffect(() => {
    if (open) {
      refreshUnread();
    }
  }, [open, refreshUnread]);

  if (!user) return null;

  // Both forget this account on the phone (its waiting and open Workouts stay for it) and open Sign in.
  function leave(reason: 'switch' | 'signedOut') {
    setOpen(false);
    forgetSignedInUser();
    router.replace({ pathname: '/', params: { reason } });
  }

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('accountLabel')}
        style={styles.headerButton}
        onPress={() => setOpen((o) => !o)}
      >
        <Avatar name={user.name || user.email} picture={user.picture} size={36} />
      </Pressable>
      {/* Over the whole screen, so a tap outside the menu closes it. */}
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel={t('closeAccountMenu')} style={styles.backdrop} onPress={() => setOpen(false)} />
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
            <Text style={styles.menuButtonText}>{t('notifications')}</Text>
            {unreadCount > 0 ? (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>{unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={styles.menuButton}
            onPress={() => {
              setOpen(false);
              setProfileOpen(true);
            }}
          >
            <Text style={styles.menuButtonText}>{t('profile')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={styles.menuButton}
            onPress={() => {
              setOpen(false);
              setProgressOpen(true);
            }}
          >
            <Text style={styles.menuButtonText}>
              {language === 'ja-JP' ? 'レベル・パートナー' : 'Levels & Partners'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={styles.menuButton}
            onPress={() => {
              setOpen(false);
              setSettingsOpen(true);
            }}
          >
            <Text style={styles.menuButtonText}>{t('settings')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={styles.menuButton}
            onPress={() => {
              setOpen(false);
              setConnectAiOpen(true);
            }}
          >
            <Text style={styles.menuButtonText}>{t('connectAi')}</Text>
          </Pressable>
          <View style={{ gap: 6, paddingVertical: 6 }}>
            <Text style={styles.notifSectionTitle}>{t('themeLabel')}</Text>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('themeLabel')}>
              {(
                [
                  { value: 'system', label: t('themeSystem') },
                  { value: 'light', label: t('themeLight') },
                  { value: 'dark', label: t('themeDark') },
                ] as const
              ).map((opt) => (
                <Pressable
                  key={opt.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: themePref === opt.value }}
                  style={[styles.chip, themePref === opt.value && styles.chipSelected]}
                  onPress={() => saveThemePreference(opt.value)}
                >
                  <Text style={[styles.chipText, themePref === opt.value && styles.chipTextSelected]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Pressable accessibilityRole="button" style={styles.menuButton} onPress={() => leave('switch')}>
            <Text style={styles.menuButtonText}>{t('switchAccount')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.menuButton} onPress={() => leave('signedOut')}>
            <Text style={styles.menuButtonText}>{t('signOut')}</Text>
          </Pressable>
        </View>
      </Modal>
      <NotificationsModal visible={notifOpen} onClose={() => setNotifOpen(false)} onUnreadChange={setUnreadCount} />
      <ProfileModal visible={profileOpen} onClose={() => setProfileOpen(false)} />
      <ProgressModal visible={progressOpen} onClose={() => setProgressOpen(false)} />
      <SettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ConnectAiModal visible={connectAiOpen} onClose={() => setConnectAiOpen(false)} />
    </View>
  );
}
