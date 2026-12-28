import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COUNTRIES, type Place } from '@/data/places';
import { Stamp } from '@/features/trips/Stamp';
import { STAMP_PAPER } from '@/features/trips/stampDesign';
import { firstVisits } from '@/features/trips/trips';
import { formatDate, todayIso } from '@/lib/dates';
import { effectiveStatuses, wasThere } from '@/store/derivedStatus';
import { useTravelStatuses, useTrips } from '@/store/trips';
import { makeStyles, useTheme } from '@/theme/useTheme';

/** Sellos de todos los países; los que no se han visitado salen apagados. */
export default function StampsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { trips } = useTrips();
  const statuses = useTravelStatuses();
  const [onlyVisited, setOnlyVisited] = useState(false);
  const today = todayIso();
  const visited = useMemo(() => {
    const effective = effectiveStatuses(statuses);
    return new Set(COUNTRIES.filter((c) => wasThere(effective[c.id])).map((c) => c.id));
  }, [statuses]);
  const dates = useMemo(
    () => new Map(firstVisits(trips, today).map((visit) => [visit.countryId, visit.date])),
    [trips, today],
  );

  const renderItem = ({ item }: { item: Place }) => {
    const date = dates.get(item.id);
    const earned = visited.has(item.id);
    return (
      <View style={[styles.row, !earned && styles.locked]} accessible>
        <View style={styles.paper}>
          <Stamp countryId={item.id} date={date} size={112} />
        </View>
        <View style={styles.text}>
          <Text style={styles.name}>{item.name}</Text>
          {item.flag && <Text style={styles.flag}>{item.flag}</Text>}
          <Text style={styles.muted}>
            {date ? `Desde ${formatDate(date)}` : earned ? 'Visitado' : 'Sin visitar'}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Sellos" />
      <FlatList
        data={onlyVisited ? COUNTRIES.filter((c) => visited.has(c.id)) : COUNTRIES}
        keyExtractor={(country) => country.id}
        renderItem={renderItem}
        contentContainerStyle={styles.content}
        initialNumToRender={6}
        windowSize={5}
        ListEmptyComponent={<Text style={styles.empty}>Aún no tienes ningún sello</Text>}
      />
      <Pressable
        style={styles.filter}
        onPress={() => setOnlyVisited(!onlyVisited)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: onlyVisited }}
      >
        <Icon
          name={onlyVisited ? 'checkbox-marked' : 'checkbox-blank-outline'}
          color={onlyVisited ? colors.accent : colors.text}
        />
        <Text style={styles.filterLabel}>Solo visitados</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 120, gap: 10 },
    row: {
      flexDirection: 'row',
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    locked: { opacity: 0.35 },
    paper: { padding: 12, backgroundColor: STAMP_PAPER },
    text: { flex: 1, justifyContent: 'center', gap: 4, paddingHorizontal: 16 },
    name: { fontSize: 18, fontWeight: '600', color: colors.text },
    flag: { fontSize: 24 },
    muted: { fontSize: 14, color: colors.textMuted },
    empty: { padding: 32, textAlign: 'center', fontSize: 15, color: colors.textMuted },
    filter: {
      position: 'absolute',
      right: 16,
      bottom: 48,
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 18,
      borderRadius: 16,
      backgroundColor: colors.raised,
      elevation: 6,
    },
    filterLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  }),
);
