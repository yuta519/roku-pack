import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, useColorScheme, View } from 'react-native';

import { demoSignIn, loadGoogleIdentity, onSignedIn, renderGoogleButton, signInErrorMessage } from '../auth';
import { DEMO_MODE } from '../demo/demo-mode';
import { useStyles } from '../styles';

// Google's own "Sign in with Google" button (an ID token needs Google's button or prompt).
// In demo mode, a plain button that signs in a fake member.
export function GoogleSignInButton({ onSignedIn: signedIn }: { onSignedIn(): void }) {
  const styles = useStyles();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const slot = useRef<ComponentRef<typeof View>>(null);
  const [error, setError] = useState<string | null>(null);
  // The latest callback, without re-subscribing.
  const latest = useRef(signedIn);
  latest.current = signedIn;

  useEffect(() => onSignedIn(() => latest.current()), []);

  useEffect(() => {
    if (DEMO_MODE) return;
    loadGoogleIdentity()
      .then(() => renderGoogleButton(slot.current, scheme))
      .catch((e) => setError(signInErrorMessage(e)));
  }, [scheme]);

  if (DEMO_MODE) {
    return (
      <Pressable style={styles.button} onPress={() => demoSignIn()}>
        <Text style={styles.buttonText}>Sign in (demo)</Text>
      </Pressable>
    );
  }
  return (
    <>
      <View ref={slot} style={{ minHeight: 44, alignItems: 'center' }} />
      {error && <Text style={styles.warning}>{error}</Text>}
    </>
  );
}
