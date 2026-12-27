/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { darkTheme, lightTheme, resolveTheme, themeFor } from '@/ui/theme';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

test('light is warm maple and dark is dark gym', () => {
  expect(lightTheme).toMatchObject({ background: '#fbf7f2', accent: '#c62d25' });
  expect(darkTheme).toMatchObject({ background: '#121417', accent: '#c6f432' });
});

test('follows the phone setting; no setting means light', () => {
  expect(themeFor('dark')).toBe(darkTheme);
  expect(themeFor('light')).toBe(lightTheme);
  expect(themeFor(null)).toBe(lightTheme);
});

test('resolveTheme respects explicit override or falls back to system scheme', () => {
  expect(resolveTheme('system', 'dark')).toBe(darkTheme);
  expect(resolveTheme('system', 'light')).toBe(lightTheme);
  expect(resolveTheme('system', null)).toBe(lightTheme);
  expect(resolveTheme('light', 'dark')).toBe(lightTheme);
  expect(resolveTheme('dark', 'light')).toBe(darkTheme);
  expect(resolveTheme('dark', null)).toBe(darkTheme);
});

test('both themes name the same colours', () => {
  expect(Object.keys(darkTheme).sort()).toEqual(Object.keys(lightTheme).sort());
});

// Colours live only in src/ui/theme.ts.
test('no screen, component or style file hard-codes a colour', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const file = path.join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (/\.tsx?$/.test(name) && !file.endsWith(path.join('src', 'ui', 'theme.ts'))) files.push(file);
    }
  };
  walk(path.join(__dirname, '..', 'src'));

  const offenders = files.filter((file) => /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(file, 'utf8')));

  expect(offenders.map((f) => path.relative(path.join(__dirname, '..'), f))).toEqual([]);
});

// WCAG 2 contrast ratio.
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe.each([
  ['light', lightTheme],
  ['dark', darkTheme],
])('contrast in the %s theme', (_, t) => {
  test.each(['text', 'muted', 'accent', 'danger'] as const)(
    '%s text reaches 4.5:1 on the background and on cards',
    (token) => {
      expect(contrast(t[token], t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t[token], t.surface)).toBeGreaterThanOrEqual(4.5);
    },
  );

  test('button text reaches 4.5:1 on its button', () => {
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.accent, t.accentSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.text, t.segmentBackground)).toBeGreaterThanOrEqual(4.5);
  });

  test("last time's numbers reach 3:1, and placeholders are lighter so they do not look the same", () => {
    expect(contrast(t.ghost, t.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.placeholder, t.field)).toBeLessThan(contrast(t.ghost, t.field));
  });

  test('placeholders still reach 3:1 on inputs and cards', () => {
    expect(contrast(t.placeholder, t.field)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.placeholder, t.surface)).toBeGreaterThanOrEqual(3);
  });

  test('avatar letters reach 4.5:1 on every avatar colour', () => {
    expect(t.avatars.length).toBeGreaterThanOrEqual(4);
    for (const colour of t.avatars) expect(contrast(t.onAvatar, colour)).toBeGreaterThanOrEqual(4.5);
  });

  test('input borders reach 3:1 against the card', () => {
    expect(contrast(t.inputBorder, t.surface)).toBeGreaterThanOrEqual(3);
  });
});
