import { formatNotificationMessage } from '@/domain/notification-format';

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
