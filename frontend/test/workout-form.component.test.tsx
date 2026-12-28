import { createHookHarness } from './component-harness';

const mockHarness = createHookHarness();

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHarness.hooks.useState(initial),
    useRef: (initial: unknown) => mockHarness.hooks.useRef(initial),
    useEffect: (effect: () => undefined | (() => void), deps?: readonly unknown[]) =>
      mockHarness.hooks.useEffect(effect, deps),
    useMemo: <T,>(factory: () => T, deps: readonly unknown[]) => mockHarness.hooks.useMemo(factory, deps),
    useCallback: <T,>(fn: T, deps: readonly unknown[]) => mockHarness.hooks.useCallback(fn, deps),
  };
});

jest.mock('@/features/log/draft-storage', () => ({
  parseFormDraft: jest.fn(() => null),
  serializeFormDraft: jest.fn(() => ''),
  useDraftAutosave: jest.fn(),
}));

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'en-US',
    locale: 'en',
    t: (key: string, params?: Record<string, string | number>) => {
      const map: Record<string, string> = {
        exerciseN: 'Exercise {n}',
        guideButton: 'Guide',
        changeExercise: 'Change exercise',
        change: 'Change',
        removeExercise: 'Remove exercise',
        lastTimeLabel: 'Last time, {date}:',
        undo: 'Undo',
        replaced: 'Replaced',
        use: 'Use',
        setHeader: 'SET',
        lastHeader: 'LAST',
        repsHeader: 'REPS',
        repsPlaceholder: 'reps',
        removeSet: 'Remove set',
        addSet: '+ Set',
        addExercise: '+ Exercise',
        addToWorkout: 'Add to workout',
      };
      const template = map[key] ?? key;
      if (!params) return template;
      return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
    },
    categoryLabel: (category: string) => category.charAt(0).toUpperCase() + category.slice(1),
  }),
}));

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));

jest.mock('@/ui/theme', () => ({
  useTheme: () => ({ placeholder: '#999' }),
}));

jest.mock('@/ui/exercise-icons', () => ({
  exerciseIcon: () => 0,
}));

import { Pressable, TextInput } from 'react-native';
import { ExercisePicker } from '@/features/log/ExercisePicker';
import { WorkoutForm } from '@/features/log/WorkoutForm';
import type { Exercise } from '@/infra/api-client';
import { collectText, findElements } from './component-harness';

const BENCH: Exercise = { id: 'bench', name: 'Bench Press', category: 'chest' };

describe('WorkoutForm component (#42)', () => {
  beforeEach(() => {
    mockHarness.reset();
  });

  function renderForm() {
    return mockHarness.render(() =>
      WorkoutForm({
        catalog: [BENCH],
        language: 'en-US',
        aliases: {},
        lastTime: new Map(),
        onSave: jest.fn(async () => true),
        onAddExercise: jest.fn(),
        onEdit: jest.fn(),
      }),
    );
  }

  function findAddToWorkoutButton(tree: unknown) {
    return findElements(tree, (el) => el.type === Pressable && collectText(el) === 'Add to workout')[0];
  }

  test('hides "Add to workout" button when no valid exercise/set is entered', () => {
    const tree = renderForm();
    expect(findAddToWorkoutButton(tree)).toBeUndefined();
    expect(findElements(tree, (el) => el.type === ExercisePicker)).toHaveLength(1);
  });

  test('shows "Add to workout" once a valid exercise and reps are entered', () => {
    let tree = renderForm();
    const picker = findElements(tree, (el) => el.type === ExercisePicker)[0];
    (picker.props.onPick as (ex: Exercise) => void)(BENCH);
    tree = renderForm();

    // Exercise picked, but reps still blank -> button remains hidden.
    expect(findAddToWorkoutButton(tree)).toBeUndefined();

    const repsInput = findElements(tree, (el) => el.type === TextInput && el.props.placeholder === 'reps')[0];
    expect(repsInput).toBeDefined();
    (repsInput.props.onChangeText as (val: string) => void)('10');
    tree = renderForm();

    expect(findAddToWorkoutButton(tree)).toBeDefined();
  });

  test('supports deleting the last remaining set cleanly (resets to empty exercise picker)', () => {
    let tree = renderForm();
    const picker = findElements(tree, (el) => el.type === ExercisePicker)[0];
    (picker.props.onPick as (ex: Exercise) => void)(BENCH);
    tree = renderForm();

    const repsInput = findElements(tree, (el) => el.type === TextInput && el.props.placeholder === 'reps')[0];
    (repsInput.props.onChangeText as (val: string) => void)('8');
    tree = renderForm();
    expect(findAddToWorkoutButton(tree)).toBeDefined();

    const removeSetBtn = findElements(
      tree,
      (el) => el.type === Pressable && el.props.accessibilityLabel === 'Remove set',
    )[0];
    expect(removeSetBtn).toBeDefined();
    (removeSetBtn.props.onPress as () => void)();
    tree = renderForm();

    expect(findElements(tree, (el) => el.type === ExercisePicker)).toHaveLength(1);
    expect(findAddToWorkoutButton(tree)).toBeUndefined();
    expect(collectText(tree)).not.toContain('Bench Press');
  });
});
