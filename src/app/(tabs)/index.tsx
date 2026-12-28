import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { MODE_INFO, MapPanel } from '@/features/map/MapPanel';
import { WorldMap } from '@/features/map/WorldMap';
import { PlaceSheet } from '@/features/places/PlaceSheet';
import { usePreferences } from '@/store/preferences';
import { makeStyles, useTheme } from '@/theme/useTheme';

export default function MapScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mapMode } = usePreferences();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  const closePlace = useCallback(() => setSelectedId(null), []);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const handleSelect = (id: string | null) => {
    setPanelOpen(false);
    setSelectedId(id);
  };

  return (
    <View style={styles.container}>
      <WorldMap selectedId={selectedId} onSelect={handleSelect} />
      {!selectedId && !panelOpen && (
        <>
          <Pressable
            style={[styles.settingsButton, { top: insets.top + 12 }]}
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Configuración"
          >
            <Icon name="cog-outline" color={colors.text} />
          </Pressable>
          <Pressable
            style={styles.modeButton}
            onPress={() => setPanelOpen(true)}
            accessibilityRole="button"
            accessibilityHint="Cambia la vista, el filtro y el tema del mapa"
          >
            <Icon name={MODE_INFO[mapMode].icon} size={26} color={colors.text} />
            <Text style={styles.modeLabel}>{MODE_INFO[mapMode].label}</Text>
          </Pressable>
          <Pressable
            style={styles.addButton}
            onPress={() => router.push('/places')}
            accessibilityRole="button"
            accessibilityLabel="Añadir lugar"
          >
            <Icon name="plus" size={32} color={colors.onAccent} />
          </Pressable>
        </>
      )}
      {selectedId && <PlaceSheet key={selectedId} placeId={selectedId} onClose={closePlace} />}
      {panelOpen && <MapPanel onClose={closePanel} />}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, overflow: 'hidden', backgroundColor: colors.ocean },
    settingsButton: {
      position: 'absolute',
      left: 16,
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 24,
      backgroundColor: colors.surface,
      elevation: 4,
    },
    modeButton: {
      position: 'absolute',
      left: 16,
      bottom: 16,
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 20,
      borderRadius: 28,
      backgroundColor: colors.surface,
      elevation: 4,
    },
    modeLabel: { fontSize: 17, fontWeight: '600', color: colors.text },
    addButton: {
      position: 'absolute',
      right: 16,
      bottom: 16,
      width: 60,
      height: 60,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 30,
      backgroundColor: colors.accent,
      elevation: 4,
    },
  }),
);
