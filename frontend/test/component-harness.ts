export type AnyElement = {
  type: unknown;
  props: Record<string, unknown>;
};

export function isElement(node: unknown): node is AnyElement {
  return typeof node === 'object' && node !== null && 'type' in node && 'props' in node;
}

export function findElements(root: unknown, predicate: (el: AnyElement) => boolean): AnyElement[] {
  const found: AnyElement[] = [];
  const visit = (node: unknown) => {
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (!isElement(node)) return;
    if (predicate(node)) found.push(node);
    visit(node.props.children);
  };
  visit(root);
  return found;
}

export function collectText(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join('');
  if (isElement(node)) return collectText(node.props.children);
  return '';
}

export type HookState = {
  states: unknown[];
  refs: Array<{ current: unknown }>;
  effectDeps: Array<readonly unknown[] | undefined>;
  pendingEffects: Array<() => unknown>;
  cleanups: Array<(() => void) | undefined>;
  cursor: { state: number; ref: number; effect: number; memo: number; callback: number };
  memos: Array<{ value: unknown; deps: readonly unknown[] | undefined }>;
  callbacks: Array<{ fn: unknown; deps: readonly unknown[] | undefined }>;
};

function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return prev.some((value, idx) => !Object.is(value, next[idx]));
}

export function createHookHarness() {
  const data: HookState = {
    states: [],
    refs: [],
    effectDeps: [],
    pendingEffects: [],
    cleanups: [],
    cursor: { state: 0, ref: 0, effect: 0, memo: 0, callback: 0 },
    memos: [],
    callbacks: [],
  };

  function reset() {
    for (const cleanup of data.cleanups) cleanup?.();
    data.states = [];
    data.refs = [];
    data.effectDeps = [];
    data.pendingEffects = [];
    data.cleanups = [];
    data.memos = [];
    data.callbacks = [];
    data.cursor = { state: 0, ref: 0, effect: 0, memo: 0, callback: 0 };
  }

  function flushEffects() {
    const queue = data.pendingEffects.splice(0);
    for (const run of queue) run();
  }

  function stateHook<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
    const index = data.cursor.state++;
    if (!(index in data.states)) {
      data.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
    }
    const setState = (next: T | ((prev: T) => T)) => {
      const prev = data.states[index] as T;
      data.states[index] = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
    };
    return [data.states[index] as T, setState];
  }

  function refHook<T>(initial: T): { current: T } {
    const index = data.cursor.ref++;
    if (!(index in data.refs)) {
      data.refs[index] = { current: initial };
    }
    return data.refs[index] as { current: T };
  }

  function effectHook(effect: () => undefined | (() => void), deps?: readonly unknown[]) {
    const index = data.cursor.effect++;
    const prevDeps = data.effectDeps[index];
    if (depsChanged(prevDeps, deps)) {
      data.effectDeps[index] = deps;
      data.pendingEffects.push(() => {
        data.cleanups[index]?.();
        const cleanup = effect();
        data.cleanups[index] = typeof cleanup === 'function' ? cleanup : undefined;
      });
    }
  }

  function memoHook<T>(factory: () => T, deps: readonly unknown[]): T {
    const index = data.cursor.memo++;
    const entry = data.memos[index];
    if (!entry || depsChanged(entry.deps, deps)) {
      const value = factory();
      data.memos[index] = { value, deps };
      return value;
    }
    return entry.value as T;
  }

  function callbackHook<T>(fn: T, deps: readonly unknown[]): T {
    const index = data.cursor.callback++;
    const entry = data.callbacks[index];
    if (!entry || depsChanged(entry.deps, deps)) {
      data.callbacks[index] = { fn, deps };
      return fn;
    }
    return entry.fn as T;
  }

  function render<T>(fn: () => T): T {
    data.cursor = { state: 0, ref: 0, effect: 0, memo: 0, callback: 0 };
    return fn();
  }

  return {
    reset,
    flushEffects,
    render,
    hooks: {
      useState: stateHook,
      useRef: refHook,
      useEffect: effectHook,
      useMemo: memoHook,
      useCallback: callbackHook,
    },
  };
}
