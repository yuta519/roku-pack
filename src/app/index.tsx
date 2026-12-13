import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { getSignedInUser } from '../auth';
import { NOT_MEMBER_MESSAGE } from '../messages';
import { NotMemberError, services } from '../services';
import { useStyles } from '../styles';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';
import { ScreenHeader } from '../ui/ScreenHeader';

export default function SignInScreen() {
  const styles = useStyles();
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // Signed in on this phone before: go straight to Log; requests renew the sign-in when needed.
    if (getSignedInUser()) router.replace('/log');
    else setChecked(true);
  }, []);

  // After Google signs the user in: only a member goes on.
  async function onSignedIn() {
    setMessage(null);
    try {
      await services.api.whoami();
      router.replace('/log');
    } catch (e) {
      setMessage(e instanceof NotMemberError ? NOT_MEMBER_MESSAGE : 'Sign-in failed. Please try again.');
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Roku Pack" />
      {checked && (
        <View style={styles.center}>
          <GoogleSignInButton onSignedIn={onSignedIn} />
          {message && <Text style={[styles.warning, { textAlign: 'center' }]}>{message}</Text>}
        </View>
      )}
    </View>
  );
}
