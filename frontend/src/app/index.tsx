import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { installGuideState } from '@/features/install-guide';
import { getIdToken, getSession, getSignedInUser, hydrateNativeAuth } from '@/infra/auth';
import { services } from '@/infra/services';
import { GoogleSignInButton } from '@/ui/GoogleSignInButton';
import { useI18n } from '@/ui/i18n';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { NotMember } from '@/ui/SyncProblem';
import { useStyles } from '@/ui/styles';

export default function SignInScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notMember, setNotMember] = useState(false);
  const [installGuide] = useState(installGuideState);
  const [guideDismissed, setGuideDismissed] = useState(false);
  // From the account menu: Switch account or Sign out.
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const hint = reason === 'switch' ? t('signInSwitchHint') : reason === 'signedOut' ? t('signInSignedOutHint') : null;

  useEffect(() => {
    (async () => {
      await hydrateNativeAuth();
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
              {installGuide.show && !guideDismissed && (
                <View style={styles.card}>
                  <Text style={styles.note}>{t('installGuideTitle')}</Text>
                  <Text style={styles.note}>{t('installGuideSteps')}</Text>
                  <Text style={styles.note}>{t('installGuideWhy')}</Text>
                  <Pressable
                    style={styles.textLinkButton}
                    onPress={() => {
                      installGuide.dismiss();
                      setGuideDismissed(true);
                    }}
                  >
                    <Text style={styles.textLink}>{t('installGuideDismiss')}</Text>
                  </Pressable>
                </View>
              )}
              <GoogleSignInButton onSignedIn={onSignedIn} />
            </>
          )}
          {message && <Text style={[styles.warning, { textAlign: 'center' }]}>{message}</Text>}
        </View>
      )}
    </View>
  );
}
