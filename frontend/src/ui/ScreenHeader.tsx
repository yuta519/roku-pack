import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountMenu } from '@/ui/AccountMenu';
import { NotificationBellButton } from '@/ui/NotificationBellButton';
import { useStyles } from '@/ui/styles';

// The title row each screen draws: title left; switches and (on the tabs) the account menu right.
export function ScreenHeader({
  title,
  right,
  account = false,
}: {
  title: string;
  right?: ReactNode;
  account?: boolean;
}) {
  const styles = useStyles();
  return (
    <SafeAreaView edges={['top']} style={styles.header}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.headerRight}>
          {right}
          {account && <NotificationBellButton />}
          {account && <AccountMenu />}
        </View>
      </View>
    </SafeAreaView>
  );
}
