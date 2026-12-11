import { Pressable, Text, View } from 'react-native';

import { styles } from '../styles';

// A two-or-more option switch, e.g. "Voice | Form".
export function Segmented<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
}) {
  return (
    <View role="radiogroup" style={styles.segmented}>
      {props.options.map((option) => {
        const selected = option.value === props.value;
        return (
          <Pressable
            key={option.value}
            role="radio"
            aria-checked={selected}
            style={[styles.segment, selected && styles.segmentSelected]}
            onPress={() => props.onChange(option.value)}
          >
            <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
