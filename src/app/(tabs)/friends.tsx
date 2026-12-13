import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import type { FeedItem } from '../../api-client';
import { getIdToken, getSignedInUser } from '../../auth';
import { isOnline } from '../../connectivity';
import { avatarColorIndex, avatarInitial, feedStats, formatFeedTime, setLines } from '../../feed';
import { AccountChangedError, services, type SyncResult } from '../../services';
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
  // The feed on screen and the account it belongs to; cleared when another account signs in.
  const [feed, setFeed] = useState<{ sub: string | null; items: FeedItem[]; nextCursor: string | null }>({
    sub: null,
    items: [],
    nextCursor: null,
  });
  const [offline, setOffline] = useState(false);
  const [problem, setProblem] = useState<SyncResult>('done');
  const [loading, setLoading] = useState(false);

  const showSaved = useCallback(async (sub: string) => {
    const items = await services.loadSavedFeed();
    if (getSignedInUser()?.sub === sub) setFeed({ sub, items, nextCursor: null });
  }, []);

  // A failed request: a late answer for another account is ignored; a non-member sees only the message.
  const onError = useCallback(
    async (error: unknown, sub: string, showSavedCopy: boolean) => {
      if (error instanceof AccountChangedError) return;
      const result = await services.handleError(error);
      if (result === 'notMember') {
        setFeed({ sub, items: [], nextCursor: null });
        setProblem('notMember');
        return;
      }
      if (result === 'offline') setOffline(true);
      else setProblem(result);
      if (showSavedCopy) await showSaved(sub);
    },
    [showSaved],
  );

  const refresh = useCallback(async () => {
    const user = getSignedInUser();
    if (!user) {
      router.replace('/');
      return;
    }
    setFeed((current) => (current.sub === user.sub ? current : { sub: user.sub, items: [], nextCursor: null }));
    setProblem('done');
    setOffline(false);
    if (!isOnline()) {
      setOffline(true);
      await showSaved(user.sub);
      return;
    }
    if (!getIdToken()) {
      setProblem('needsSignIn');
      await showSaved(user.sub);
      return;
    }
    setLoading(true);
    try {
      const { sub, page } = await services.fetchFeed();
      setFeed({ sub, items: page.items, nextCursor: page.nextCursor });
    } catch (error) {
      await onError(error, user.sub, true);
    } finally {
      setLoading(false);
    }
  }, [showSaved, onError]);

  async function loadMore() {
    const user = getSignedInUser();
    if (!user || !feed.nextCursor || loading || feed.sub !== user.sub) return;
    setLoading(true);
    try {
      const { sub, page } = await services.fetchFeed(feed.nextCursor);
      setFeed((current) =>
        current.sub !== sub
          ? current
          : {
              sub,
              items: [...current.items, ...page.items.filter((i) => !current.items.some((c) => c.id === i.id))],
              nextCursor: page.nextCursor,
            },
      );
    } catch (error) {
      await onError(error, user.sub, false);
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
        data={feed.items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            {offline && <Text style={styles.status}>Offline · showing saved feed</Text>}
            <SyncProblem result={problem} onSignedIn={refresh} />
          </>
        }
        ListEmptyComponent={
          // A non-member sees only the message.
          problem === 'notMember' ? undefined : <Text style={styles.note}>{loading ? 'Loading…' : 'No workouts yet.'}</Text>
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
