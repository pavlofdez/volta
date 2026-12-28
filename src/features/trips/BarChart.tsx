import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { makeStyles } from '@/theme/useTheme';

const HEIGHT = 150;

export interface Bar {
  id: string;
  /** Debajo de la barra. */
  label: string;
  value: number;
  /** Lo que se lee con el lector de pantalla. */
  description: string;
}

/** Barras verticales con su valor encima. Si no caben, se deslizan. */
export function BarChart({ bars }: { bars: Bar[] }) {
  const styles = useStyles();
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.content}
    >
      {bars.map(({ id, label, value, description }) => (
        <View key={id} style={styles.column} accessible accessibilityLabel={description}>
          <View style={styles.plot}>
            {value > 0 && <Text style={styles.value}>{value}</Text>}
            <View style={[styles.bar, { height: (value / max) * HEIGHT }]} />
          </View>
          <Text style={styles.label}>{label}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    content: { flexGrow: 1 },
    column: { flexGrow: 1, minWidth: 22, alignItems: 'center' },
    plot: {
      height: HEIGHT + 24,
      alignSelf: 'stretch',
      alignItems: 'center',
      justifyContent: 'flex-end',
      borderBottomWidth: 1,
      borderBottomColor: colors.track,
    },
    value: { marginBottom: 4, fontSize: 13, fontWeight: '600', color: colors.text },
    bar: {
      width: 16,
      borderTopLeftRadius: 4,
      borderTopRightRadius: 4,
      backgroundColor: colors.visited,
    },
    label: { marginTop: 6, paddingHorizontal: 4, fontSize: 12, color: colors.textMuted },
  }),
);
