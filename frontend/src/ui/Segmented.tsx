import { Pressable, Text, View } from 'react-native';

import { useStyles } from '@/ui/styles';

// A switch such as "Voice | Form". The pill variant is the small one in the title row.
export function Segmented<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  variant?: 'pill';
}) {
  const styles = useStyles();
  const pill = props.variant === 'pill';
  return (
    <View role="radiogroup" style={pill ? styles.pill : styles.segmented}>
      {props.options.map((option) => {
        const selected = option.value === props.value;
        return (
          <Pressable
            key={option.value}
            role="radio"
            aria-checked={selected}
            style={[pill ? styles.pillSegment : styles.segment, selected && styles.segmentSelected]}
            onPress={() => props.onChange(option.value)}
          >
            <Text style={[pill ? styles.pillText : styles.segmentText, selected && styles.segmentTextSelected]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
