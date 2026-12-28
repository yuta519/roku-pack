import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { DEFAULT_IDLE_MINUTES, IDLE_TIMEOUT_OPTIONS } from '@/domain/idle-workout';
import { DEFAULT_WEIGHT_UNIT, type WeightUnit } from '@/domain/user-preferences';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import type { NotificationPrefs } from '@/infra/api-client';
import { loadLogPreferences, saveSpeechLanguage, saveUserPreferences } from '@/infra/log-preferences';
import { services } from '@/infra/services';
import type { SpeechLanguage } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  friend_activity: true,
  kudos: true,
  comments: true,
  language: 'en-US',
  partner_nudges: true,
};

export function SettingsModal(props: { visible: boolean; onClose: () => void }) {
  const { visible, onClose } = props;
  const styles = useStyles();
  const { language, t } = useI18n();
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(DEFAULT_WEIGHT_UNIT);
  const [idleMinutes, setIdleMinutes] = useState<number>(DEFAULT_IDLE_MINUTES);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const push = usePushNotifications(visible, {
    enableError: t('pushEnableError'),
    saveError: t('pushSaveError'),
  });

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([loadLogPreferences(), services.loadNotificationPrefs()])
      .then(([userPrefs, notifRes]) => {
        if (!active) return;
        setWeightUnit(userPrefs.weightUnit);
        setIdleMinutes(userPrefs.idleMinutes);
        if (notifRes.result === 'done' && notifRes.prefs) {
          setPrefs(notifRes.prefs);
        }
      })
      .catch(() => {
        if (active) setError(t('settingsLoadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, t]);

  function changeLanguage(next: SpeechLanguage) {
    saveSpeechLanguage(next).catch(() => {
      setError(t('settingsLoadError'));
    });
    const nextPrefs: NotificationPrefs = { ...prefs, language: next };
    setPrefs(nextPrefs);
    services.saveNotificationPrefs(nextPrefs).catch(() => {});
  }

  function changeWeightUnit(unit: WeightUnit) {
    setWeightUnit(unit);
    saveUserPreferences({ weightUnit: unit }).catch(() => {
      setError(t('weightUnitSaveError'));
    });
  }

  function changeIdleMinutes(mins: number) {
    setIdleMinutes(mins);
    saveUserPreferences({ idleMinutes: mins }).catch(() => {
      setError(t('idleSaveError'));
    });
  }

  async function togglePref(key: keyof NotificationPrefs, value: boolean) {
    const prev = prefs;
    const next: NotificationPrefs = { ...prefs, [key]: value };
    setPrefs(next);
    setError(null);
    try {
      const res = await services.saveNotificationPrefs(next);
      if (res.result === 'done' && res.prefs) {
        setPrefs(res.prefs);
      } else {
        setPrefs(prev);
        setError(t('notifSaveError'));
      }
    } catch {
      setPrefs(prev);
      setError(t('notifSaveError'));
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('settings')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.commentError}>{error}</Text> : null}

          {loading ? (
            <ActivityIndicator />
          ) : (
            <ScrollView contentContainerStyle={{ gap: 12 }}>
              <View style={{ gap: 6 }}>
                <Text style={styles.notifSectionTitle}>{t('languageLabel')}</Text>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {(
                    [
                      { value: 'en-US', label: t('languageEn') },
                      { value: 'ja-JP', label: t('languageJa') },
                    ] as const
                  ).map((opt) => (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: language === opt.value }}
                      style={[styles.chip, language === opt.value && styles.chipSelected]}
                      onPress={() => changeLanguage(opt.value)}
                    >
                      <Text style={[styles.chipText, language === opt.value && styles.chipTextSelected]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.notifSectionTitle}>{t('weightUnit')}</Text>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {(['kg', 'lb'] as const).map((unit) => (
                    <Pressable
                      key={unit}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: weightUnit === unit }}
                      style={[styles.chip, weightUnit === unit && styles.chipSelected]}
                      onPress={() => changeWeightUnit(unit)}
                    >
                      <Text style={[styles.chipText, weightUnit === unit && styles.chipTextSelected]}>{unit}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.notifSectionTitle}>{t('autoFinishIdle')}</Text>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {IDLE_TIMEOUT_OPTIONS.map((mins) => (
                    <Pressable
                      key={mins}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: idleMinutes === mins }}
                      style={[styles.chip, idleMinutes === mins && styles.chipSelected]}
                      onPress={() => changeIdleMinutes(mins)}
                    >
                      <Text style={[styles.chipText, idleMinutes === mins && styles.chipTextSelected]}>
                        {mins === 0 ? t('idleOff') : `${mins}m`}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.notifSection}>
                <Text style={styles.notifSectionTitle}>{t('notificationSettings')}</Text>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>{t('notifications')}</Text>
                  <Switch value={prefs.enabled} onValueChange={(v) => togglePref('enabled', v)} />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>{t('friendActivity')}</Text>
                  <Switch
                    value={prefs.friend_activity}
                    disabled={!prefs.enabled}
                    onValueChange={(v) => togglePref('friend_activity', v)}
                  />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>{t('kudos')}</Text>
                  <Switch value={prefs.kudos} disabled={!prefs.enabled} onValueChange={(v) => togglePref('kudos', v)} />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>{t('comments')}</Text>
                  <Switch
                    value={prefs.comments}
                    disabled={!prefs.enabled}
                    onValueChange={(v) => togglePref('comments', v)}
                  />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>{t('notifPartnerNudges')}</Text>
                  <Switch
                    value={prefs.partner_nudges !== false}
                    disabled={!prefs.enabled}
                    onValueChange={(v) => togglePref('partner_nudges', v)}
                  />
                </View>
                <View style={styles.prefRow}>
                  <Text style={styles.prefLabel}>{t('pushNotifications')}</Text>
                  <Switch
                    value={push.pushSubscribed}
                    disabled={!prefs.enabled || !push.supported || !push.vapidConfigured || push.pushBusy}
                    onValueChange={(v) => void push.togglePush(v)}
                  />
                </View>
                {!push.supported ? (
                  <Text style={styles.note}>{t('pushNotSupported')}</Text>
                ) : !push.vapidConfigured ? (
                  <Text style={styles.note}>{t('pushNotConfigured')}</Text>
                ) : push.pushNote ? (
                  <Text style={styles.note}>{push.pushNote}</Text>
                ) : null}
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}
