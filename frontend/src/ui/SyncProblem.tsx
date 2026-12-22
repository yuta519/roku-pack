import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { forgetSignedInUser } from '@/infra/auth';
import { NOT_MEMBER_MESSAGE } from '@/domain/messages';
import { services, type SyncResult } from '@/infra/services';
import { useStyles } from '@/ui/styles';
import { GoogleSignInButton } from '@/ui/GoogleSignInButton';

// What a sync or a read that did not work needs from the user, shared by the tabs.
export function SyncProblem({ result, onSignedIn }: { result: SyncResult; onSignedIn(): void }) {
  const styles = useStyles();
  if (result === 'failed') return <Text style={styles.warning}>Could not sync, will retry.</Text>;
  if (result === 'notConfigured') return <Text style={styles.warning}>The app is not set up yet.</Text>;
  if (result === 'notMember') return <NotMember onSignedIn={onSignedIn} />;
  if (result === 'needsSignIn') {
    return (
      <>
        <Text style={styles.note}>Sign in again to send and see your workouts.</Text>
        <GoogleSignInButton
          onSignedIn={async () => {
            await services.checkMembership();
            onSignedIn();
          }}
        />
      </>
    );
  }
  return null;
}

// Not on the friends list: Google's button (e.g. after being added), and a way to pick another account.
export function NotMember({ onSignedIn, onForgotten }: { onSignedIn(): void; onForgotten?(): void }) {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.warning}>{NOT_MEMBER_MESSAGE}</Text>
      <GoogleSignInButton onSignedIn={onSignedIn} />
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
        <Text style={styles.softButtonText}>Signed in with the wrong account? Use another Google account</Text>
      </Pressable>
    </>
  );
}
