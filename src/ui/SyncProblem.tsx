import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { forgetSignedInUser } from '../auth';
import { NOT_MEMBER_MESSAGE } from '../messages';
import type { SyncResult } from '../services';
import { useStyles } from '../styles';
import { GoogleSignInButton } from './GoogleSignInButton';

// What a sync or a read that did not work needs from the user, shared by the tabs.
export function SyncProblem({ result, onSignedIn }: { result: SyncResult; onSignedIn(): void }) {
  const styles = useStyles();
  if (result === 'failed') return <Text style={styles.warning}>Could not sync, will retry.</Text>;
  if (result === 'notConfigured') return <Text style={styles.warning}>The app is not set up yet.</Text>;
  if (result === 'notMember') return <NotMember />;
  if (result === 'needsSignIn') {
    return (
      <>
        <Text style={styles.note}>Sign in again to send and see your workouts.</Text>
        <GoogleSignInButton onSignedIn={onSignedIn} />
      </>
    );
  }
  return null;
}

// Signed in with a Google account that is not on the friends list: let them pick another one.
export function NotMember({ onForgotten }: { onForgotten?(): void } = {}) {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.warning}>{NOT_MEMBER_MESSAGE}</Text>
      <Pressable
        accessibilityRole="button"
        style={styles.softButton}
        onPress={() => {
          forgetSignedInUser();
          // On Sign in already, the screen just shows Google's button again.
          if (onForgotten) onForgotten();
          else router.replace('/');
        }}
      >
        <Text style={styles.softButtonText}>Use another Google account</Text>
      </Pressable>
    </>
  );
}
