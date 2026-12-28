import { useRouter } from 'expo-router';
import { type ComponentRef, type ReactNode, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { COUNTRIES } from '@/data/places';
import { MiniMap } from '@/features/passport/MiniMap';
import { shareImage } from '@/features/passport/shareImage';
import { COUNTING_INFO } from '@/features/stats/counting';
import { computeStats, percentText, type Progress } from '@/features/stats/computeStats';
import { effectiveStatuses, wasThere } from '@/store/derivedStatus';
import { usePreferences } from '@/store/preferences';
import { useTravelStatuses } from '@/store/trips';
import { makeStyles, useTheme } from '@/theme/useTheme';

const COUNTRIES_SHOWN = 3;
const REGIONS_SHOWN = 5;

function Meter({ done, total, large }: { done: number; total: number; large?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.track, large && styles.trackLarge]}>
      {done > 0 && <View style={[styles.fill, { width: `${(done / total) * 100}%` }]} />}
    </View>
  );
}

function ProgressRow({ label, done, total }: Omit<Progress, 'id'>) {
  const styles = useStyles();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${done} de ${total}`}>
      <Text style={styles.rowLabel} numberOfLines={2}>
        {label}
      </Text>
      <View style={styles.rowMeter}>
        <Meter done={done} total={total} />
      </View>
      <Text style={styles.rowValue}>
        {done}/{total}
      </Text>
      <Text style={styles.rowPercent}>{percentText(done, total)}%</Text>
    </View>
  );
}

interface CardProps {
  title: string;
  subtitle?: string;
  /** Si existe, toda la tarjeta se puede pulsar. */
  onPress?: () => void;
  children: ReactNode;
}

function Card({ title, subtitle, onPress, children }: CardProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
      disabled={!onPress}
      accessible={onPress !== undefined}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={styles.cardHeader}>
        <View style={styles.cardTitles}>
          <Text style={styles.cardTitle}>{title}</Text>
          {subtitle && <Text style={styles.muted}>{subtitle}</Text>}
        </View>
        {onPress && <Icon name="chevron-right" color={colors.textMuted} />}
      </View>
      {children}
    </Pressable>
  );
}

export default function PassportScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const shareRef = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);
  const [allRegions, setAllRegions] = useState(false);

  const { counting, continents } = usePreferences();
  const statuses = useTravelStatuses();
  const stats = useMemo(
    () => computeStats(statuses, { counting, continents }),
    [statuses, counting, continents],
  );
  const countryStatuses = useMemo(() => effectiveStatuses(statuses), [statuses]);
  const myCountries = COUNTRIES.filter((c) => wasThere(countryStatuses[c.id]));
  const { done, total } = stats.countries;

  const share = async () => {
    setSharing(true);
    await shareImage(shareRef);
    setSharing(false);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.title}>Pasaporte</Text>
        <Pressable
          style={styles.shareButton}
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="Configuración"
        >
          <Icon name="cog-outline" color={colors.text} />
        </Pressable>
        <Pressable
          style={styles.shareButton}
          onPress={share}
          disabled={sharing}
          accessibilityRole="button"
          accessibilityLabel="Compartir"
        >
          <Icon name="export-variant" color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Esto es lo que sale en la imagen compartida */}
        <View ref={shareRef} collapsable={false} style={styles.shareArea}>
          <MiniMap statuses={countryStatuses} />
          <Card title="En total">
            <View style={styles.totals}>
              <View style={styles.total} accessible>
                <Text style={styles.big}>
                  {done}
                  <Text style={styles.bigDetail}> / {total}</Text>
                </Text>
                <Text style={styles.muted}>países</Text>
              </View>
              <View style={styles.total} accessible>
                <Text style={styles.big}>
                  {percentText(done, total)}
                  <Text style={styles.bigDetail}> %</Text>
                </Text>
                <Text style={styles.muted}>del mundo</Text>
              </View>
            </View>
            <Meter done={done} total={total} large />
            <Text style={[styles.muted, styles.centered]}>
              {COUNTING_INFO[counting].description}
            </Text>
          </Card>
        </View>

        <Card
          title="Mis países"
          subtitle="y territorios"
          onPress={() => router.push({ pathname: '/places', params: { filter: 'visited' } })}
        >
          {myCountries.length === 0 && (
            <Text style={styles.muted}>Marca un país en el mapa para que aparezca aquí.</Text>
          )}
          {myCountries.slice(0, COUNTRIES_SHOWN).map((country) => (
            <View key={country.id} style={styles.country}>
              <Text style={styles.flag}>{country.flag ?? '🏳️'}</Text>
              <Text style={styles.countryName}>{country.name}</Text>
            </View>
          ))}
          {myCountries.length > COUNTRIES_SHOWN && (
            <Text style={styles.muted}>+ {myCountries.length - COUNTRIES_SHOWN} más</Text>
          )}
        </Card>

        <View style={styles.tiles}>
          {[
            { label: 'Ciudades', value: stats.cities },
            { label: 'He vivido', value: stats.lived },
            { label: 'Quiero ir', value: stats.wantToVisit },
            { label: 'Territorios', value: stats.territories },
          ].map(({ label, value }) => (
            <View key={label} style={styles.tile} accessible>
              <Text style={styles.tileValue}>{value}</Text>
              <Text style={styles.muted}>{label}</Text>
            </View>
          ))}
        </View>

        <Card title="Mis continentes">
          {stats.continents.map(({ id, ...row }) => (
            <ProgressRow key={id} {...row} />
          ))}
        </Card>

        <Card title="Mis regiones">
          {stats.regions.length === 0 && (
            <Text style={styles.muted}>
              Marca regiones desde la ficha de un país para que aparezcan aquí.
            </Text>
          )}
          {stats.regions.slice(0, allRegions ? undefined : REGIONS_SHOWN).map(({ id, ...row }) => (
            <ProgressRow key={id} {...row} />
          ))}
          {stats.regions.length > REGIONS_SHOWN && (
            <Pressable
              style={styles.more}
              onPress={() => setAllRegions(!allRegions)}
              accessibilityRole="button"
            >
              <Text style={styles.moreLabel}>
                {allRegions ? 'Ver menos' : `Ver los ${stats.regions.length} países`}
              </Text>
            </Pressable>
          )}
        </Card>
        <Text style={[styles.muted, styles.centered, styles.credits]}>
          Mapas: Natural Earth. Ciudades: GeoNames (CC BY 4.0).
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 20,
      paddingTop: 12,
    },
    title: { flex: 1, fontSize: 28, fontWeight: '700', color: colors.text },
    shareButton: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 24,
      backgroundColor: colors.surface,
    },
    content: { paddingBottom: 32, gap: 16 },
    shareArea: { paddingVertical: 16, gap: 16, backgroundColor: colors.background },
    card: {
      marginHorizontal: 16,
      padding: 20,
      gap: 14,
      borderRadius: 20,
      backgroundColor: colors.surface,
    },
    pressed: { opacity: 0.7 },
    cardHeader: { flexDirection: 'row', alignItems: 'center' },
    cardTitles: { flex: 1 },
    cardTitle: { fontSize: 19, fontWeight: '700', color: colors.text },
    muted: { fontSize: 14, color: colors.textMuted },
    credits: { marginHorizontal: 16 },
    centered: { textAlign: 'center' },
    totals: { flexDirection: 'row' },
    total: { flex: 1, alignItems: 'center' },
    big: { fontSize: 48, lineHeight: 56, fontWeight: '800', color: colors.highlight },
    bigDetail: { fontSize: 24, fontWeight: '800' },
    country: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    flag: { fontSize: 24 },
    countryName: { flex: 1, fontSize: 17, color: colors.text },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 16 },
    tile: {
      flexGrow: 1,
      flexBasis: '45%',
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    tileValue: { fontSize: 24, fontWeight: '700', color: colors.text },
    row: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowLabel: { width: 112, fontSize: 15, color: colors.text },
    rowMeter: { flex: 1 },
    rowValue: {
      minWidth: 46,
      textAlign: 'right',
      fontSize: 14,
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    rowPercent: {
      minWidth: 42,
      textAlign: 'right',
      fontSize: 14,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    track: { height: 14, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.track },
    trackLarge: { height: 24, borderRadius: 12 },
    fill: { height: '100%', minWidth: 4, borderRadius: 5, backgroundColor: colors.visited },
    more: { minHeight: 44, justifyContent: 'center' },
    moreLabel: { fontSize: 15, fontWeight: '600', color: colors.accent },
  }),
);
