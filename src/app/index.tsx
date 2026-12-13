import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { getIdToken, getSignedInUser } from '../auth';
import { services } from '../services';
import { useStyles } from '../styles';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';
import { ScreenHeader } from '../ui/ScreenHeader';
import { NotMember } from '../ui/SyncProblem';

export default function SignInScreen() {
  const styles = useStyles();
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notMember, setNotMember] = useState(false);

  useEffect(() => {
    (async () => {
      if (!getSignedInUser()) {
        setChecked(true);
        return;
      }
      // Signed in before: go to Log, unless the last answer was "not a member". Then, with a valid token,
      // ask again quietly: a friend added since goes straight on.
      const marked = await services.isMarkedNotMember();
      if (!marked || (getIdToken() && (await services.recheckMembership()))) {
        router.replace('/log');
        return;
      }
      setNotMember(true);
      setChecked(true);
    })();
  }, []);

  // After Google signs the user in: only a member goes on.
  async function onSignedIn() {
    setMessage(null);
    const result = await services.checkMembership();
    if (result === 'done') router.replace('/log');
    else if (result === 'notMember') setNotMember(true);
    else if (result !== 'stale') {
      setNotMember(false);
      setMessage(result === 'notConfigured' ? 'The app is not set up yet.' : 'Sign-in failed. Please try again.');
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Roku Pack" />
      {checked && (
        <View style={styles.center}>
          {notMember ? (
            <NotMember onSignedIn={onSignedIn} onForgotten={() => setNotMember(false)} />
          ) : (
            <GoogleSignInButton onSignedIn={onSignedIn} />
          )}
          {message && <Text style={[styles.warning, { textAlign: 'center' }]}>{message}</Text>}
        </View>
      )}
    </View>
  );
}
