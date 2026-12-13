import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import type { FeedItem } from '../../api-client';
import { getSession, getSignedInUser } from '../../auth';
import { avatarColorIndex, avatarInitial, feedStats, formatFeedTime, setLines } from '../../feed';
import { AccountChangedError, services, type SyncResult } from '../../services';
import { useStyles, type Styles } from '../../styles';
import { useTheme, type Theme } from '../../theme';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { useSessionChange } from '../../ui/use-session';
import { SyncProblem } from '../../ui/SyncProblem';

// One workout, style "A. Cards". Everything from other members is shown as plain text.
function FeedCard({ item, styles, theme }: { item: FeedItem; styles: Styles; theme: Theme }) {
  const name = item.isYou ? 'You' : item.author;
  const stats = feedStats(item.sets);
  return (
    <View style={styles.card}>
      <View style={styles.feedHeader}>
        <View style={[styles.avatar, { backgroundColor: theme.avatars[avatarColorIndex(name, theme.avatars.length)] }]}>
          <Text style={styles.avatarText}>{avatarInitial(name, item.isYou)}</Text>
        </View>
        <View>
          <Text style={styles.author}>{name}</Text>
          <Text style={styles.feedTime}>{formatFeedTime(item.created_at, new Date())}</Text>
        </View>
      </View>
      {stats ? (
        <>
          <View style={styles.statsRow}>
            <Stat value={String(stats.exercises)} label={stats.exercises === 1 ? 'exercise' : 'exercises'} styles={styles} />
            <Stat value={String(stats.sets)} label={stats.sets === 1 ? 'set' : 'sets'} styles={styles} />
            <Stat value={stats.kg} label="kg" styles={styles} />
          </View>
          {setLines(item.sets).map((line) => (
            <Text key={line.exercise} style={styles.setLine}>
              <Text style={styles.setLineExercise}>{line.exercise}</Text> {line.detail}
            </Text>
          ))}
        </>
      ) : (
        <>
          <View style={styles.voiceBox}>
            <Text style={styles.voiceText}>{item.raw_text}</Text>
          </View>
          <Text style={styles.voiceLabel}>🎙 Voice note</Text>
        </>
      )}
    </View>
  );
}

function Stat({ value, label, styles }: { value: string; label: string; styles: Styles }) {
  return (
    <View>
      <Text style={styles.statNumber}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function FriendsScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const [feed, setFeed] = useState<{ items: FeedItem[]; nextCursor: string | null }>({ items: [], nextCursor: null });
  const [result, setResult] = useState<SyncResult>('done');
  const [loading, setLoading] = useState(false);

  // recheck: only when the user taps ↻ Refresh (not after a session change), so a denial asks whoami at most once.
  const refresh = useCallback(async (options: { recheck: boolean } = { recheck: false }) => {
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
        title="Friends"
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
        renderItem={({ item }) => <FeedCard item={item} styles={styles} theme={theme} />}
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
