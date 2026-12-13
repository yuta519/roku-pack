import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { clearAccessToken } from '../auth';
import { useStyles } from '../styles';
import { getDemoGoogle } from './demo-google';
import { refuseNextDemoSignIn } from './demo-sign-in';

const ACTIONS = [
  {
    label: 'Expire sign-in',
    note: 'Sign-in expired. The next save shows "Sign in again".',
    run: () => {
      clearAccessToken();
      refuseNextDemoSignIn();
    },
  },
  { label: 'Delete sheet', note: 'Sheet deleted. The next save shows "Sheet missing".', run: () => getDemoGoogle().deleteSheets() },
  { label: 'Fail next send', note: 'The next send will fail.', run: () => getDemoGoogle().failNextSend() },
];

export function DemoPanel() {
  const styles = useStyles();
  const [note, setNote] = useState<string | null>(null);
  return (
    <View style={styles.demoPanel}>
      <Text style={styles.demoLabel}>Demo panel</Text>
      <View style={styles.demoButtons}>
        {ACTIONS.map((action) => (
          <Pressable
            key={action.label}
            style={styles.demoButton}
            onPress={() => {
              action.run();
              setNote(action.note);
            }}
          >
            <Text style={styles.demoButtonText}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
      {note && <Text style={styles.note}>{note}</Text>}
    </View>
  );
}
