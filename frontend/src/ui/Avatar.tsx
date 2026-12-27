import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { avatarColorIndex, avatarInitial } from '@/ui/cards';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

// A Google profile picture, or the name's initial on a colour of its own.
export function Avatar({ name, picture, size = 40 }: { name: string; picture?: string; size?: number }) {
  const styles = useStyles();
  const theme = useTheme();
  const [broken, setBroken] = useState(false);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (picture && !broken) {
    return (
      <Image
        accessibilityIgnoresInvertColors
        source={{ uri: picture }}
        style={[styles.avatarImage, round]}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <View
      style={[styles.avatar, round, { backgroundColor: theme.avatars[avatarColorIndex(name, theme.avatars.length)] }]}
    >
      <Text style={[styles.avatarText, { fontSize: size * 0.45 }]}>{avatarInitial(name)}</Text>
    </View>
  );
}
