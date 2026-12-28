import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { type Preferences, usePreferences } from '@/store/preferences';
import { COLOR_SET_NAMES, COLOR_SETS, THEME_NAMES, THEMES } from '@/theme/themes';
import { makeStyles } from '@/theme/useTheme';

interface OptionProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Muestra del tema o de los colores. */
  children: ReactNode;
}

function Option({ label, selected, onPress, children }: OptionProps) {
  const styles = useStyles();
  return (
    <Pressable
      style={[styles.option, selected && styles.optionSelected]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
    >
      <View style={styles.preview}>{children}</View>
      <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
    </Pressable>
  );
}

function ThemePreview({ name }: { name: keyof typeof THEMES }) {
  const { ocean, land, border } = THEMES[name].colors;
  return (
    <View style={[previewStyles.half, { backgroundColor: ocean }]}>
      <View style={[previewStyles.land, { backgroundColor: land, borderColor: border }]} />
    </View>
  );
}

const THEME_OPTIONS: { value: Preferences['theme']; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  ...THEME_NAMES.map((value) => ({ value, label: THEMES[value].label })),
];

/** Elección del tema y de los colores de los estados. Se aplica al momento. */
export function ThemePicker() {
  const styles = useStyles();
  const { theme, colorSet, update } = usePreferences();
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Estilo</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.row}>
          {THEME_OPTIONS.map(({ value, label }) => (
            <Option
              key={value}
              label={label}
              selected={value === theme}
              onPress={() => update({ theme: value })}
            >
              {value === 'system' ? (
                <>
                  <ThemePreview name="light" />
                  <ThemePreview name="dark" />
                </>
              ) : (
                <ThemePreview name={value} />
              )}
            </Option>
          ))}
        </View>
      </ScrollView>
      <Text style={styles.heading}>Colores</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.row}>
          {COLOR_SET_NAMES.map((name) => {
            const { label, colors } = COLOR_SETS[name];
            return (
              <Option
                key={name}
                label={label}
                selected={name === colorSet}
                onPress={() => update({ colorSet: name })}
              >
                {[colors.visited, colors.wantToVisit, colors.lived].map((color) => (
                  <View key={color} style={[previewStyles.half, { backgroundColor: color }]} />
                ))}
              </Option>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const previewStyles = StyleSheet.create({
  half: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  land: { width: 30, height: 30, borderRadius: 10, borderWidth: 1.5 },
});

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { gap: 10 },
    heading: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    row: { flexDirection: 'row', gap: 10, paddingBottom: 4 },
    option: {
      width: 100,
      borderRadius: 14,
      borderWidth: 3,
      borderColor: colors.raised,
      overflow: 'hidden',
      backgroundColor: colors.raised,
    },
    optionSelected: { borderColor: colors.accent },
    preview: { height: 60, flexDirection: 'row' },
    label: { paddingVertical: 8, textAlign: 'center', fontSize: 14, color: colors.text },
    labelSelected: { fontWeight: '700' },
  }),
);
