import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  createRestTimer,
  formatPresetLabel,
  formatRestSeconds,
  pauseRestTimer,
  REST_PRESETS,
  resetRestTimer,
  startRestTimer,
  tickRestTimer,
} from '@/domain/rest-timer';
import { hapticRestDone } from '@/infra/haptics';
import { cancelRestTimerNotification, scheduleRestTimerNotification } from '@/infra/platform';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function RestTimer() {
  const styles = useStyles();
  const { t } = useI18n();
  const [timer, setTimer] = useState(() => createRestTimer(90));
  const [expanded, setExpanded] = useState(false);
  const prevStatusRef = useRef(timer.status);

  useEffect(() => {
    if (prevStatusRef.current === 'running' && timer.status === 'done') {
      void hapticRestDone();
      void cancelRestTimerNotification();
    }
    prevStatusRef.current = timer.status;
  }, [timer.status]);

  useEffect(() => {
    return () => {
      void cancelRestTimerNotification();
    };
  }, []);

  useEffect(() => {
    if (timer.status !== 'running') return;
    const id = setInterval(() => {
      setTimer((current) => tickRestTimer(current, Date.now()));
    }, 250);
    return () => clearInterval(id);
  }, [timer.status]);

  const isDone = timer.status === 'done';
  const showClock = expanded || timer.status !== 'idle';
  const primaryLabel =
    timer.status === 'running'
      ? t('restPause')
      : timer.status === 'paused'
        ? t('restResume')
        : timer.status === 'done'
          ? t('restRestart')
          : t('restStart');

  const handlePrimary = () => {
    const nowMs = Date.now();
    if (timer.status === 'running') {
      void cancelRestTimerNotification();
      setTimer((current) => pauseRestTimer(current, nowMs));
    } else {
      const next = startRestTimer(timer, nowMs);
      setTimer(next);
      void scheduleRestTimerNotification(next.remainingSec, 'Roku Pack', t('restDoneNotifBody'));
    }
  };

  return (
    <View style={[styles.restTimerCard, isDone && styles.restTimerCardDone]}>
      <Pressable
        style={styles.restTimerHeader}
        onPress={() => setExpanded((prev) => !prev)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t('restTimer')}
      >
        <Text style={[styles.restTimerLabel, isDone && styles.restTimerLabelDone]}>
          ⏱ {isDone ? t('restDone') : t('restTimer')}
        </Text>
        <View style={styles.restTimerHeaderRight}>
          {showClock && (
            <Text style={[styles.restTimerClock, isDone && styles.restTimerClockDone]}>
              {formatRestSeconds(timer.remainingSec)}
            </Text>
          )}
          <Text style={styles.restTimerChevron}>{expanded ? '▲' : '▼'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <>
          <View style={styles.restTimerPresets}>
            {REST_PRESETS.map((sec) => {
              const selected = timer.durationSec === sec;
              return (
                <Pressable
                  key={sec}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[styles.restPresetChip, selected && styles.restPresetChipSelected]}
                  onPress={() => {
                    void cancelRestTimerNotification();
                    setTimer((current) => resetRestTimer(current, sec));
                  }}
                >
                  <Text style={[styles.restPresetText, selected && styles.restPresetTextSelected]}>
                    {formatPresetLabel(sec)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.buttonRow}>
            <Pressable
              accessibilityRole="button"
              style={[styles.primarySmallButton, styles.buttonInRow]}
              onPress={handlePrimary}
            >
              <Text style={styles.primarySmallButtonText}>{primaryLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={timer.status === 'idle'}
              style={[styles.softButton, styles.buttonInRow, timer.status === 'idle' && styles.buttonDisabled]}
              onPress={() => {
                void cancelRestTimerNotification();
                setTimer((current) => resetRestTimer(current));
              }}
            >
              <Text style={styles.softButtonText}>{t('restReset')}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}
