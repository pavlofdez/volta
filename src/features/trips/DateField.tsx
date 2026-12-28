import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDate, fromIsoDate, toIsoDate } from '@/lib/dates';
import { makeStyles, useTheme } from '@/theme/useTheme';

interface Props {
  label: string;
  value: string;
  minimum?: string;
  onChange: (value: string) => void;
}

/** Fecha con el calendario del sistema: un diálogo en Android, el selector compacto en iOS. */
export function DateField({ label, value, minimum, onChange }: Props) {
  const styles = useStyles();
  const { isDark } = useTheme();
  const options = {
    value: fromIsoDate(value),
    minimumDate: minimum ? fromIsoDate(minimum) : undefined,
    mode: 'date' as const,
    onValueChange: (_: unknown, date: Date) => onChange(toIsoDate(date)),
  };
  if (Platform.OS === 'ios') {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{label}</Text>
        <DateTimePicker
          {...options}
          display="compact"
          locale="es"
          themeVariant={isDark ? 'dark' : 'light'}
        />
      </View>
    );
  }
  return (
    <Pressable
      style={styles.field}
      onPress={() => DateTimePickerAndroid.open({ ...options, firstDayOfWeek: 1 })}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatDate(value)}`}
    >
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{formatDate(value)}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    field: {
      flex: 1,
      minHeight: 64,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    label: { fontSize: 13, color: colors.textMuted },
    value: { fontSize: 17, color: colors.text },
  }),
);
