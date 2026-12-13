// The fake signed-in user for demo mode: an ID token in Google's format (header.payload.signature),
// readable by the app and by the demo backend. Never used outside demo mode.

export const DEMO_CLIENT_ID = 'demo-client.apps.googleusercontent.com';
export const DEMO_USER = { sub: 'demo-you', email: 'demo-you@example.com', name: 'Demo You' };

const base64url = (text: string) => btoa(unescape(encodeURIComponent(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function makeDemoIdToken(nowMs: number): string {
  const payload = { ...DEMO_USER, aud: DEMO_CLIENT_ID, iss: 'https://accounts.google.com', email_verified: true, exp: Math.floor(nowMs / 1000) + 3600 };
  return `demo.${base64url(JSON.stringify(payload))}.demo-signature`;
}
