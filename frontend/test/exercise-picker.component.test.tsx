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

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'en-US',
    locale: 'en',
    t: (key: string, params?: Record<string, string | number>) => {
      const map: Record<string, string> = {
        recent: 'RECENT',
        selectCategoryExercise: 'Select a {category} exercise',
        searchOrAddCategoryExercise: 'Search or add a {category} exercise',
        noCategoryExercisesYet: 'No {category} exercises yet.',
        addExerciseButton: '+ Add exercise "{name}"',
        notListedAddLink: 'Not listed? Add "{name}"',
        addForEveryoneConfirm: 'Add "{name}" to {category}?',
        japaneseNamePlaceholder: 'Japanese name (optional)',
        didYouMean: 'Did you mean {name}?',
        add: 'Add',
        cancel: 'Cancel',
        searchAllExercises: 'Search all exercises...',
        noMatchingExercises: 'No matching exercises.',
        pickCategoryOrSearch: 'Pick a category or search across all exercises.',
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
import type { Exercise } from '@/infra/api-client';
import { collectText, findElements } from './component-harness';

const CATALOG: Exercise[] = [
  { id: 'bench', name: 'Bench Press', category: 'chest' },
  { id: 'incline', name: 'Incline Bench Press', category: 'chest' },
  { id: 'fly', name: 'Cable Fly', category: 'chest' },
  { id: 'squat', name: 'Squat', category: 'legs' },
];

describe('ExercisePicker component (#42)', () => {
  beforeEach(() => {
    mockHarness.reset();
  });

  function renderPicker(onPick = jest.fn()) {
    return mockHarness.render(() =>
      ExercisePicker({
        catalog: CATALOG,
        language: 'en-US',
        category: 'chest',
        disabled: false,
        onCategory: jest.fn(),
        onPick,
        onAdd: jest.fn(),
      }),
    );
  }

  function findTrigger(tree: unknown) {
    return findElements(
      tree,
      (el) =>
        el.type === Pressable &&
        el.props.accessibilityRole === 'button' &&
        typeof el.props.accessibilityState === 'object' &&
        el.props.accessibilityState !== null &&
        'expanded' in el.props.accessibilityState,
    )[0];
  }

  test('dropdown starts closed (search and list hidden)', () => {
    const tree = renderPicker();
    const trigger = findTrigger(tree);

    expect(trigger).toBeDefined();
    expect((trigger.props.accessibilityState as { expanded: boolean }).expanded).toBe(false);
    expect(findElements(tree, (el) => el.type === TextInput)).toHaveLength(0);
    expect(collectText(tree)).not.toContain('Bench Press');
  });

  test('opens on press and shows search input and exercises in category', () => {
    let tree = renderPicker();
    const trigger = findTrigger(tree);
    (trigger.props.onPress as () => void)();

    tree = renderPicker();
    expect((findTrigger(tree).props.accessibilityState as { expanded: boolean }).expanded).toBe(true);
    expect(findElements(tree, (el) => el.type === TextInput)).toHaveLength(1);
    const text = collectText(tree);
    expect(text).toContain('Bench Press');
    expect(text).toContain('Incline Bench Press');
    expect(text).toContain('Cable Fly');
    expect(text).not.toContain('Squat');
  });

  test('filters exercises by search text', () => {
    let tree = renderPicker();
    (findTrigger(tree).props.onPress as () => void)();
    tree = renderPicker();

    const searchInput = findElements(tree, (el) => el.type === TextInput)[0];
    (searchInput.props.onChangeText as (text: string) => void)('incline');
    tree = renderPicker();

    const text = collectText(tree);
    expect(text).toContain('Incline Bench Press');
    expect(text).not.toContain('Cable Fly');
  });

  test('calls onPick with selected exercise and closes dropdown', () => {
    const onPick = jest.fn();
    let tree = renderPicker(onPick);
    (findTrigger(tree).props.onPress as () => void)();
    tree = renderPicker(onPick);

    const benchRow = findElements(
      tree,
      (el) => el.type === Pressable && el.props.accessibilityRole === 'button' && collectText(el) === 'Bench Press',
    )[0];
    expect(benchRow).toBeDefined();
    (benchRow.props.onPress as () => void)();

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(CATALOG[0]);

    tree = renderPicker(onPick);
    expect((findTrigger(tree).props.accessibilityState as { expanded: boolean }).expanded).toBe(false);
    expect(findElements(tree, (el) => el.type === TextInput)).toHaveLength(0);
  });
});
