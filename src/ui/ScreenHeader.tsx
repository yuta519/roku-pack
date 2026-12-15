import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEMO_MODE } from '../demo/demo-mode';
import { useStyles } from '../styles';
import { AccountMenu } from './AccountMenu';

// The title row each screen draws: title left; switches, the demo label and (on the tabs) the account menu right.
export function ScreenHeader({ title, right, account = false }: { title: string; right?: ReactNode; account?: boolean }) {
  const styles = useStyles();
  return (
    <SafeAreaView edges={['top']} style={styles.header}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.headerRight}>
          {right}
          {DEMO_MODE && <Text style={styles.demoLabel}>Demo mode</Text>}
          {account && <AccountMenu />}
        </View>
      </View>
    </SafeAreaView>
  );
}
