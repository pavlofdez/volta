import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { findPlace } from '@/data/places';
import {
  computeTripStats,
  countriesOfTrip,
  type Trip,
  tripSections,
  tripTitle,
} from '@/features/trips/trips';
import { TripSummary } from '@/features/trips/TripSummary';
import { daysInclusive, formatRange, todayIso } from '@/lib/dates';
import { usePreferences } from '@/store/preferences';
import { useTrips } from '@/store/trips';
import { makeStyles, useTheme } from '@/theme/useTheme';

const FLAGS_SHOWN = 6;

function TripRow({ trip, onPress }: { trip: Trip; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const days = daysInclusive(trip.startDate, trip.endDate);
  const flags = countriesOfTrip(trip).flatMap((id) => findPlace(id)?.flag ?? []);
  return (
    <Pressable
      style={({ pressed }) => [styles.trip, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.tripText}>
        <Text style={styles.tripTitle}>{tripTitle(trip)}</Text>
        <Text style={styles.muted}>
          {formatRange(trip.startDate, trip.endDate)} · {days} {days === 1 ? 'día' : 'días'}
        </Text>
        {flags.length > 0 && (
          <Text style={styles.flags}>
            {flags.slice(0, FLAGS_SHOWN).join(' ')}
            {flags.length > FLAGS_SHOWN ? ` +${flags.length - FLAGS_SHOWN}` : ''}
          </Text>
        )}
      </View>
      <Icon name="chevron-right" color={colors.textMuted} />
    </Pressable>
  );
}

export default function TripsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { trips } = useTrips();
  const { counting, continents } = usePreferences();
  const today = todayIso();
  const stats = useMemo(
    () => computeTripStats(trips, today, { counting, continents }),
    [trips, today, counting, continents],
  );
  const sections = useMemo(() => tripSections(trips, today), [trips, today]);
  const addTrip = () => router.push('/trip');

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.title}>Viajes</Text>
        <Pressable
          style={styles.add}
          onPress={addTrip}
          accessibilityRole="button"
          accessibilityLabel="Añadir viaje"
        >
          <Icon name="plus" size={28} color={colors.onAccent} />
        </Pressable>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(trip) => trip.id}
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <TripSummary stats={stats}>
            <Pressable
              style={styles.allStats}
              onPress={() => router.push('/trip-stats')}
              accessibilityRole="button"
            >
              <Text style={styles.allStatsLabel}>Todas las estadísticas</Text>
              <Icon name="chevron-right" color="#ffffff" />
            </Pressable>
          </TripSummary>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>¿Cuál fue tu último viaje?</Text>
            <Pressable style={styles.emptyButton} onPress={addTrip} accessibilityRole="button">
              <Text style={styles.emptyButtonLabel}>Añadir viaje</Text>
            </Pressable>
          </View>
        }
        renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
        renderItem={({ item }) => (
          <TripRow
            trip={item}
            onPress={() => router.push({ pathname: '/trip', params: { id: item.id } })}
          />
        )}
      />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 12 },
    title: { flex: 1, fontSize: 28, fontWeight: '700', color: colors.text },
    add: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 24,
      backgroundColor: colors.accent,
    },
    content: { padding: 16, paddingBottom: 32 },
    allStats: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: '#ffffff33',
    },
    allStatsLabel: { flex: 1, fontSize: 16, color: '#ffffff' },
    section: {
      marginTop: 24,
      marginBottom: 10,
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
    },
    trip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 10,
      padding: 16,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    pressed: { opacity: 0.7 },
    tripText: { flex: 1, gap: 4 },
    tripTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
    muted: { fontSize: 14, color: colors.textMuted },
    flags: { fontSize: 20, color: colors.textMuted },
    empty: { alignItems: 'center', gap: 20, paddingTop: 72 },
    emptyText: { fontSize: 19, color: colors.textMuted },
    emptyButton: {
      height: 56,
      justifyContent: 'center',
      paddingHorizontal: 40,
      borderRadius: 28,
      backgroundColor: colors.accent,
    },
    emptyButtonLabel: { fontSize: 17, fontWeight: '600', color: colors.onAccent },
  }),
);
