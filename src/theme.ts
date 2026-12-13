import { useColorScheme } from 'react-native';

// The only place colours are written. Light = warm maple, dark = dark gym (approved mockups, version 1.2).
export const lightTheme = {
  background: '#fbf7f2',
  surface: '#ffffff',
  text: '#2a2320',
  muted: '#9a8f86',
  // Last time's numbers.
  ghost: '#b8aca2',
  border: '#eadfd3',
  field: '#fbf7f2',
  accent: '#d6342c',
  onAccent: '#ffffff',
  accentSoft: '#f6e3df',
  segmentBackground: '#efe7dd',
  danger: '#b3261e',
  recording: '#a8231c',
  onRecording: '#ffffff',
  demoBackground: '#fff8e1',
  demoBorder: '#f0c36d',
  demoText: '#8a5a00',
};

export type Theme = typeof lightTheme;

export const darkTheme: Theme = {
  background: '#121417',
  surface: '#1b1e22',
  text: '#f2f2f2',
  muted: '#9aa0a6',
  ghost: '#7c8188',
  border: '#262a30',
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
};

export const themeFor = (scheme: string | null | undefined): Theme => (scheme === 'dark' ? darkTheme : lightTheme);

// Follows the phone's light/dark setting, live.
export const useTheme = () => themeFor(useColorScheme());
