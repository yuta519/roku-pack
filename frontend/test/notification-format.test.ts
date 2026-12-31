import { formatNotificationMessage, notificationTarget } from '@/domain/notification-format';

describe('formatNotificationMessage', () => {
  test('formats workout_logged in EN and JA', () => {
    const n = { type: 'workout_logged', actor_name: 'Ryo', message: 'Ryo logged a workout' };
    expect(formatNotificationMessage(n, 'en-US')).toBe('Ryo logged a workout');
    expect(formatNotificationMessage(n, 'ja-JP')).toBe('Ryoさんがワークアウトを記録しました');
  });

  test('formats reaction with and without emoji in EN and JA', () => {
    const withEmoji = { type: 'reaction', actor_name: 'Taiki', message: 'Taiki reacted 🔥 to your workout' };
    expect(formatNotificationMessage(withEmoji, 'en-US')).toBe('Taiki reacted 🔥 to your workout');
    expect(formatNotificationMessage(withEmoji, 'ja-JP')).toBe(
      'Taikiさんがあなたのワークアウトに🔥リアクションしました',
    );

    const noEmoji = { type: 'reaction', actor_name: 'Taiki', message: 'Taiki reacted to your workout' };
    expect(formatNotificationMessage(noEmoji, 'en-US')).toBe('Taiki reacted to your workout');
    expect(formatNotificationMessage(noEmoji, 'ja-JP')).toBe('Taikiさんがあなたのワークアウトにリアクションしました');
  });

  test('formats comment with and without snippet in EN and JA', () => {
    const withSnippet = { type: 'comment', actor_name: 'Taiki', message: 'Taiki commented on your workout: nice!' };
    expect(formatNotificationMessage(withSnippet, 'en-US')).toBe('Taiki commented on your workout: nice!');
    expect(formatNotificationMessage(withSnippet, 'ja-JP')).toBe(
      'Taikiさんがあなたのワークアウトにコメントしました: nice!',
    );

    const noSnippet = { type: 'comment', actor_name: 'Taiki', message: 'Taiki commented on your workout' };
    expect(formatNotificationMessage(noSnippet, 'en-US')).toBe('Taiki commented on your workout');
    expect(formatNotificationMessage(noSnippet, 'ja-JP')).toBe('Taikiさんがあなたのワークアウトにコメントしました');
  });

  test('formats follow in EN and JA', () => {
    const n = { type: 'follow', actor_name: 'Ryo', message: 'Ryo started following you' };
    expect(formatNotificationMessage(n, 'en-US')).toBe('Ryo started following you');
    expect(formatNotificationMessage(n, 'ja-JP')).toBe('Ryoさんがあなたをフォローしました');
  });

  test('also formats live backend types (friend_activity, kudos, comments)', () => {
    expect(
      formatNotificationMessage(
        { type: 'friend_activity', actor_name: 'Ryo', message: 'Ryo logged a workout' },
        'ja-JP',
      ),
    ).toBe('Ryoさんがワークアウトを記録しました');
    expect(
      formatNotificationMessage(
        { type: 'friend_activity', actor_name: 'Ryo', message: 'Ryo started following you' },
        'ja-JP',
      ),
    ).toBe('Ryoさんがあなたをフォローしました');
    expect(
      formatNotificationMessage(
        { type: 'kudos', actor_name: 'Taiki', message: 'Taiki reacted 💪 to your workout' },
        'ja-JP',
      ),
    ).toBe('Taikiさんがあなたのワークアウトに💪リアクションしました');
    expect(
      formatNotificationMessage(
        { type: 'comments', actor_name: 'Taiki', message: 'Taiki commented on your workout' },
        'ja-JP',
      ),
    ).toBe('Taikiさんがあなたのワークアウトにコメントしました');
  });

  test('falls back to Someone/メンバー when actor_name is empty and preserves unknown types', () => {
    expect(formatNotificationMessage({ type: 'workout_logged', actor_name: '  ', message: 'ignored' }, 'en-US')).toBe(
      'Someone logged a workout',
    );
    expect(formatNotificationMessage({ type: 'workout_logged', message: 'ignored' }, 'ja-JP')).toBe(
      'メンバーさんがワークアウトを記録しました',
    );
    expect(
      formatNotificationMessage({ type: 'system_alert', actor_name: 'Ryo', message: 'Custom raw text' }, 'ja-JP'),
    ).toBe('Custom raw text');
  });
});
describe('notificationTarget', () => {
  test('routes reactions, kudos, and comments to /history with optional workoutId', () => {
    expect(notificationTarget({ type: 'kudos', workout_id: 'w1', actor_id: 'u2', message: 'Ryo reacted 🔥' })).toEqual({
      pathname: '/history',
      workoutId: 'w1',
    });
    expect(notificationTarget({ type: 'reaction', message: 'Ryo reacted' })).toEqual({
      pathname: '/history',
    });
    expect(notificationTarget({ type: 'comments', workout_id: 'w2', message: 'Taiki commented: nice' })).toEqual({
      pathname: '/history',
      workoutId: 'w2',
    });
    expect(notificationTarget({ type: 'comment', workout_id: '  ', message: 'Taiki commented' })).toEqual({
      pathname: '/history',
    });
  });

  test('routes friend workout and follow notifications to /activity', () => {
    expect(
      notificationTarget({
        type: 'friend_activity',
        workout_id: 'w9',
        actor_id: 'u3',
        message: 'Ryo logged a workout',
      }),
    ).toEqual({
      pathname: '/activity',
      workoutId: 'w9',
      actorId: 'u3',
    });
    expect(notificationTarget({ type: 'workout_logged', message: 'Taiki logged a workout' })).toEqual({
      pathname: '/activity',
    });
    expect(
      notificationTarget({ type: 'friend_activity', actor_id: 'u4', message: 'Ryo started following you' }),
    ).toEqual({
      pathname: '/activity',
      actorId: 'u4',
    });
    expect(notificationTarget({ type: 'friend_activity', message: 'Something else' })).toEqual({
      pathname: '/activity',
    });
  });

  test('returns null for unknown notification types', () => {
    expect(notificationTarget({ type: 'system_alert', message: 'Custom raw text' })).toBeNull();
  });

  test('formats and routes group_session_invited notifications in EN and JA', () => {
    const sample = {
      type: 'group_session_invited',
      actor_id: 'u-ryo',
      actor_name: 'Ryo',
      message: 'Ryo scheduled "Leg Day" for TEST (2027-01-05 19:00) — tap to RSVP',
    };
    expect(formatNotificationMessage(sample, 'en-US')).toBe(sample.message);
    expect(formatNotificationMessage(sample, 'ja-JP')).toBe(
      'Ryoさんが「TEST」の合トレ「Leg Day」（2027-01-05 19:00）を予定しました。出欠を回答してください。',
    );
    expect(notificationTarget(sample)).toEqual({ pathname: '/activity', actorId: 'u-ryo' });
  });
});
