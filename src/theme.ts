import { useColorScheme } from 'react-native';

// The only place colours are written. Light = warm maple, dark = dark gym (approved mockups, version 1.2),
// adjusted to reach WCAG AA contrast (checked in test/theme.test.ts).
export const lightTheme = {
  background: '#fbf7f2',
  surface: '#ffffff',
  text: '#2a2320',
  muted: '#756a61',
  // Last time's numbers.
  ghost: '#857a71',
  // Lighter than ghost, so hints do not look like last time's numbers; still 3:1.
  placeholder: '#978c83',
  // Card edges.
  border: '#eadfd3',
  inputBorder: '#9c8d80',
  field: '#fbf7f2',
  accent: '#c62d25',
  onAccent: '#ffffff',
  accentSoft: '#f8e9e6',
  segmentBackground: '#efe7dd',
  danger: '#b3261e',
  recording: '#a8231c',
  onRecording: '#ffffff',
  demoBackground: '#fff8e1',
  demoBorder: '#f0c36d',
  demoText: '#8a5a00',
  // Initial avatars in the Friends feed, one per display name.
  avatars: ['#c62d25', '#2e7d5b', '#6a4fc8', '#b35c00', '#1f6fa8', '#a8336f'],
  onAvatar: '#ffffff',
};

export type Theme = typeof lightTheme;

export const darkTheme: Theme = {
  background: '#121417',
  surface: '#1b1e22',
  text: '#f2f2f2',
  muted: '#9aa0a6',
  ghost: '#7c8188',
  placeholder: '#6f757d',
  border: '#262a30',
  inputBorder: '#636a74',
  field: '#262a30',
  accent: '#c6f432',
  onAccent: '#121417',
  accentSoft: '#262a30',
  segmentBackground: '#1f2328',
  danger: '#ff7a6e',
  recording: '#ff5a4f',
  onRecording: '#121417',
  demoBackground: '#2a2414',
  demoBorder: '#6b5418',
  demoText: '#f0c36d',
  avatars: ['#c62d25', '#2e7d5b', '#6a4fc8', '#b35c00', '#1f6fa8', '#a8336f'],
  onAvatar: '#ffffff',
};

export const themeFor = (scheme: string | null | undefined): Theme => (scheme === 'dark' ? darkTheme : lightTheme);

// Follows the phone's light/dark setting, live.
export const useTheme = () => themeFor(useColorScheme());
