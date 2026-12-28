import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chips } from '@/components/Chips';
import { Icon } from '@/components/Icon';
import { isCityId } from '@/data/cities';
import { COUNTRIES, findPlace, type Place, REGIONS, searchPlaces } from '@/data/places';
import { PlaceSheet } from '@/features/places/PlaceSheet';
import { type CountryStatus, STATUS_LABELS } from '@/store/countryStatus';
import { effectiveStatuses, wasThere } from '@/store/derivedStatus';
import { useTravelStatuses } from '@/store/trips';
import { makeStyles, useTheme } from '@/theme/useTheme';

const FILTERS: { value: CountryStatus | null; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 'visited', label: STATUS_LABELS.visited },
  { value: 'wantToVisit', label: STATUS_LABELS.wantToVisit },
  { value: 'lived', label: STATUS_LABELS.lived },
];

/** «Visitado» incluye también donde se ha vivido, igual que en el pasaporte. */
const matches = (status: CountryStatus | undefined, filter: CountryStatus) =>
  filter === 'visited' ? wasThere(status) : status === filter;

interface RowProps {
  place: Place;
  status: CountryStatus | undefined;
  onPress: (id: string) => void;
}

const PlaceRow = memo(function PlaceRow({ place, status, onPress }: RowProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => onPress(place.id)}
      accessibilityRole="button"
    >
      <View style={[styles.dot, status && { backgroundColor: colors[status], borderWidth: 0 }]} />
      <View style={styles.rowText}>
        <Text style={styles.name}>
          {place.flag ? `${place.flag}  ` : ''}
          {place.name}
        </Text>
        {place.detail && <Text style={styles.detail}>{place.detail}</Text>}
      </View>
      {status && <Text style={styles.detail}>{STATUS_LABELS[status]}</Text>}
    </Pressable>
  );
});

export default function PlacesScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string }>();
  const statuses = useTravelStatuses();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CountryStatus | null>(
    () => FILTERS.find((f) => f.value === params.filter)?.value ?? null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Estado efectivo: un país o región incluye el de los lugares que contiene
  const shown = useMemo(() => effectiveStatuses(statuses), [statuses]);
  const markedCities = useMemo(
    () => Object.keys(statuses).flatMap((id) => (isCityId(id) ? (findPlace(id) ?? []) : [])),
    [statuses],
  );
  const found = useMemo(() => {
    if (query.trim()) return searchPlaces(query);
    // Sin texto solo se listan países, salvo al filtrar: ahí también las regiones y ciudades marcadas
    return filter ? [...COUNTRIES, ...REGIONS, ...markedCities] : COUNTRIES;
  }, [query, filter, markedCities]);
  const places = useMemo(
    () => (filter ? found.filter((p) => matches(shown[p.id], filter)) : found),
    [found, filter, shown],
  );

  const openPlace = useCallback((id: string) => {
    Keyboard.dismiss();
    setSelectedId(id);
  }, []);
  const closePlace = useCallback(() => setSelectedId(null), []);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Lugares</Text>
          <Pressable
            style={styles.close}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Cerrar lista"
          >
            <Icon name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar país, región o ciudad"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Buscar país, región o ciudad"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
      </View>
      <Chips options={FILTERS} selected={filter} onSelect={setFilter} />
      <FlatList
        data={places}
        keyExtractor={(place) => place.id}
        renderItem={({ item }) => (
          <PlaceRow place={item} status={shown[item.id]} onPress={openPlace} />
        )}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {query.trim() ? `Sin resultados para «${query.trim()}»` : 'Aún no hay nada marcado así'}
          </Text>
        }
        keyboardShouldPersistTaps="handled"
        // Hueco para que el selector no tape las últimas filas
        contentContainerStyle={selectedId ? styles.listWithPicker : undefined}
      />
      {selectedId && <PlaceSheet key={selectedId} placeId={selectedId} onClose={closePlace} />}
    </SafeAreaView>
  );
}

function Separator() {
  const styles = useStyles();
  return <View style={styles.separator} />;
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 20, paddingTop: 20, gap: 12 },
    titleRow: { flexDirection: 'row', alignItems: 'center' },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    title: { flex: 1, fontSize: 28, fontWeight: '700', color: colors.text },
    search: {
      height: 48,
      paddingHorizontal: 14,
      borderRadius: 12,
      fontSize: 16,
      color: colors.text,
      backgroundColor: colors.raised,
    },
    row: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 8,
    },
    pressed: { backgroundColor: colors.raised },
    rowText: { flex: 1 },
    dot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: colors.textMuted,
    },
    name: { fontSize: 16, color: colors.text },
    detail: { fontSize: 13, color: colors.textMuted },
    separator: { height: StyleSheet.hairlineWidth, marginLeft: 46, backgroundColor: colors.track },
    empty: { padding: 32, textAlign: 'center', fontSize: 15, color: colors.textMuted },
    listWithPicker: { paddingBottom: 420 },
  }),
);
