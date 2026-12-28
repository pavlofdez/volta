import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Icon, type IconName, STATUS_ICONS } from '@/components/Icon';
import { ThemePicker } from '@/components/ThemePicker';
import { type CountryStatus, STATUS_LABELS } from '@/store/countryStatus';
import { MAP_MODES, type MapMode, usePreferences } from '@/store/preferences';
import { makeStyles, useTheme } from '@/theme/useTheme';

export const MODE_INFO: Record<MapMode, { label: string; icon: IconName }> = {
  countries: { label: 'Países', icon: 'earth' },
  cities: { label: 'Ciudades', icon: 'city-variant-outline' },
  regions: { label: 'Regiones', icon: 'view-dashboard-outline' },
};

const FILTERS: CountryStatus[] = ['visited', 'wantToVisit', 'lived'];

type Page = 'view' | 'filter' | 'theme';
const TITLES: Record<Page, string> = {
  view: 'Vista del mapa',
  filter: 'Filtro del mapa',
  theme: 'Elige un tema',
};

function ViewPage() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { mapMode, update } = usePreferences();
  return (
    <View style={styles.options}>
      {MAP_MODES.map((mode) => {
        const selected = mode === mapMode;
        const color = selected ? colors.accent : colors.textMuted;
        return (
          <Pressable
            key={mode}
            style={styles.option}
            onPress={() => update({ mapMode: mode })}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <View style={[styles.circle, { borderColor: color, borderWidth: selected ? 3 : 1 }]}>
              <Icon name={MODE_INFO[mode].icon} size={30} color={color} />
            </View>
            <Text style={[styles.optionLabel, { color }]}>{MODE_INFO[mode].label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function FilterPage() {
  const styles = useStyles();
  const { colors, onStatus } = useTheme();
  const { hiddenStatuses, update } = usePreferences();
  return (
    <>
      <Text style={styles.help}>Elige qué se muestra en tu mapa</Text>
      {FILTERS.map((status) => (
        <View key={status} style={styles.filterRow}>
          <View style={[styles.statusIcon, { backgroundColor: colors[status] }]}>
            <Icon name={STATUS_ICONS[status]} color={onStatus[status]} />
          </View>
          <Text style={styles.filterLabel}>{STATUS_LABELS[status]}</Text>
          <Switch
            value={!hiddenStatuses.includes(status)}
            onValueChange={(visible) =>
              update({
                hiddenStatuses: visible
                  ? hiddenStatuses.filter((s) => s !== status)
                  : [...hiddenStatuses, status],
              })
            }
            trackColor={{ true: colors.accent, false: colors.track }}
            thumbColor="#ffffff"
            accessibilityLabel={STATUS_LABELS[status]}
          />
        </View>
      ))}
    </>
  );
}

/** Panel del mapa: qué se ve (países, ciudades o regiones), filtro por estado y tema. */
export function MapPanel({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [page, setPage] = useState<Page>('view');
  const goBack = () => (page === 'view' ? onClose() : setPage('view'));

  return (
    <BottomSheet
      onClose={onClose}
      onBack={goBack}
      header={
        <View style={styles.header}>
          {page !== 'view' && (
            <Pressable
              style={styles.back}
              onPress={goBack}
              accessibilityRole="button"
              accessibilityLabel="Volver"
            >
              <Icon name="chevron-left" size={28} color={colors.text} />
            </Pressable>
          )}
          <Text style={styles.title}>{TITLES[page]}</Text>
          {page === 'view' && (
            <>
              <Pressable
                style={styles.chip}
                onPress={() => setPage('filter')}
                accessibilityRole="button"
              >
                <Icon name="tune-variant" size={20} color={colors.text} />
                <Text style={styles.chipLabel}>Filtro</Text>
              </Pressable>
              <Pressable
                style={styles.chip}
                onPress={() => setPage('theme')}
                accessibilityRole="button"
              >
                <Icon name="palette-outline" size={20} color={colors.text} />
                <Text style={styles.chipLabel}>Tema</Text>
              </Pressable>
            </>
          )}
        </View>
      }
    >
      {page === 'view' && <ViewPage />}
      {page === 'filter' && <FilterPage />}
      {page === 'theme' && <ThemePicker />}
    </BottomSheet>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
    title: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.text },
    back: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 22,
      backgroundColor: colors.raised,
    },
    chip: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      borderRadius: 22,
      backgroundColor: colors.raised,
    },
    chipLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
    options: { flexDirection: 'row', justifyContent: 'space-around' },
    option: { flex: 1, alignItems: 'center', gap: 8 },
    circle: {
      width: 68,
      height: 68,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 34,
    },
    optionLabel: { fontSize: 14, textAlign: 'center' },
    help: { marginBottom: 8, fontSize: 15, color: colors.textMuted },
    filterRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14 },
    statusIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 22,
    },
    filterLabel: { flex: 1, fontSize: 17, color: colors.text },
  }),
);
