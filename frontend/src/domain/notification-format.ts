export function formatNotificationMessage(
  n: { type: string; actor_name?: string; message: string },
  language: 'en-US' | 'ja-JP',
): string {
  const isJa = language === 'ja-JP';
  const actor = n.actor_name?.trim() || (isJa ? 'メンバー' : 'Someone');

  const formatWorkoutLogged = () => (isJa ? `${actor}さんがワークアウトを記録しました` : `${actor} logged a workout`);

  const formatFollow = () => (isJa ? `${actor}さんがあなたをフォローしました` : `${actor} started following you`);

  const formatGroupSessionInvited = () => {
    if (!isJa) return n.message;
    const match = n.message.match(/scheduled "([^"]+)" for ([^(]+) \(([^)]+)\)/);
    if (match?.[1] && match[2] && match[3]) {
      return `${actor}さんが「${match[2].trim()}」の合トレ「${match[1]}」（${match[3].trim()}）を予定しました。出欠を回答してください。`;
    }
    return `${actor}さんが合トレを予定しました。出欠を回答してください。`;
  };

  const formatReaction = () => {
    const match = n.message.match(/reacted\s+(\S+)\s+to/);
    if (match?.[1]) {
      const emoji = match[1];
      return isJa
        ? `${actor}さんがあなたのワークアウトに${emoji}リアクションしました`
        : `${actor} reacted ${emoji} to your workout`;
    }
    return isJa ? `${actor}さんがあなたのワークアウトにリアクションしました` : `${actor} reacted to your workout`;
  };

  const formatComment = () => {
    const idx = n.message.indexOf(': ');
    const snippet = idx >= 0 ? n.message.slice(idx + 2).trim() : '';
    if (snippet) {
      return isJa
        ? `${actor}さんがあなたのワークアウトにコメントしました: ${snippet}`
        : `${actor} commented on your workout: ${snippet}`;
    }
    return isJa ? `${actor}さんがあなたのワークアウトにコメントしました` : `${actor} commented on your workout`;
  };

  switch (n.type) {
    case 'workout_logged':
      return formatWorkoutLogged();
    case 'reaction':
    case 'kudos':
      return formatReaction();
    case 'comment':
    case 'comments':
      return formatComment();
    case 'follow':
      return formatFollow();
    case 'group_session_invited':
      return formatGroupSessionInvited();
    case 'friend_activity':
      if (/started following you/i.test(n.message)) return formatFollow();
      if (/logged a workout/i.test(n.message)) return formatWorkoutLogged();
      return n.message;
    default:
      return n.message;
  }
}

export type NotificationTarget =
  { pathname: '/history'; workoutId?: string } | { pathname: '/activity'; workoutId?: string; actorId?: string } | null;

export function notificationTarget(n: {
  type: string;
  workout_id?: string;
  actor_id?: string;
  message: string;
}): NotificationTarget {
  const workoutId = n.workout_id?.trim() || undefined;
  const actorId = n.actor_id?.trim() || undefined;

  switch (n.type) {
    case 'reaction':
    case 'kudos':
    case 'comment':
    case 'comments':
      return { pathname: '/history', ...(workoutId ? { workoutId } : {}) };
    case 'workout_logged':
      return { pathname: '/activity', ...(workoutId ? { workoutId } : {}), ...(actorId ? { actorId } : {}) };
    case 'follow':
    case 'group_session_invited':
      return { pathname: '/activity', ...(actorId ? { actorId } : {}) };
    case 'friend_activity':
      if (/started following you/i.test(n.message)) {
        return { pathname: '/activity', ...(actorId ? { actorId } : {}) };
      }
      if (/logged a workout/i.test(n.message)) {
        return { pathname: '/activity', ...(workoutId ? { workoutId } : {}), ...(actorId ? { actorId } : {}) };
      }
      return { pathname: '/activity' };
    default:
      return null;
  }
}
