/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { darkTheme, lightTheme, themeFor } from '../src/theme';

test('light is warm maple and dark is dark gym', () => {
  expect(lightTheme).toMatchObject({ background: '#fbf7f2', accent: '#d6342c' });
  expect(darkTheme).toMatchObject({ background: '#121417', accent: '#c6f432' });
});

test('follows the phone setting; no setting means light', () => {
  expect(themeFor('dark')).toBe(darkTheme);
  expect(themeFor('light')).toBe(lightTheme);
  expect(themeFor(null)).toBe(lightTheme);
});

test('both themes name the same colours', () => {
  expect(Object.keys(darkTheme).sort()).toEqual(Object.keys(lightTheme).sort());
});

// Colours live only in src/theme.ts.
test('no screen, component or style file hard-codes a colour', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const file = path.join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (/\.tsx?$/.test(name) && !file.endsWith(path.join('src', 'theme.ts')) && !file.includes(`${path.sep}demo${path.sep}fake-google`)) files.push(file);
    }
  };
  walk(path.join(__dirname, '..', 'src'));

  const offenders = files.filter((file) => /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(file, 'utf8')));

  expect(offenders.map((f) => path.relative(path.join(__dirname, '..'), f))).toEqual([]);
});
