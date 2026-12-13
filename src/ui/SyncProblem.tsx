import { Text } from 'react-native';

import { NOT_MEMBER_MESSAGE } from '../messages';
import type { SyncResult } from '../services';
import { useStyles } from '../styles';
import { GoogleSignInButton } from './GoogleSignInButton';

// What a sync or a read that did not work needs from the user, shared by the tabs.
export function SyncProblem({ result, onSignedIn }: { result: SyncResult; onSignedIn(): void }) {
  const styles = useStyles();
  if (result === 'failed') return <Text style={styles.warning}>Could not sync, will retry.</Text>;
  if (result === 'notMember') return <Text style={styles.warning}>{NOT_MEMBER_MESSAGE}</Text>;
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
