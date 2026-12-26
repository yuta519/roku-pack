import { Pressable, Text, View } from 'react-native';

import { monthCells, monthTitle, shiftMonth } from '@/features/history/calendar';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { localDate } from '@/domain/time';

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

// One month of workout days: a day with a workout is filled (active), the rest are plain.
// Tapping an active day selects it; tapping it again clears the selection.
export function MonthCalendar(props: {
  year: number;
  month: number;
  activeDates: ReadonlySet<string>;
  selected: string | null;
  onMonthChange(year: number, month: number): void;
  onSelect(date: string | null): void;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  const cells = monthCells(props.year, props.month, props.activeDates, localDate(new Date()));
  const move = (delta: number) => {
    const next = shiftMonth(props.year, props.month, delta);
    props.onMonthChange(next.year, next.month);
  };
  return (
    <View style={styles.card}>
      <View style={styles.calendarHeader}>
        <Pressable accessibilityLabel={t('previousMonth')} style={styles.calendarNav} onPress={() => move(-1)}>
          <Text style={styles.calendarNavText}>‹</Text>
        </Pressable>
        <Text style={styles.calendarTitle}>{monthTitle(props.year, props.month)}</Text>
        <Pressable accessibilityLabel={t('nextMonth')} style={styles.calendarNav} onPress={() => move(1)}>
          <Text style={styles.calendarNavText}>›</Text>
        </Pressable>
      </View>
      <View style={styles.calendarRow}>
        {WEEKDAY_KEYS.map((key) => (
          <Text key={key} style={styles.calendarWeekday}>
            {t(key)}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, week) => (
        <View key={week} style={styles.calendarRow}>
          {cells.slice(week * 7, week * 7 + 7).map((cell, index) =>
            cell === null ? (
              <View key={index} style={styles.calendarCell} />
            ) : (
              <Pressable
                key={cell.date}
                accessibilityLabel={`${cell.date}${cell.active ? ', workout' : ''}`}
                style={styles.calendarCell}
                onPress={() => props.onSelect(props.selected === cell.date ? null : cell.date)}
              >
                <View
                  style={[
                    styles.calendarDay,
                    cell.active && styles.calendarDayActive,
                    cell.today && styles.calendarDayToday,
                    props.selected === cell.date && styles.calendarDaySelected,
                  ]}
                >
                  <Text style={[styles.calendarDayText, cell.active && styles.calendarDayTextActive]}>{cell.day}</Text>
                </View>
              </Pressable>
            ),
          )}
        </View>
      ))}
    </View>
  );
}
