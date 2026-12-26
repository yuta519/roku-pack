import { Pressable, Text, View } from 'react-native';

import type { WorkoutSuggestion } from '@/domain/workout-suggestions';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function WorkoutSuggestionsCard(props: {
  suggestions: WorkoutSuggestion[];
  busy: boolean;
  onSelect: (suggestion: WorkoutSuggestion) => void;
}) {
  const { suggestions, busy, onSelect } = props;
  const styles = useStyles();
  const theme = useTheme();

  if (suggestions.length === 0) return null;
  const isStarter = suggestions[0].mode === 'starter';

  return (
    <View style={[styles.card, { gap: 10 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={styles.menuName}>Today's 3 ideas</Text>
        <Text style={styles.notifMeta}>{isStarter ? 'Starter templates' : 'Based on history'}</Text>
      </View>

      {suggestions.map((suggestion) => {
        const totalSets = suggestion.exercises.reduce((sum, ex) => sum + ex.sets, 0);
        return (
          <View
            key={suggestion.id}
            style={[
              styles.notifRow,
              {
                borderRadius: 12,
                paddingVertical: 10,
                paddingHorizontal: 10,
                backgroundColor: theme.field,
                alignItems: 'center',
              },
            ]}
          >
            <View style={styles.notifBody}>
              <Text style={styles.notifMessage}>{suggestion.title}</Text>
              <Text style={styles.notifMeta}>
                {suggestion.reason} · {suggestion.exercises.length} exercises · {totalSets} sets
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Start ${suggestion.title}`}
              style={[styles.softButton, busy && styles.buttonDisabled]}
              disabled={busy}
              onPress={() => onSelect(suggestion)}
            >
              <Text style={styles.softButtonText}>Start</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
