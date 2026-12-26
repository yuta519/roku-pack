import { useCallback, useEffect, useState } from 'react';

import type { Category } from '@/domain/categories';
import { loadLogPreferences, subscribeLanguage } from '@/infra/log-preferences';
import type { SpeechLanguage } from '@/infra/speech';

export type AppLocale = 'en' | 'ja';

export function localeFromLanguage(lang: SpeechLanguage): AppLocale {
  return lang === 'ja-JP' ? 'ja' : 'en';
}

export const EN = {
  // Tabs & Navigation
  tabLog: 'Log',
  tabHistory: 'History',
  tabActivity: 'Activity',
  appTitle: 'Roku Pack',

  // Sign in & Sync
  signInSwitchHint: 'Pick the account to use.',
  signInSignedOutHint: 'Signed out.',
  signInFailed: 'Sign-in failed. Please try again.',
  appNotConfigured: 'The app is not set up yet.',
  syncFailed: 'Could not sync, will retry.',
  syncNeedsSignIn: 'Sign in again to send and see your workouts.',
  notMemberMessage: 'This account is not on the friends list yet.',
  wrongAccountButton: 'Signed in with the wrong account? Use another Google account',

  // Account Menu & Modals
  accountLabel: 'Account',
  closeAccountMenu: 'Close the account menu',
  notifications: 'Notifications',
  settings: 'Settings',
  connectAi: 'Connect AI',
  switchAccount: 'Switch account',
  signOut: 'Sign out',
  close: 'Close',
  cancel: 'Cancel',
  save: 'Save',
  saving: 'Saving…',
  loading: 'Loading…',
  edit: 'Edit',
  delete: 'Delete',
  deleting: 'Deleting…',
  you: 'You',

  // Settings
  settingsLoadError: 'Could not load settings.',
  languageLabel: 'Language',
  languageEn: 'EN',
  languageJa: '日本語',
  themeLabel: 'Theme',
  themeSystem: 'Auto',
  themeLight: 'Light',
  themeDark: 'Dark',
  weightUnit: 'Weight unit',
  weightUnitSaveError: 'Could not save weight unit.',
  autoFinishIdle: 'Auto-finish idle workout',
  idleSaveError: 'Could not save idle timeout.',
  idleOff: 'Off',
  notificationSettings: 'Notification settings',
  notifSaveError: 'Could not save notification settings.',
  friendActivity: 'Friend activity',
  kudos: 'Kudos',
  comments: 'Comments',

  // Notifications Modal
  notificationsLoadError: 'Could not load notifications.',
  markAllRead: 'Mark all read',
  noNotifications: 'No notifications yet.',

  // Connect AI Modal
  connectAiTitle: 'Connect AI (MCP)',
  mcpServerUrl: 'MCP Server URL',
  copyUrl: 'Copy URL',
  createTokenTitle: 'Create access token',
  tokenLabelPlaceholder: 'e.g. Claude, Cursor, Muse',
  scopeReadOnly: 'Read-only',
  scopeReadWrite: 'Read & Write',
  createTokenButton: 'Create token',
  creatingToken: 'Creating…',
  tokenCreatedBanner: 'Copy this token now — it will not be shown again.',
  copyToken: 'Copy token',
  copyJsonConfig: 'Copy JSON config',
  activeTokensTitle: 'Active tokens',
  noActiveTokens: 'No active tokens yet.',
  revokeToken: 'Revoke',
  revokingToken: 'Revoking…',
  tokenLabelRequired: 'Enter a token label.',
  tokenLabelTooLong: 'Label must be 40 characters or fewer.',
  connectAiLoadError: 'Could not load AI tokens.',
  connectAiCreateError: 'Could not create AI token.',
  connectAiRevokeError: 'Could not revoke AI token.',
  tokenExpires: 'Expires {date}',
  tokenLastUsed: 'Last used {date}',
  tokenNeverUsed: 'Never used',

  // Categories
  catChest: 'Chest',
  catBack: 'Back',
  catLegs: 'Legs',
  catShoulders: 'Shoulders',
  catArms: 'Arms',
  catCore: 'Core',
  catCardio: 'Cardio',
  catOther: 'Other',

  // Log Screen
  startWorkout: 'Start workout',
  startWorkoutHint: 'Works offline. Finish posts it.',
  workoutInProgress: 'Workout in progress · {duration}',
  modeVoice: '🎙️ Voice',
  modeForm: 'Form',
  stillWorkingOut: 'Still working out?',
  idlePromptBody: "No activity for {minutes} min. Auto-finishes in {remaining} min if you don't reply.",
  finishWorkout: 'Finish workout',
  keepGoing: 'Keep going',
  staleTitle: 'Finish or discard?',
  staleBody:
    'This workout started {duration} ago. You can still add anything you forgot below, then Finish. Finish ends it at the last thing you added, within 12 hours of the start.',
  emptyAutoDiscarded: 'Empty workout discarded after inactivity.',
  addedToWorkout: 'Added to this workout',
  savePhoneError: 'Could not save on this phone. Please try again.',
  couldNotSaveTitle: "Couldn't save",
  couldNotSaveDesc: 'These were refused and will not be sent. Copy the text to keep it.',
  copy: 'Copy',
  copied: 'Copied',
  unsavedPrompt: 'Add the unsaved items to this workout first?',
  addAndFinish: 'Add and finish',
  finishWithoutThem: 'Finish without them',

  // Voice & Text Note Input
  holdToTalk: 'Hold to talk',
  listeningRelease: 'Listening… release to stop',
  micHint: 'Hold, speak one set, let go',
  typeALine: '+ Type a line',
  addToWorkoutCount: 'Add to workout ({count} {unit})',
  lineSingular: 'line',
  linePlural: 'lines',
  repeatLine: 'Repeat line',
  removeLine: 'Remove line',
  textNotePlaceholder: 'e.g. bench 60 kilo 10 reps then 8',
  addToWorkout: 'Add to workout',

  // Workout Form & Exercise Picker
  exerciseN: 'Exercise {n}',
  change: 'Change',
  changeExercise: 'Change exercise',
  removeExercise: 'Remove exercise',
  recent: 'RECENT',
  selectCategoryExercise: 'Select a {category} exercise',
  searchOrAddCategoryExercise: 'Search or add a {category} exercise',
  noCategoryExercisesYet: 'No {category} exercises yet. Type a name to add one.',
  addExerciseButton: '+ Add exercise “{name}”',
  notListedAddLink: 'Not listed? Add “{name}”',
  addForEveryoneConfirm: 'Add “{name}” to {category} for everyone?',
  japaneseNamePlaceholder: 'Japanese name (optional) 例：ベンチプレス',
  didYouMean: 'Did you mean {name}?',
  add: 'Add',
  searchAllExercises: 'Search all exercises...',
  noMatchingExercises: 'No matching exercises. Pick a category to add one.',
  pickCategoryOrSearch: 'Pick a category or search across all exercises.',
  lastTimeLabel: 'Last time, {date}:',
  replaced: 'Replaced',
  undo: 'Undo',
  use: 'Use',
  setHeader: 'SET',
  lastHeader: 'LAST',
  repsHeader: 'REPS',
  repsPlaceholder: 'reps',
  removeSet: 'Remove set',
  addSet: '+ Set',
  addExercise: '+ Exercise',

  // This Workout
  thisWorkout: 'This workout',
  nothingAddedYet: 'Nothing added yet. Each Add to workout shows here.',
  repeatEntry: 'Repeat entry',
  removeFromWorkout: 'Remove from this workout',
  finish: 'Finish',
  discardWorkout: 'Discard workout',
  discardTitle: 'Discard this workout?',
  discardBody: 'Everything in it is deleted from this phone.',
  yesDiscard: 'Yes, discard',

  // Rest Timer
  restTimer: 'Rest timer',
  restDone: 'Rest done!',
  restStart: 'Start',
  restPause: 'Pause',
  restResume: 'Resume',
  restRestart: 'Restart',
  restReset: 'Reset',

  // History & Calendar & Progress & Edit Sets
  historyLoadError: 'Could not load your workouts.',
  segmentWorkouts: 'Workouts',
  segmentProgress: 'Progress',
  showAllWorkouts: '{date} — show all workouts',
  noWorkoutOnDay: 'No workout on this day.',
  noWorkoutsYet: 'No workouts yet.',
  deleteWorkoutTitle: 'Delete this workout?',
  deleteWorkoutBody: 'This removes the workout and its sets permanently.',
  offlineDeleteError: 'You are offline. Connect to delete this workout.',
  deleteWorkoutFailed: 'Could not delete this workout right now.',
  offlineSaveError: 'You are offline. Connect to save changes.',
  saveChangesFailed: 'Could not save changes right now.',
  convertNoMatch: 'No sets could be matched from those voice notes. Check Apps Script Executions logs for details.',
  convertFailed: 'Could not convert voice notes right now.',
  sun: 'Sun',
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  noExerciseSetsYet: 'No exercise sets logged yet.',
  weightsInUnit: 'Weights in {unit}',
  bestPr: 'Best PR',
  est1rm: 'Est. 1RM',
  bestVolume: 'Best Volume',
  sessionSingular: 'Session',
  sessionPlural: 'Sessions',
  progression: 'Progression',
  prBadge: 'PR',
  editSets: 'Edit sets',
  setLabel: 'Set {n}',
  setCountLabel: '{count} {unit}',
  setSingular: 'set',
  setPlural: 'sets',

  // Activity & Workout Card & Detail Modal
  refresh: '↻ Refresh',
  refreshing: 'Refreshing…',
  offlineSavedFeed: 'Offline · showing saved feed',
  loadMore: 'Load more',
  waitingToSync: 'waiting to sync',
  workoutOptions: 'Workout options',
  exerciseSingular: 'exercise',
  exercisePlural: 'exercises',
  viewAllExercises: 'View all {count} exercises',
  moreSetsHint: '+{count} more {unit}',
  voiceNotesHint: '🎙 {count} {unit}',
  voiceNoteSingular: 'voice note',
  voiceNotePlural: 'voice notes',
  hideVoiceNotes: 'Hide voice notes ▲',
  voiceNotesToggle: 'Voice notes ({count}) ▼',
  convertToSets: 'Convert to sets',
  converting: 'Converting…',
  addCommentPlaceholder: 'Add a comment…',
  post: 'Post',

  // Pet
  choosePartnerTitle: 'Choose your training partner',
  choosePartnerDesc: 'Pick a Shiba, Bear, or Cat to earn XP and level up with every workout.',
  choosePartnerButton: 'Choose partner',
  editPartnerTitle: 'Edit partner',
  petSpecies: 'Species',
  petName: 'Name',
  savePartner: 'Save partner',
  couldNotSavePartner: 'Could not save partner.',
  petStreakXp: '🔥 {streak}w streak · {xp}/{xpToNext} XP',
  petShiba: 'Shiba',
  petBear: 'Bear',
  petCat: 'Cat',
  petStageBaby: '🌱 Baby',
  petStageRookie: '⭐ Rookie',
  petStageLifter: '💪 Lifter',
  petStageBeast: '🔥 Beast',
  petStageLegend: '👑 Legend',
  petMoodHyped: "On fire! Let's crush today's session!",
  petMoodHappy: 'Feeling strong and ready to lift!',
  petMoodReady: 'Ready when you are — let’s train!',
  petMoodSleepy: 'A quick workout will wake me right up!',
} as const;

