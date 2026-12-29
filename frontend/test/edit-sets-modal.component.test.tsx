import { Pressable } from 'react-native';
import { createHookHarness } from './component-harness';

const mockHooks = createHookHarness();

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHooks.hooks.useState(initial as never),
    useEffect: (effect: () => undefined | (() => void), deps?: readonly unknown[]) =>
      mockHooks.hooks.useEffect(effect, deps),
    useRef: (initial: unknown) => mockHooks.hooks.useRef(initial),
    useMemo: (factory: () => unknown, deps: readonly unknown[]) => mockHooks.hooks.useMemo(factory, deps),
    useCallback: (fn: unknown, deps: readonly unknown[]) => mockHooks.hooks.useCallback(fn, deps),
  };
});

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'ja-JP',
    locale: 'ja',
    categoryLabel: (cat: string) => cat,
    t: (key: string) => {
      const map: Record<string, string> = {
        close: '閉じる',
        editSets: 'セットを編集',
        setHeader: 'セット',
        repsHeader: '回数',
        noSetsInWorkout: 'セットなし',
        addSet: '+ セット',
        removeSet: 'セットを削除',
        addExercisePicker: '+ 種目を追加',
        changeExercise: '種目を変更',
        searchAllExercises: '種目を検索',
        noExercisesMatch: '一致する種目がありません',
        cancel: 'キャンセル',
        save: '保存',
        saving: '保存中...',
      };
      return map[key] ?? key;
    },
  }),
}));

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));

jest.mock('@/ui/theme', () => ({
  useTheme: () => ({ placeholder: '#666' }),
}));

import { EditSetsModal } from '@/features/history/EditSetsModal';
import { collectText, findElements } from './component-harness';

const CATALOG = [
  { id: 'ex1', name: 'Bench press', name_ja: 'ベンチプレス', category: 'chest' as const },
  { id: 'ex2', name: 'Incline press', name_ja: 'インクラインプレス', category: 'chest' as const },
];

const CARD = {
  id: 'w1',
  date: '2026-12-23',
  started_at: '2026-12-23T16:06:00Z',
  ended_at: '2026-12-23T17:02:00Z',
  voice_notes: [],
  sets: [
    {
      exercise_id: 'ex1',
      exercise: 'Bench press',
      exercise_ja: 'ベンチプレス',
      category: 'chest' as const,
      position: 1,
      reps: 10,
      weight_kg: 80,
    },
  ],
} as never;

describe('EditSetsModal', () => {
  beforeEach(() => {
    mockHooks.reset();
  });

  test('renders repeat icon on duplicate button instead of plus', () => {
    const render = () =>
      mockHooks.render(() =>
        EditSetsModal({
          card: CARD,
          catalog: CATALOG,
          language: 'ja-JP',
          busy: false,
          error: null,
          onCancel: jest.fn(),
          onSave: jest.fn(),
        }),
      );

    render();
    mockHooks.flushEffects();
    const afterEffect = render();

    const dupBtn = findElements(
      afterEffect,
      (el) => el.type === Pressable && el.props.accessibilityLabel === '+ セット',
    )[0];
    expect(dupBtn).toBeDefined();
    expect(collectText(dupBtn)).toBe('↻');
  });

  test('tapping row exercise name swaps exercise and persists on save', () => {
    const onSave = jest.fn();
    const render = () =>
      mockHooks.render(() =>
        EditSetsModal({
          card: CARD,
          catalog: CATALOG,
          language: 'ja-JP',
          busy: false,
          error: null,
          onCancel: jest.fn(),
          onSave,
        }),
      );

    render();
    mockHooks.flushEffects();
    let tree = render();

    const changeBtn = findElements(
      tree,
      (el) =>
        el.type === Pressable &&
        typeof el.props.accessibilityLabel === 'string' &&
        el.props.accessibilityLabel.includes('種目を変更'),
    )[0];
    expect(changeBtn).toBeDefined();
    (changeBtn.props.onPress as () => void)();

    tree = render();
    const inclineOption = findElements(
      tree,
      (el) => el.type === Pressable && collectText(el).includes('インクラインプレス'),
    )[0];
    expect(inclineOption).toBeDefined();
    (inclineOption.props.onPress as () => void)();

    tree = render();
    expect(collectText(tree)).toContain('1. インクラインプレス');

    const saveBtn = findElements(tree, (el) => el.type === Pressable && collectText(el) === '保存')[0];
    (saveBtn.props.onPress as () => void)();

    expect(onSave).toHaveBeenCalledWith([{ exercise_id: 'ex2', position: 1, reps: 10, weight_kg: 80 }]);
  });
});
