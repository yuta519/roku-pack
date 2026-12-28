export function formatNotificationMessage(
  n: { type: string; actor_name?: string; message: string },
  language: 'en-US' | 'ja-JP',
): string {
  const isJa = language === 'ja-JP';
  const actor = n.actor_name?.trim() || (isJa ? 'メンバー' : 'Someone');

  const formatWorkoutLogged = () => (isJa ? `${actor}さんがワークアウトを記録しました` : `${actor} logged a workout`);

  const formatFollow = () => (isJa ? `${actor}さんがあなたをフォローしました` : `${actor} started following you`);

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
    case 'friend_activity':
      if (/started following you/i.test(n.message)) return formatFollow();
      if (/logged a workout/i.test(n.message)) return formatWorkoutLogged();
      return n.message;
    default:
      return n.message;
  }
}
