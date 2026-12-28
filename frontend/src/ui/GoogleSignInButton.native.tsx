import { useState } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';

import { getSignedInUser, isSignInCancelled, signInErrorMessage, signInWithGoogleNative } from '@/infra/auth';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

// Native "Sign in with Google" button for Android and iOS.
export function GoogleSignInButton({ onSignedIn }: { onSignedIn(): void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePress() {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogleNative();
      if (getSignedInUser()) onSignedIn();
    } catch (e) {
      if (!isSignInCancelled(e)) setError(signInErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('signInWithGoogle')}
        disabled={busy}
        style={[styles.button, busy && styles.buttonDisabled]}
        onPress={handlePress}
      >
        {busy ? (
          <ActivityIndicator color={theme.onAccent} />
        ) : (
          <Text style={styles.buttonText}>{t('signInWithGoogle')}</Text>
        )}
      </Pressable>
      {error && <Text style={styles.warning}>{error}</Text>}
    </>
  );
}
