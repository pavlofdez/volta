import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Icon, STATUS_ICONS } from '@/components/Icon';
import { citiesOfCountry, citiesOfRegion } from '@/data/cities';
import { cityPlace, filterPlaces, findPlace, type Place, regionsOf } from '@/data/places';
import {
  type CountryStatus,
  STATUS_LABELS,
  useCountryStatuses,
  useSetCountryStatus,
} from '@/store/countryStatus';
import { countryOfRegion, effectiveStatuses } from '@/store/derivedStatus';
import { useTravelStatuses } from '@/store/trips';
import { makeStyles, useTheme } from '@/theme/useTheme';

const STATUSES: CountryStatus[] = ['visited', 'wantToVisit', 'lived'];

interface StatusButtonProps {
  status: CountryStatus;
  current: CountryStatus | undefined;
  placeName: string;
  onChange: (status: CountryStatus | null) => void;
}

/** Botón redondo de un estado. Pulsar el activo lo quita. */
function StatusButton({ status, current, placeName, onChange }: StatusButtonProps) {
  const styles = useStyles();
  const { colors, onStatus } = useTheme();
  const selected = status === current;
  return (
    <Pressable
      style={[styles.roundButton, selected && { backgroundColor: colors[status] }]}
      onPress={() => onChange(selected ? null : status)}
      accessibilityRole="button"
      accessibilityLabel={`${STATUS_LABELS[status]}: ${placeName}`}
      accessibilityState={{ selected }}
    >
      <Icon name={STATUS_ICONS[status]} color={selected ? onStatus[status] : colors.text} />
    </Pressable>
  );
}

type Tab = 'cities' | 'regions';
const TAB_LABELS: Record<Tab, string> = { cities: 'Ciudades', regions: 'Regiones' };
const SEARCH_LABELS: Record<Tab, string> = { cities: 'Buscar ciudad', regions: 'Buscar región' };
// Con menos lugares se ven casi todos sin buscar
const MIN_TO_SEARCH = 6;

/** Lugares que contiene un país o región. En un país, cada ciudad lleva su región debajo. */
function childrenOf(placeId: string): Record<Tab, Place[]> {
  const country = countryOfRegion(placeId);
  const cities = country ? citiesOfRegion(placeId, country) : citiesOfCountry(placeId);
  return {
    cities: cities.map((city) => ({
      ...cityPlace(city),
      detail: country ? null : ((city.regionId && findPlace(city.regionId)?.name) ?? null),
    })),
    regions: regionsOf(placeId),
  };
}

