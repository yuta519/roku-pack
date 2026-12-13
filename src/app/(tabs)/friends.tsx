import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import type { FeedItem } from '../../api-client';
import { getIdToken, getSignedInUser } from '../../auth';
import { isOnline } from '../../connectivity';
import { avatarColorIndex, avatarInitial, feedStats, formatFeedTime, setLines } from '../../feed';
import { services, type SyncResult } from '../../services';
import { useStyles, type Styles } from '../../styles';
import { useTheme, type Theme } from '../../theme';
import { ScreenHeader } from '../../ui/ScreenHeader';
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
  const [items, setItems] = useState<FeedItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [problem, setProblem] = useState<SyncResult>('done');
  const [loading, setLoading] = useState(false);

  const showSaved = useCallback(async () => {
    setItems(await services.loadSavedFeed());
    setNextCursor(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    setProblem('done');
    setOffline(false);
    if (!isOnline()) {
      setOffline(true);
      await showSaved();
      return;
    }
    if (!getIdToken()) {
      setProblem('needsSignIn');
      await showSaved();
      return;
    }
    setLoading(true);
    try {
      const page = await services.fetchFeed();
      setItems(page.items);
      setNextCursor(page.nextCursor);
    } catch (error) {
      const result = services.describeError(error);
      if (result === 'offline') setOffline(true);
      else setProblem(result);
      await showSaved();
    } finally {
      setLoading(false);
    }
  }, [showSaved]);

  async function loadMore() {
    if (!nextCursor || loading) return;
    setLoading(true);
    try {
      const page = await services.fetchFeed(nextCursor);
      setItems((current) => [...current, ...page.items.filter((i) => !current.some((c) => c.id === i.id))]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      const result = services.describeError(error);
      if (result === 'offline') setOffline(true);
      else setProblem(result);
    } finally {
      setLoading(false);
    }
  }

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
            onPress={refresh}
          >
            <Text style={styles.headerButtonText}>↻ Refresh</Text>
          </Pressable>
        }
      />
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            {offline && <Text style={styles.status}>Offline · showing saved feed</Text>}
            <SyncProblem result={problem} onSignedIn={refresh} />
          </>
        }
        ListEmptyComponent={<Text style={styles.note}>{loading ? 'Loading…' : 'No workouts yet.'}</Text>}
        renderItem={({ item }) => <FeedCard item={item} styles={styles} theme={theme} />}
        ListFooterComponent={
          nextCursor ? (
            <Pressable style={styles.softButton} disabled={loading} onPress={loadMore}>
              <Text style={styles.softButtonText}>{loading ? 'Loading…' : 'Load more'}</Text>
            </Pressable>
          ) : undefined
        }
      />
    </View>
  );
}
