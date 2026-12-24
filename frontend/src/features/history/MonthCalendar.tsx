import { Pressable, Text, View } from 'react-native';

import { monthCells, monthTitle, shiftMonth } from '@/features/history/calendar';
import { useStyles } from '@/ui/styles';
import { localDate } from '@/domain/time';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
  const cells = monthCells(props.year, props.month, props.activeDates, localDate(new Date()));
  const move = (delta: number) => {
    const next = shiftMonth(props.year, props.month, delta);
    props.onMonthChange(next.year, next.month);
  };
  return (
    <View style={styles.card}>
      <View style={styles.calendarHeader}>
        <Pressable accessibilityLabel="Previous month" style={styles.calendarNav} onPress={() => move(-1)}>
          <Text style={styles.calendarNavText}>‹</Text>
        </Pressable>
        <Text style={styles.calendarTitle}>{monthTitle(props.year, props.month)}</Text>
        <Pressable accessibilityLabel="Next month" style={styles.calendarNav} onPress={() => move(1)}>
          <Text style={styles.calendarNavText}>›</Text>
        </Pressable>
      </View>
      <View style={styles.calendarRow}>
        {WEEKDAYS.map((day) => (
          <Text key={day} style={styles.calendarWeekday}>
            {day}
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
