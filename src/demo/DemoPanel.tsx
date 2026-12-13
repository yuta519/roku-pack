import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { clearIdToken } from '../auth';
import { useStyles } from '../styles';
import { getDemoBackend } from './demo-backend';
import { refuseNextDemoSignIn } from './demo-sign-in';

export function DemoPanel() {
  const styles = useStyles();
  const [note, setNote] = useState<string | null>(null);
  const [member, setMember] = useState(() => getDemoBackend().isMember());

  const actions = [
    {
      label: 'Expire sign-in',
      note: 'Sign-in expired. The next save shows "Sign in again".',
      run: () => {
        clearIdToken();
        refuseNextDemoSignIn();
      },
    },
    member
      ? {
          label: 'Remove me from members',
          note: 'Removed. The next request shows the friends-list message.',
          run: () => {
            getDemoBackend().setMember(false);
            setMember(false);
          },
        }
      : {
          label: 'Add me back',
          note: 'Added back to members.',
          run: () => {
            getDemoBackend().setMember(true);
            setMember(true);
          },
        },
    { label: 'Fail next send', note: 'The next send will fail.', run: () => getDemoBackend().failNextSend() },
  ];

  return (
    <View style={styles.demoPanel}>
      <Text style={styles.demoLabel}>Demo panel</Text>
      <View style={styles.demoButtons}>
        {actions.map((action) => (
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
