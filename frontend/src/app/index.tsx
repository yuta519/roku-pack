import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { getIdToken, getSession, getSignedInUser } from '@/infra/auth';
import { services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { GoogleSignInButton } from '@/ui/GoogleSignInButton';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { NotMember } from '@/ui/SyncProblem';

export default function SignInScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notMember, setNotMember] = useState(false);
  // From the account menu: Switch account or Sign out.
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const hint = reason === 'switch' ? t('signInSwitchHint') : reason === 'signedOut' ? t('signInSignedOutHint') : null;

  useEffect(() => {
    (async () => {
      if (!getSignedInUser()) {
        setChecked(true);
        return;
      }
      // Signed in before: go to Log, unless the last answer was "not a member". Then, with a valid token,
      // ask again quietly: a friend added since goes straight on.
      const generation = getSession()?.generation;
      const marked = await services.isMarkedNotMember();
      const memberNow = marked && !!getIdToken() && (await services.recheckMembership());
      // Only for the session this check was made in.
      if (getSession()?.generation !== generation) return;
      if (!marked || memberNow) {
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
    const generation = getSession()?.generation;
    const result = await services.checkMembership();
    // A result for an earlier session (another sign-in happened meanwhile) is ignored.
    if (result === 'stale' || getSession()?.generation !== generation) return;
    if (result === 'done') router.replace('/log');
    else if (result === 'notMember') setNotMember(true);
    else {
      setNotMember(false);
      setMessage(result === 'notConfigured' ? t('appNotConfigured') : t('signInFailed'));
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('appTitle')} />
      {checked && (
        <View style={styles.center}>
          {notMember ? (
            <NotMember onSignedIn={onSignedIn} onForgotten={() => setNotMember(false)} />
          ) : (
            <>
              {hint && <Text style={styles.note}>{hint}</Text>}
              <GoogleSignInButton onSignedIn={onSignedIn} />
            </>
          )}
          {message && <Text style={[styles.warning, { textAlign: 'center' }]}>{message}</Text>}
        </View>
      )}
    </View>
  );
}
