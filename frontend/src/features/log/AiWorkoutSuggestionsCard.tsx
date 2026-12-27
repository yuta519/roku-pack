import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import type { AiWorkoutSuggestion } from '@/infra/api-client';
import { services } from '@/infra/services';
import { useStyles } from '@/ui/styles';

// AI-enhanced workout suggestions card (issue 98 Phase 2).
// Gracefully falls back when offline, unconfigured, or unavailable.
export function AiWorkoutSuggestionsCard(props: {
  onStartSuggestion: (suggestion: AiWorkoutSuggestion) => void | Promise<void>;
  disabled?: boolean;
}) {
  const { onStartSuggestion, disabled = false } = props;
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState<'ai' | 'fallback' | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<AiWorkoutSuggestion[]>([]);

  async function loadSuggestions() {
    if (loading) return;
    setLoading(true);
    try {
      const res = await services.suggestWorkoutsAi();
      setSource(res.source);
      setReason(res.reason);
      setSuggestions(res.suggestions);
    } catch {
      setSource('fallback');
      setReason('ai_unavailable');
      setSuggestions([]);
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && source === null && !loading) {
      void loadSuggestions();
    }
  }

  const fallbackMessage =
    reason === 'gemini_unconfigured'
      ? 'AI suggestions are not configured yet. Standard suggestions remain available during your workout.'
      : reason === 'offline'
        ? 'Offline — AI suggestions are unavailable right now.'
        : reason === 'unauthenticated'
          ? 'Sign in to load AI-enhanced workout suggestions.'
          : 'AI suggestions are temporarily unavailable. Standard suggestions remain available during your workout.';

  return (
    <View style={styles.restTimerCard}>
      <Pressable
        style={styles.restTimerHeader}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel="AI Workout Suggestions"
      >
        <Text style={styles.restTimerLabel}>AI Workout Suggestions</Text>
        <View style={styles.restTimerHeaderRight}>
          {source === 'ai' && (
            <View style={[styles.chip, styles.chipSelected]}>
              <Text style={[styles.chipText, styles.chipTextSelected]}>AI-enhanced</Text>
            </View>
          )}
          <Text style={styles.restTimerChevron}>{expanded ? '▲' : '▼'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <View style={{ gap: 10 }}>
          {loading ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
              <ActivityIndicator />
              <Text style={styles.note}>Generating suggestions…</Text>
            </View>
          ) : source === 'ai' && suggestions.length > 0 ? (
            <>
              {suggestions.map((suggestion, idx) => (
                <View key={`${suggestion.title}-${idx}`} style={[styles.nextExRow, { alignItems: 'flex-start' }]}>
                  <View style={styles.nextExTextWrap}>
                    <Text style={styles.nextExName}>{suggestion.title}</Text>
                    {suggestion.reason ? <Text style={styles.nextExSub}>{suggestion.reason}</Text> : null}
                    {suggestion.exercises.map((ex, exIdx) => (
                      <Text key={`${ex.exercise_id}-${exIdx}`} style={styles.note}>
                        • {ex.name} ({ex.sets}×{ex.reps}
                        {ex.weight_kg > 0 ? `, ${ex.weight_kg} kg` : ''})
                      </Text>
                    ))}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Start ${suggestion.title}`}
                    style={[styles.softButton, disabled && styles.buttonDisabled]}
                    disabled={disabled}
                    onPress={() => void onStartSuggestion(suggestion)}
                  >
                    <Text style={styles.softButtonText}>Start</Text>
                  </Pressable>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.note}>{fallbackMessage}</Text>
          )}

          <Pressable
            accessibilityRole="button"
            style={{ alignSelf: 'flex-end', paddingVertical: 4 }}
            disabled={loading}
            onPress={() => void loadSuggestions()}
          >
            <Text style={styles.useLink}>Refresh</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
