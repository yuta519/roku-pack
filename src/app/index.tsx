import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { requestAccessToken, signInErrorMessage } from '../auth';
import { connectSheet, getSheetId } from '../services';
import { useStyles } from '../styles';
import { ScreenHeader } from '../ui/ScreenHeader';

export default function SignInScreen() {
  const styles = useStyles();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  // A ref, not state, so a second tap in the same moment cannot make a second sheet.
  const signingInNow = useRef(false);

  useEffect(() => {
    // Signed in before: go straight to Log; Save asks Google for a new token when needed.
    getSheetId().then((id) => (id ? router.replace('/log') : setChecked(true)));
  }, []);

  function onSignIn() {
    if (signingInNow.current) return;
    signingInNow.current = true;
    setSigningIn(true);
    setError(null);
    requestAccessToken()
      .then(connectSheet)
      .then(() => router.replace('/log'))
      .catch((e) => setError(signInErrorMessage(e)))
      .finally(() => {
        signingInNow.current = false;
        setSigningIn(false);
      });
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Roku Pack" />
      {checked && (
        <View style={styles.center}>
          <Pressable style={[styles.button, signingIn && styles.buttonDisabled]} disabled={signingIn} onPress={onSignIn}>
            <Text style={styles.buttonText}>{signingIn ? 'Signing in…' : 'Sign in with Google'}</Text>
          </Pressable>
          {error && <Text style={styles.warning}>{error}</Text>}
        </View>
      )}
    </View>
  );
}
