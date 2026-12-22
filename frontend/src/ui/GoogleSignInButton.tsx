import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Text, useColorScheme, View } from 'react-native';

import { loadGoogleIdentity, onSignedIn, renderGoogleButton, signInErrorMessage } from '@/infra/auth';
import { useStyles } from '@/ui/styles';

// Google's own "Sign in with Google" button (an ID token needs Google's button or prompt).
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
    loadGoogleIdentity()
      .then(() => renderGoogleButton(slot.current, scheme))
      .catch((e) => setError(signInErrorMessage(e)));
  }, [scheme]);

  return (
    <>
      <View ref={slot} style={{ minHeight: 44, alignItems: 'center' }} />
      {error && <Text style={styles.warning}>{error}</Text>}
    </>
  );
}
