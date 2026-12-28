import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ThemePicker } from '@/components/ThemePicker';
import { findPlace } from '@/data/places';
import { useBackup } from '@/features/settings/useBackup';
import {
  CONTINENTS,
  continentOf,
  countedCountries,
  COUNTING_INFO,
  COUNTINGS,
  TWO_CONTINENTS,
} from '@/features/stats/counting';
import { hostOf } from '@/features/sync/server';
import { formatSize } from '@/features/updates/releases';
import { useAccount } from '@/store/account';
import { usePreferences } from '@/store/preferences';
import { type UpdateState, useUpdates } from '@/store/updates';
import { makeStyles, useTheme } from '@/theme/useTheme';

const CONTINENT_LABELS = Object.fromEntries(CONTINENTS);

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

interface ActionProps {
  icon: IconName;
  label: string;
  description: string;
  disabled: boolean;
  onPress: () => void;
}

function Action({ icon, label, description, disabled, onPress }: ActionProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dimmed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Icon name={icon} color={colors.text} />
      <View style={styles.rowText}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.muted}>{description}</Text>
      </View>
      <Icon name="chevron-right" color={colors.textMuted} />
    </Pressable>
  );
}

function updateText(state: UpdateState, version: string): { label: string; description: string } {
  switch (state.step) {
    case 'idle':
      return { label: 'Buscar actualizaciones', description: `Tienes la versión ${version}` };
    case 'checking':
      return { label: 'Buscando actualizaciones…', description: `Tienes la versión ${version}` };
    case 'latest':
      return { label: 'Volta está al día', description: `Tienes la versión ${version}` };
    case 'checkFailed':
      return {
        label: 'Buscar actualizaciones',
        description: 'No se pudo comprobar. Mira la conexión y vuelve a intentarlo.',
      };
    case 'available':
      return {
        label: `Actualizar a la versión ${state.release.version}`,
        description: `Se descargan ${formatSize(state.release.size)}. Tus datos se conservan.`,
      };
    case 'downloading':
      return {
        label: `Descargando la versión ${state.release.version}…`,
        description: `${Math.round(state.progress * 100)} % de ${formatSize(state.release.size)}`,
      };
    case 'ready':
      return {
        label: `Instalar la versión ${state.release.version}`,
        description: 'Ya está descargada. Android te pedirá confirmación.',
      };
    case 'downloadFailed':
      return {
        label: `Actualizar a la versión ${state.release.version}`,
        description: 'No se pudo descargar o abrir. Vuelve a intentarlo.',
      };
  }
}

function UpdatesSection() {
  const { supported, version, state, advance } = useUpdates();
  if (!supported) return null;
  return (
    <Section title="Actualizaciones">
      <Action
        icon="cellphone-arrow-down"
        {...updateText(state, version)}
        disabled={state.step === 'checking' || state.step === 'downloading'}
        onPress={advance}
      />
    </Section>
  );
}

function CountingSection() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { counting, update } = usePreferences();
  return (
    <Section title="Recuento de países">
      {COUNTINGS.map((option) => {
        const selected = option === counting;
        const { label, description } = COUNTING_INFO[option];
        return (
          <Pressable
            key={option}
            style={styles.row}
            onPress={() => update({ counting: option })}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
          >
            <Icon
              name={selected ? 'radiobox-marked' : 'radiobox-blank'}
              color={selected ? colors.accent : colors.textMuted}
            />
            <View style={styles.rowText}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.muted}>{description}</Text>
            </View>
            <Text style={styles.count}>{countedCountries(option).length}</Text>
          </Pressable>
        );
      })}
    </Section>
  );
}

function ContinentsSection() {
  const styles = useStyles();
  const { counting, continents, update } = usePreferences();
  return (
    <Section title="Países en dos continentes">
      <Text style={styles.muted}>Elige en cuál se cuenta cada uno.</Text>
      {Object.entries(TWO_CONTINENTS).map(([id, options]) => {
        const name = findPlace(id)?.name ?? id;
        const current = continentOf(id, { counting, continents });
        return (
          <View key={id} style={styles.continentRow}>
            <Text style={[styles.label, styles.rowText]}>{name}</Text>
            <View style={styles.segments}>
              {options.map((continent) => (
                <Pressable
                  key={continent}
                  style={[styles.segment, continent === current && styles.segmentSelected]}
                  onPress={() => update({ continents: { ...continents, [id]: continent } })}
                  accessibilityRole="radio"
                  accessibilityLabel={`${name}: ${CONTINENT_LABELS[continent]}`}
                  accessibilityState={{ checked: continent === current }}
                >
                  <Text
                    style={[
                      styles.segmentLabel,
                      continent === current && styles.segmentLabelSelected,
                    ]}
                  >
                    {CONTINENT_LABELS[continent]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </Section>
  );
}

export default function SettingsScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { session } = useAccount();
  const { version } = useUpdates();
  const { busy, exportBackup, importBackup } = useBackup();
  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Configuración" />
      <ScrollView contentContainerStyle={styles.content}>
        <Section title="Tus datos">
          <Action
            icon="server-network"
            label="Servidor y cuenta"
            description={
              session
                ? `${session.username} en ${hostOf(session.url)}`
                : 'Opcional: tus datos también fuera del móvil'
            }
            disabled={false}
            onPress={() => router.push('/account')}
          />
          <Action
            icon="tray-arrow-up"
            label="Exportar copia de seguridad"
            description="Guárdala fuera del móvil: si desinstalas la app, se borra todo"
            disabled={busy}
            onPress={exportBackup}
          />
          <Action
            icon="tray-arrow-down"
            label="Cargar copia de seguridad"
            description="Sustituye lo que haya en la app"
            disabled={busy}
            onPress={importBackup}
          />
        </Section>
        <UpdatesSection />
        <Section title="Apariencia">
          <ThemePicker />
        </Section>
        <CountingSection />
        <ContinentsSection />
        <Text style={styles.about}>
          Volta {version}
          {'\n'}Mapas: Natural Earth. Ciudades: GeoNames (CC BY 4.0).
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 32, gap: 24 },
    section: { gap: 10 },
    sectionTitle: { marginLeft: 4, fontSize: 19, fontWeight: '700', color: colors.text },
    card: { padding: 16, gap: 8, borderRadius: 20, backgroundColor: colors.surface },
    row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14 },
    dimmed: { opacity: 0.5 },
    rowText: { flex: 1 },
    label: { fontSize: 16, color: colors.text },
    muted: { fontSize: 14, color: colors.textMuted },
    count: { fontSize: 16, fontWeight: '600', color: colors.text },
    continentRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
    segments: {
      flexDirection: 'row',
      padding: 3,
      borderRadius: 12,
      backgroundColor: colors.track,
    },
    segment: {
      minWidth: 76,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderRadius: 10,
    },
    segmentSelected: { backgroundColor: colors.accent },
    segmentLabel: { fontSize: 14, color: colors.text },
    segmentLabelSelected: { fontWeight: '600', color: colors.onAccent },
    about: { textAlign: 'center', fontSize: 13, lineHeight: 20, color: colors.textMuted },
  }),
);