/** Ficha de un país, región o ciudad: su estado y el de los lugares que contiene. */
export function PlaceSheet({ placeId, onClose }: { placeId: string; onClose: () => void }) {
  const styles = useStyles();
  const { colors, onStatus } = useTheme();
  const statuses = useCountryStatuses();
  const travelStatuses = useTravelStatuses();
  const setStatus = useSetCountryStatus();

  const place = findPlace(placeId);
  const name = place?.name ?? 'Región sin nombre';
  const status = statuses[placeId];
  // Estado heredado de los viajes y de los lugares que contiene, si es distinto del marcado a mano
  const effective = effectiveStatuses(travelStatuses)[placeId];
  const inherited = effective !== status ? effective : undefined;
  // La ficha se monta de nuevo al cambiar de lugar (tiene `key`), así que basta calcularlo una vez
  const [children] = useState(() => childrenOf(placeId));
  const tabs = (Object.keys(TAB_LABELS) as Tab[]).filter((t) => children[t].length > 0);
  const [tab, setTab] = useState<Tab>(tabs[0] ?? 'cities');

  const [query, setQuery] = useState('');
  const shown = useMemo(() => filterPlaces(children[tab], query), [children, tab, query]);
  const changeTab = (next: Tab) => {
    setTab(next);
    setQuery('');
  };

  // El botón grande es el estado actual; sin estado, el más habitual
  const main = status ?? 'visited';
  const mainColor = status ? onStatus[status] : colors.text;

  return (
    <BottomSheet
      onClose={onClose}
      header={
        <View style={styles.header}>
          {place?.flag && <Text style={styles.flag}>{place.flag}</Text>}
          <View style={styles.titles}>
            <Text style={styles.name} numberOfLines={2}>
              {name}
            </Text>
            {place?.detail && <Text style={styles.detail}>{place.detail}</Text>}
          </View>
          <Pressable
            style={styles.close}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
          >
            <Icon name="close" color={colors.textMuted} />
          </Pressable>
        </View>
      }
    >
      <View style={styles.actions}>
        <Pressable
          style={[styles.mainButton, status && { backgroundColor: colors[status] }]}
          onPress={() => setStatus(placeId, status ? null : main)}
          accessibilityRole="button"
          accessibilityState={{ selected: status !== undefined }}
        >
          <Icon name={status ? 'check' : STATUS_ICONS[main]} color={mainColor} />
          <Text style={[styles.mainLabel, { color: mainColor }]}>{STATUS_LABELS[main]}</Text>
        </Pressable>
        {STATUSES.filter((s) => s !== main).map((s) => (
          <StatusButton
            key={s}
            status={s}
            current={status}
            placeName={name}
            onChange={(next) => setStatus(placeId, next)}
          />
        ))}
      </View>
      {inherited && (
        <Text style={styles.hint}>
          Cuenta como «{STATUS_LABELS[inherited]}» por tus viajes o por lugares de dentro
        </Text>
      )}
      {tabs.length > 0 && (
        <>
          <View style={styles.tabs}>
            {tabs.map((t) => (
              <Pressable
                key={t}
                style={[styles.tab, t === tab && styles.tabSelected]}
                onPress={() => changeTab(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: t === tab }}
              >
                <Text style={[styles.tabLabel, t === tab && styles.tabLabelSelected]}>
                  {TAB_LABELS[t]}
                </Text>
              </Pressable>
            ))}
          </View>
          {children[tab].length >= MIN_TO_SEARCH && (
            <View style={styles.search}>
              <Icon name="magnify" color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder={SEARCH_LABELS[tab]}
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={SEARCH_LABELS[tab]}
                autoCorrect={false}
                returnKeyType="search"
              />
              {query !== '' && (
                <Pressable
                  style={styles.clear}
                  onPress={() => setQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Borrar búsqueda"
                >
                  <Icon name="close-circle" size={20} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
          )}
          <FlatList
            // Otra lista por búsqueda: así los resultados se ven siempre desde el principio
            key={`${tab}/${query}`}
            style={styles.list}
            data={shown}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.empty}>Sin resultados para «{query.trim()}»</Text>
            }
            extraData={statuses}
            keyExtractor={(child) => child.id}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <View style={styles.titles}>
                  <Text style={styles.rowName}>{item.name}</Text>
                  {item.detail && tab === 'cities' && (
                    <Text style={styles.detail}>{item.detail}</Text>
                  )}
                </View>
                {STATUSES.map((s) => (
                  <StatusButton
                    key={s}
                    status={s}
                    current={statuses[item.id]}
                    placeName={item.name}
                    onChange={(next) => setStatus(item.id, next)}
                  />
                ))}
              </View>
            )}
          />
        </>
      )}
    </BottomSheet>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 16 },
    flag: { fontSize: 34 },
    titles: { flex: 1 },
    name: { fontSize: 22, fontWeight: '700', color: colors.text },
    detail: { fontSize: 14, color: colors.textMuted },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    mainButton: {
      flex: 1,
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderRadius: 26,
      backgroundColor: colors.raised,
    },
    mainLabel: { fontSize: 17, fontWeight: '600' },
    roundButton: {
      width: 46,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 23,
      backgroundColor: colors.raised,
    },
    hint: { marginTop: 10, fontSize: 13, color: colors.textMuted },
    tabs: { flexDirection: 'row', marginTop: 12, marginBottom: 4 },
    tab: {
      flex: 1,
      minHeight: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderBottomWidth: 3,
      borderBottomColor: colors.track,
    },
    tabSelected: { borderBottomColor: colors.accent },
    tabLabel: { fontSize: 16, color: colors.textMuted },
    tabLabelSelected: { fontWeight: '600', color: colors.accent },
    search: {
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
      marginBottom: 4,
      paddingLeft: 12,
      borderRadius: 12,
      backgroundColor: colors.raised,
    },
    searchInput: { flex: 1, height: 48, fontSize: 16, color: colors.text },
    clear: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
    empty: { padding: 24, textAlign: 'center', fontSize: 15, color: colors.textMuted },
    list: { flexShrink: 1 },
    row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowName: { fontSize: 16, color: colors.text },
  }),
);
