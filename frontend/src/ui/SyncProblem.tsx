import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { forgetSignedInUser } from '@/infra/auth';
import { services, type SyncResult } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { GoogleSignInButton } from '@/ui/GoogleSignInButton';

// What a sync or a read that did not work needs from the user, shared by the tabs.
export function SyncProblem({ result, onSignedIn }: { result: SyncResult; onSignedIn(): void }) {
  const styles = useStyles();
  const { t } = useI18n();
  if (result === 'failed') return <Text style={styles.warning}>{t('syncFailed')}</Text>;
  if (result === 'notConfigured') return <Text style={styles.warning}>{t('appNotConfigured')}</Text>;
  if (result === 'notMember') return <NotMember onSignedIn={onSignedIn} />;
  if (result === 'needsSignIn') {
    return (
      <>
        <Text style={styles.note}>{t('syncNeedsSignIn')}</Text>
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
  const { t } = useI18n();
  return (
    <>
      <Text style={styles.warning}>{t('notMemberMessage')}</Text>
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
        <Text style={styles.softButtonText}>{t('wrongAccountButton')}</Text>
      </Pressable>
    </>
  );
}
