import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { getSignedInUser } from '../auth';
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
    // Signed in on this phone before: go straight to Log, unless the last answer was "not a member".
    (async () => {
      if (getSignedInUser() && !(await services.isMarkedNotMember())) router.replace('/log');
      else {
        setNotMember(!!getSignedInUser());
        setChecked(true);
      }
    })();
  }, []);

  // After Google signs the user in: only a member goes on.
  async function onSignedIn() {
    setMessage(null);
    setNotMember(false);
    try {
      await services.api.whoami();
      await services.confirmMember();
      router.replace('/log');
    } catch (e) {
      const result = await services.handleError(e);
      if (result === 'notMember') setNotMember(true);
      else setMessage(result === 'notConfigured' ? 'The app is not set up yet.' : 'Sign-in failed. Please try again.');
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Roku Pack" />
      {checked && (
        <View style={styles.center}>
          {notMember ? <NotMember onForgotten={() => setNotMember(false)} /> : <GoogleSignInButton onSignedIn={onSignedIn} />}
          {message && <Text style={[styles.warning, { textAlign: 'center' }]}>{message}</Text>}
        </View>
      )}
    </View>
  );
}