export type I18nKey = keyof typeof EN;

export const JA: Record<I18nKey, string> = {
  // Tabs & Navigation
  tabLog: '記録',
  tabHistory: '履歴',
  tabActivity: 'アクティビティ',
  appTitle: 'Roku Pack',

  // Sign in & Sync
  signInSwitchHint: '使用するアカウントを選択してください。',
  signInSignedOutHint: 'ログアウトしました。',
  signInFailed: 'ログインに失敗しました。もう一度お試しください。',
  appNotConfigured: 'アプリの設定がまだ完了していません。',
  syncFailed: '同期できませんでした。後で再試行します。',
  syncNeedsSignIn: 'ワークアウトを送信・表示するには再ログインしてください。',
  notMemberMessage: 'このアカウントはまだメンバーリストに登録されていません。',
  wrongAccountButton: '別のGoogleアカウントでログインする',

  // Account Menu & Modals
  accountLabel: 'アカウント',
  closeAccountMenu: 'アカウントメニューを閉じる',
  notifications: '通知',
  settings: '設定',
  connectAi: 'AI連携',
  switchAccount: 'アカウントを切り替え',
  signOut: 'ログアウト',
  close: '閉じる',
  cancel: 'キャンセル',
  save: '保存',
  saving: '保存中…',
  loading: '読み込み中…',
  edit: '編集',
  delete: '削除',
  deleting: '削除中…',
  you: 'あなた',

  // Settings
  settingsLoadError: '設定を読み込めませんでした。',
  languageLabel: '言語',
  languageEn: 'EN',
  languageJa: '日本語',
  themeLabel: 'テーマ',
  themeSystem: '自動',
  themeLight: 'ライト',
  themeDark: 'ダーク',
  weightUnit: '重量の単位',
  weightUnitSaveError: '重量の単位を保存できませんでした。',
  autoFinishIdle: '放置時の自動完了',
  idleSaveError: '自動完了時間を保存できませんでした。',
  idleOff: 'オフ',
  notificationSettings: '通知設定',
  notifSaveError: '通知設定を保存できませんでした。',
  friendActivity: '仲間のアクティビティ',
  kudos: 'リアクション',
  comments: 'コメント',

  // Notifications Modal
  notificationsLoadError: '通知を読み込めませんでした。',
  markAllRead: 'すべて既読にする',
  noNotifications: '通知はまだありません。',

  // Connect AI Modal
  connectAiTitle: 'AI連携 (MCP)',
  mcpServerUrl: 'MCPサーバーURL',
  copyUrl: 'URLをコピー',
  createTokenTitle: 'アクセストークンを作成',
  tokenLabelPlaceholder: '例: Claude, Cursor, Muse',
  scopeReadOnly: '読み取り専用',
  scopeReadWrite: '読み書き',
  createTokenButton: 'トークンを作成',
  creatingToken: '作成中…',
  tokenCreatedBanner: 'このトークンは一度しか表示されません。今すぐコピーしてください。',
  copyToken: 'トークンをコピー',
  copyJsonConfig: 'JSON設定をコピー',
  activeTokensTitle: '有効なトークン',
  noActiveTokens: '有効なトークンはまだありません。',
  revokeToken: '失効',
  revokingToken: '失効中…',
  tokenLabelRequired: 'ラベルを入力してください。',
  tokenLabelTooLong: 'ラベルは40文字以内で入力してください。',
  connectAiLoadError: 'AIトークンを読み込めませんでした。',
  connectAiCreateError: 'AIトークンを作成できませんでした。',
  connectAiRevokeError: 'AIトークンを失効できませんでした。',
  tokenExpires: '有効期限: {date}',
  tokenLastUsed: '最終利用: {date}',
  tokenNeverUsed: '未使用',

  // Categories
  catChest: '胸',
  catBack: '背中',
  catLegs: '脚',
  catShoulders: '肩',
  catArms: '腕',
  catCore: '体幹',
  catCardio: '有酸素',
  catOther: 'その他',

  // Log Screen
  startWorkout: 'ワークアウト開始',
  startWorkoutHint: 'オフラインでも記録できます。完了で投稿されます。',
  workoutInProgress: 'ワークアウト中 · {duration}',
  modeVoice: '🎙️ 音声',
  modeForm: '入力',
  stillWorkingOut: 'まだトレーニング中ですか？',
  idlePromptBody: '{minutes}分間操作がありません。応答がない場合、あと{remaining}分で自動完了します。',
  finishWorkout: 'ワークアウトを完了',
  keepGoing: '続ける',
  staleTitle: '完了または破棄しますか？',
  staleBody:
    'このワークアウトは{duration}前に開始されました。下の入力欄から追加して完了するか、破棄できます（開始から12時間以内の最後の記録時刻で終了します）。',
  emptyAutoDiscarded: '操作がなかったため空のワークアウトを破棄しました。',
  addedToWorkout: 'ワークアウトに追加しました',
  savePhoneError: '端末に保存できませんでした。もう一度お試しください。',
  couldNotSaveTitle: '保存できませんでした',
  couldNotSaveDesc: '以下の項目は拒否されたため送信されません。コピーして控えてください。',
  copy: 'コピー',
  copied: 'コピー済み',
  unsavedPrompt: '未保存の項目を先にワークアウトに追加しますか？',
  addAndFinish: '追加して完了',
  finishWithoutThem: '追加せずに完了',

  // Voice & Text Note Input
  holdToTalk: '長押しで話す',
  listeningRelease: '聞き取り中… 離すと停止',
  micHint: '長押しして1セット話し、離してください',
  typeALine: '+ テキストで入力',
  addToWorkoutCount: 'ワークアウトに追加 ({count}{unit})',
  lineSingular: '行',
  linePlural: '行',
  repeatLine: '同じ内容を複製',
  removeLine: '行を削除',
  textNotePlaceholder: '例：ベンチプレス 60キロ 10回 8回',
  addToWorkout: 'ワークアウトに追加',

  // Workout Form & Exercise Picker
  exerciseN: '種目 {n}',
  change: '変更',
  changeExercise: '種目を変更',
  removeExercise: '種目を削除',
  recent: '最近',
  selectCategoryExercise: '{category}の種目を選択',
  searchOrAddCategoryExercise: '{category}の種目を検索または追加',
  noCategoryExercisesYet: '{category}の種目がまだありません。名前を入力して追加できます。',
  addExerciseButton: '+ 「{name}」を追加',
  notListedAddLink: '見つかりませんか？「{name}」を追加',
  addForEveryoneConfirm: '「{name}」を{category}に全員用として追加しますか？',
  japaneseNamePlaceholder: '日本語名（任意） 例：ベンチプレス',
  didYouMean: 'もしかして：{name}？',
  add: '追加',
  searchAllExercises: 'すべての種目を検索…',
  noMatchingExercises: '一致する種目がありません。カテゴリーを選んで追加してください。',
  pickCategoryOrSearch: 'カテゴリーを選ぶか、全種目から検索してください。',
  lastTimeLabel: '前回 ({date}):',
  replaced: '置換済み',
  undo: '元に戻す',
  use: '使う',
  setHeader: 'セット',
  lastHeader: '前回',
  repsHeader: '回数',
  repsPlaceholder: '回数',
  removeSet: 'セットを削除',
  addSet: '+ セット',
  addExercise: '+ 種目',

  // This Workout
  thisWorkout: '今回のワークアウト',
  nothingAddedYet: 'まだ追加されていません。「ワークアウトに追加」するとここに表示されます。',
  repeatEntry: '同じ内容を複製',
  removeFromWorkout: 'ワークアウトから削除',
  finish: '完了',
  discardWorkout: 'ワークアウトを破棄',
  discardTitle: 'このワークアウトを破棄しますか？',
  discardBody: 'このワークアウトの記録は端末から削除されます。',
  yesDiscard: '破棄する',

  // Rest Timer
  restTimer: '休憩タイマー',
  restDone: '休憩終了！',
  restStart: '開始',
  restPause: '一時停止',
  restResume: '再開',
  restRestart: 'もう一度',
  restReset: 'リセット',

  // History & Calendar & Progress & Edit Sets
  historyLoadError: 'ワークアウト履歴を読み込めませんでした。',
  segmentWorkouts: 'ワークアウト',
  segmentProgress: '進捗',
  showAllWorkouts: '{date} — すべて表示',
  noWorkoutOnDay: 'この日のワークアウトはありません。',
  noWorkoutsYet: 'ワークアウトはまだありません。',
  deleteWorkoutTitle: 'このワークアウトを削除しますか？',
  deleteWorkoutBody: 'このワークアウトとセット記録が完全に削除されます。',
  offlineDeleteError: 'オフラインです。削除するには接続してください。',
  deleteWorkoutFailed: '現在このワークアウトを削除できません。',
  offlineSaveError: 'オフラインです。変更を保存するには接続してください。',
  saveChangesFailed: '現在変更を保存できません。',
  convertNoMatch: '音声メモからセットを抽出できませんでした。',
  convertFailed: '現在音声メモを変換できません。',
  sun: '日',
  mon: '月',
  tue: '火',
  wed: '水',
  thu: '木',
  fri: '金',
  sat: '土',
  previousMonth: '前の月',
  nextMonth: '次の月',
  noExerciseSetsYet: 'まだセットが記録されていません。',
  weightsInUnit: '単位: {unit}',
  bestPr: '最高PR',
  est1rm: '推定1RM',
  bestVolume: '最高ボリューム',
  sessionSingular: 'セッション',
  sessionPlural: 'セッション',
  progression: '推移',
  prBadge: 'PR',
  editSets: 'セットを編集',
  setLabel: 'セット {n}',
  setCountLabel: '{count}{unit}',
  setSingular: 'セット',
  setPlural: 'セット',

  // Activity & Workout Card & Detail Modal
  refresh: '↻ 更新',
  refreshing: '更新中…',
  offlineSavedFeed: 'オフライン · 保存済みの履歴を表示中',
  loadMore: 'もっと見る',
  waitingToSync: '同期待ち',
  workoutOptions: 'ワークアウトオプション',
  exerciseSingular: '種目',
  exercisePlural: '種目',
  viewAllExercises: '全{count}種目を表示',
  moreSetsHint: '他{count}{unit}',
  voiceNotesHint: '🎙 {count}{unit}',
  voiceNoteSingular: '件の音声メモ',
  voiceNotePlural: '件の音声メモ',
  hideVoiceNotes: '音声メモを隠す ▲',
  voiceNotesToggle: '音声メモ ({count}) ▼',
  convertToSets: 'セットに変換',
  converting: '変換中…',
  addCommentPlaceholder: 'コメントを追加…',
  post: '投稿',

  // Pet
  choosePartnerTitle: 'トレーニングパートナーを選ぼう',
  choosePartnerDesc: '柴犬・クマ・ネコからパートナーを選んで、ワークアウトごとにXPを貯めよう。',
  choosePartnerButton: 'パートナーを選ぶ',
  editPartnerTitle: 'パートナーを編集',
  petSpecies: '種類',
  petName: '名前',
  savePartner: 'パートナーを保存',
  couldNotSavePartner: 'パートナーを保存できませんでした。',
  petStreakXp: '🔥 {streak}週連続 · {xp}/{xpToNext} XP',
  petShiba: '柴犬',
  petBear: 'クマ',
  petCat: 'ネコ',
  petStageBaby: '🌱 ベイビー',
  petStageRookie: '⭐ ルーキー',
  petStageLifter: '💪 リフター',
  petStageBeast: '🔥 ビースト',
  petStageLegend: '👑 レジェンド',
  petMoodHyped: '絶好調！今日も限界を超えよう！',
  petMoodHappy: 'いい調子！しっかり持ち上げよう！',
  petMoodReady: '準備万端！トレーニングを始めよう！',
  petMoodSleepy: '軽く体を動かして目を覚まそう！',
};

export function t(locale: AppLocale, key: I18nKey, params?: Record<string, string | number>): string {
  const template = locale === 'ja' ? JA[key] : EN[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  );
}

const CATEGORY_KEYS: Record<Category, I18nKey> = {
  chest: 'catChest',
  back: 'catBack',
  legs: 'catLegs',
  shoulders: 'catShoulders',
  arms: 'catArms',
  core: 'catCore',
  cardio: 'catCardio',
  other: 'catOther',
};

export function categoryLabel(category: string, locale: AppLocale): string {
  const key = CATEGORY_KEYS[category as Category] ?? 'catOther';
  return t(locale, key);
}

export function useI18n() {
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');

  useEffect(() => {
    let active = true;
    loadLogPreferences().then((p) => {
      if (active) setLanguage(p.language);
    });
    const unsubscribe = subscribeLanguage((lang) => {
      setLanguage(lang);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const locale = localeFromLanguage(language);
  const translate = useCallback(
    (key: I18nKey, params?: Record<string, string | number>) => t(locale, key, params),
    [locale],
  );
  const getCategoryLabel = useCallback((category: string) => categoryLabel(category, locale), [locale]);

  return { language, locale, t: translate, categoryLabel: getCategoryLabel };
}
