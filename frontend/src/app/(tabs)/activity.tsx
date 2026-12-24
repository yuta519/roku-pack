import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import type { FeedItem } from '@/infra/api-client';
import { getSession, getSignedInUser } from '@/infra/auth';
import { loadLogPreferences } from '@/infra/log-preferences';
import type { WeightUnit } from '@/domain/weight-unit';
import { AccountChangedError, services, type SyncResult } from '@/infra/services';
import type { SpeechLanguage } from '@/infra/speech';
import { useStyles } from '@/ui/styles';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { useSessionChange } from '@/ui/use-session';
import { SyncProblem } from '@/ui/SyncProblem';
import { WorkoutCard } from '@/ui/WorkoutCard';

// Everyone's Workouts, one card each (style "A. Cards").
export default function ActivityScreen() {
  const styles = useStyles();
  const [feed, setFeed] = useState<{ items: FeedItem[]; nextCursor: string | null }>({ items: [], nextCursor: null });
  const [result, setResult] = useState<SyncResult>('done');
  const [loading, setLoading] = useState(false);
  // Exercise names follow the EN/日本語 switch on Log.
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');

  // recheck: only when the user taps ↻ Refresh (not after a session change), so a denial asks whoami at most once.
  const refresh = useCallback(async (options: { recheck: boolean } = { recheck: false }) => {
    loadLogPreferences().then((p) => {
      setLanguage(p.language);
      setWeightUnit(p.weightUnit);
    });
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    // Answers are shown only if the session is the same when they arrive.
    const generation = getSession()?.generation;
    setLoading(true);
    try {
      const loaded = await services.refreshFeed(options);
      if (getSession()?.generation !== generation) return;
      setFeed({ items: loaded.items, nextCursor: loaded.nextCursor });
      setResult(loaded.result);
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  async function loadMore() {
    if (!feed.nextCursor || loading) return;
    const generation = getSession()?.generation;
    setLoading(true);
    try {
      const more = await services.loadMoreFeed(feed.nextCursor);
      if (getSession()?.generation !== generation) return;
      if (more.result === 'notMember') {
        setFeed({ items: [], nextCursor: null });
      } else {
        setFeed((current) => ({
          items: [...current.items, ...more.items.filter((i) => !current.items.some((c) => c.id === i.id))],
          nextCursor: more.nextCursor,
        }));
      }
      setResult(more.result);
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      setLoading(false);
    }
  }

  // Another account, a sign-out or a denial: clear the feed at once, then load for the new session.
  useSessionChange(() => {
    setFeed({ items: [], nextCursor: null });
    setResult('done');
    refresh();
  });

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Activity"
        account
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh the feed"
            disabled={loading}
            style={styles.headerButton}
            onPress={() => refresh({ recheck: true })}
          >
            <Text style={styles.headerButtonText}>↻ Refresh</Text>
          </Pressable>
        }
      />
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        data={feed.items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            {result === 'offline' && <Text style={styles.status}>Offline · showing saved feed</Text>}
            <SyncProblem result={result} onSignedIn={() => refresh()} />
          </>
        }
        ListEmptyComponent={
          // A non-member sees only the message.
          result === 'notMember' ? undefined : <Text style={styles.note}>{loading ? 'Loading…' : 'No workouts yet.'}</Text>
        }
        renderItem={({ item }) => (
          <WorkoutCard card={item} name={item.isYou ? 'You' : item.author} avatarName={item.author} picture={item.isYou ? getSignedInUser()?.picture : undefined} language={language} weightUnit={weightUnit} />
        )}
        ListFooterComponent={
          feed.nextCursor ? (
            <Pressable style={styles.softButton} disabled={loading} onPress={loadMore}>
              <Text style={styles.softButtonText}>{loading ? 'Loading…' : 'Load more'}</Text>
            </Pressable>
          ) : undefined
        }
      />
    </View>
  );
}
