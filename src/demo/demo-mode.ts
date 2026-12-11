// Local demo with no Google sign-in; only `npm run web:demo` sets the flag.
// Development builds only, so a leftover flag cannot switch it on in an export.
export const DEMO_MODE = __DEV__ && process.env.EXPO_PUBLIC_DEMO_MODE === 'true';

export const DEMO_TOKEN = 'demo-token';
