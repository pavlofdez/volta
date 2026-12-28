import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Icon, type IconName } from '@/components/Icon';
import type { TripStats } from '@/features/trips/trips';

// Los mismos colores en todos los temas
const FROM = '#5a1200';
const TO = '#a04a10';
const PLANE = '#e0702a59';
const TEXT = '#ffffff';

function Figure({ icon, label, value }: { icon?: IconName; label: string; value: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={styles.labelRow}>
        {icon && <Icon name={icon} size={22} color={TEXT} />}
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

/** Tarjeta con las cifras de los viajes; `children` va en la parte de abajo. */
export function TripSummary({ stats, children }: { stats: TripStats; children?: ReactNode }) {
  return (
    <View style={styles.card}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="background" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={FROM} />
            <Stop offset="1" stopColor={TO} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#background)" />
      </Svg>
      <View style={styles.plane}>
        <Icon name="airplane" size={300} color={PLANE} />
      </View>
      <View style={styles.row}>
        <Figure icon="bag-suitcase-outline" label="Viajes" value={String(stats.trips)} />
        <Figure icon="clock-outline" label="Duración" value={`${stats.days} d`} />
      </View>
      <View style={styles.row}>
        <Figure label="Continentes" value={String(stats.continents)} />
        <Figure label="Países" value={String(stats.countries.done)} />
        <Figure label="Ciudades" value={String(stats.cities)} />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 18, borderRadius: 20, overflow: 'hidden', backgroundColor: FROM },
  plane: { position: 'absolute', right: -50, top: -30, transform: [{ rotate: '-35deg' }] },
  row: { flexDirection: 'row', gap: 8 },
  figure: { flex: 1 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 15, color: TEXT },
  value: { fontSize: 32, fontWeight: '800', color: TEXT },
});
