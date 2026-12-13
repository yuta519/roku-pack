import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEMO_MODE } from '../demo/demo-mode';
import { useStyles } from '../styles';

// The title row each screen draws: title left; switches and the demo label right.
export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <SafeAreaView edges={['top']}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.headerRight}>
          {right}
          {DEMO_MODE && <Text style={styles.demoLabel}>Demo mode</Text>}
        </View>
      </View>
    </SafeAreaView>
  );
}
