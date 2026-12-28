import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chips } from '@/components/Chips';
import { Icon } from '@/components/Icon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { percentText } from '@/features/stats/computeStats';
import { BarChart } from '@/features/trips/BarChart';
import { Stamp } from '@/features/trips/Stamp';
import { STAMP_PAPER, stampTilt } from '@/features/trips/stampDesign';
import {
  computeTripStats,
  firstVisits,
  hasStarted,
  tripsPerMonth,
  tripsPerYear,
  tripYear,
} from '@/features/trips/trips';
import { TripSummary } from '@/features/trips/TripSummary';
import { MONTH_INITIALS, todayIso } from '@/lib/dates';
import { usePreferences } from '@/store/preferences';
import { useTrips } from '@/store/trips';
import { makeStyles } from '@/theme/useTheme';

const STAMPS_SHOWN = 6;
const INK = '#2a2520';

const count = (n: number) => `${n} ${n === 1 ? 'viaje' : 'viajes'}`;

/** Cifras, sellos y gráfico de los viajes ya empezados, de todos o de un año. */
export default function TripStatsScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { trips } = useTrips();
  const { counting, continents } = usePreferences();
  const today = todayIso();
  const [year, setYear] = useState<number | null>(null);
  const [byMonth, setByMonth] = useState(false);

  const started = useMemo(() => trips.filter((t) => hasStarted(t, today)), [trips, today]);
  const years = useMemo(() => tripsPerYear(started), [started]);
  const shown = useMemo(
    () => (year === null ? started : started.filter((t) => tripYear(t) === year)),
    [started, year],
  );
  const stats = useMemo(
    () => computeTripStats(shown, today, { counting, continents }),
    [shown, today, counting, continents],
  );
  const visits = useMemo(() => firstVisits(shown, today), [shown, today]);

  // Dentro de un año no tiene sentido el gráfico por años
  const showMonths = byMonth || year !== null;
  const bars = showMonths
    ? tripsPerMonth(shown).map((value, i) => ({
        id: String(i),
        label: MONTH_INITIALS[i],
        value,
        description: `Mes ${i + 1}: ${count(value)}`,
      }))
    : years.map(({ year: y, count: value }) => ({
        id: String(y),
        label: String(y),
        value,
        description: `${y}: ${count(value)}`,
      }));

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Pasaporte de viajes" />
      <Chips
        options={[
          { value: null, label: 'Todo' },
          ...years
            .filter((y) => y.count > 0)
            .reverse()
            .map(({ year: y }) => ({ value: y, label: String(y) })),
        ]}
        selected={year}
        onSelect={setYear}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <TripSummary stats={stats}>
          <View style={styles.world} accessible>
            <Icon name="earth" color="#ffffff" />
            <Text style={styles.worldLabel}>Mundo explorado</Text>
            <Text style={styles.worldValue}>
              {percentText(stats.countries.done, stats.countries.total)}%
            </Text>
          </View>
        </TripSummary>

        <Pressable
          style={styles.paper}
          onPress={() => router.push('/stamps')}
          accessibilityRole="button"
          accessibilityLabel={`Sellos: ${visits.length}. Ver todos`}
        >
          <View style={styles.paperHeader}>
            <Text style={styles.paperTitle}>Sellos</Text>
            <Icon name="chevron-right" color={INK} />
          </View>
          {visits.length === 0 && (
            <Text style={styles.paperText}>Cada país al que viajes dejará aquí su sello.</Text>
          )}
          <View style={styles.stamps}>
            {visits.slice(0, STAMPS_SHOWN).map(({ countryId, date }) => (
              <View
                key={countryId}
                style={{ transform: [{ rotate: `${stampTilt(countryId)}deg` }] }}
              >
                <Stamp countryId={countryId} date={date} size={136} />
              </View>
            ))}
          </View>
          {visits.length > STAMPS_SHOWN && (
            <Text style={styles.paperText}>+ {visits.length - STAMPS_SHOWN} más</Text>
          )}
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {showMonths ? `Viajes por mes${year ? ` en ${year}` : ''}` : 'Viajes por año'}
          </Text>
          {year === null && (
            <View style={styles.segments}>
              {[false, true].map((months) => (
                <Pressable
                  key={String(months)}
                  style={[styles.segment, months === byMonth && styles.segmentSelected]}
                  onPress={() => setByMonth(months)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: months === byMonth }}
                >
                  <Text style={styles.segmentLabel}>{months ? 'Mes' : 'Año'}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {started.length > 0 ? (
            <BarChart bars={bars} />
          ) : (
            <Text style={styles.muted}>Añade viajes para ver aquí el gráfico.</Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingTop: 4, gap: 16 },
    world: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: '#ffffff33',
    },
    worldLabel: { flex: 1, fontSize: 16, color: '#ffffff' },
    worldValue: { fontSize: 24, fontWeight: '800', color: '#ffffff' },
    paper: { padding: 20, gap: 12, borderRadius: 20, backgroundColor: STAMP_PAPER },
    paperHeader: { flexDirection: 'row', alignItems: 'center' },
    paperTitle: { flex: 1, fontSize: 19, fontWeight: '700', color: INK },
    paperText: { fontSize: 14, color: INK },
    stamps: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: 8 },
    card: { padding: 20, gap: 14, borderRadius: 20, backgroundColor: colors.surface },
    cardTitle: { fontSize: 19, fontWeight: '700', color: colors.text },
    muted: { fontSize: 14, color: colors.textMuted },
    segments: {
      flexDirection: 'row',
      padding: 3,
      borderRadius: 12,
      backgroundColor: colors.background,
    },
    segment: {
      flex: 1,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },
    segmentSelected: { backgroundColor: colors.raised },
    segmentLabel: { fontSize: 15, color: colors.text },
  }),
);
