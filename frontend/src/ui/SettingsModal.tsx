import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { DEFAULT_WEIGHT_UNIT, type WeightUnit } from '@/domain/user-preferences';
import type { NotificationPrefs } from '@/infra/api-client';
import { loadUserPreferences, saveUserPreferences } from '@/infra/log-preferences';
import { services } from '@/infra/services';
import { useStyles } from '@/ui/styles';

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  friend_activity: true,
  kudos: true,
  comments: true,
};

export function SettingsModal(props: { visible: boolean; onClose: () => void }) {
  const { visible, onClose } = props;
  const styles = useStyles();
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(DEFAULT_WEIGHT_UNIT);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([loadUserPreferences(), services.loadNotificationPrefs()])
      .then(([userPrefs, notifRes]) => {
        if (!active) return;
        setWeightUnit(userPrefs.weightUnit);
        if (notifRes.result === 'done' && notifRes.prefs) {
          setPrefs(notifRes.prefs);
        }
      })
      .catch(() => {
        if (active) setError('Could not load settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible]);

  function changeWeightUnit(unit: WeightUnit) {
    setWeightUnit(unit);
    saveUserPreferences({ weightUnit: unit }).catch(() => {
      setError('Could not save weight unit.');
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
        <Pressable accessibilityLabel="Close settings" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>Settings</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>Close</Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.commentError}>{error}</Text> : null}

          {loading ? (
            <ActivityIndicator />
          ) : (
            <ScrollView contentContainerStyle={{ gap: 12 }}>
              <View style={{ gap: 6 }}>
                <Text style={styles.notifSectionTitle}>Weight unit</Text>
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
