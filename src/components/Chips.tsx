import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { makeStyles } from '@/theme/useTheme';

interface Props<T> {
  options: { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}

/** Fila de opciones que se desliza en horizontal; hay siempre una elegida. */
export function Chips<T extends string | number | null>({ options, selected, onSelect }: Props<T>) {
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      style={styles.row}
      contentContainerStyle={styles.content}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {options.map(({ value, label }) => (
        <Pressable
          key={label}
          style={[styles.chip, value === selected && styles.chipSelected]}
          onPress={() => onSelect(value)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === selected }}
        >
          <Text style={[styles.label, value === selected && styles.labelSelected]}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: { flexGrow: 0 },
    content: { paddingHorizontal: 20, paddingVertical: 12, gap: 8 },
    chip: {
      height: 40,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: 20,
      backgroundColor: colors.raised,
    },
    chipSelected: { backgroundColor: colors.text },
    label: { fontSize: 14, color: colors.text },
    labelSelected: { color: colors.background },
  }),
);
