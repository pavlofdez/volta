import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { findPlace } from '@/data/places';
import { DateField } from '@/features/trips/DateField';
import { PlacePicker } from '@/features/trips/PlacePicker';
import { type Trip, tripTitle } from '@/features/trips/trips';
import { daysInclusive, todayIso } from '@/lib/dates';
import { newTripId, useTrips } from '@/store/trips';
import { makeStyles, useTheme } from '@/theme/useTheme';

/** Crear un viaje o, con `id`, editarlo. */
export default function TripScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { trips, saveTrip, deleteTrip } = useTrips();
  const [existing] = useState(() => trips.find((trip) => trip.id === id));
  const [trip, setTrip] = useState<Trip>(
    () =>
      existing ?? {
        id: newTripId(),
        name: '',
        startDate: todayIso(),
        endDate: todayIso(),
        places: [],
      },
  );
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = (changes: Partial<Trip>) => setTrip((prev) => ({ ...prev, ...changes }));
  const togglePlace = useCallback(
    (placeId: string) =>
      setTrip((prev) => ({
        ...prev,
        places: prev.places.includes(placeId)
          ? prev.places.filter((p) => p !== placeId)
          : [...prev.places, placeId],
      })),
    [],
  );
  const closePicker = useCallback(() => setPicking(false), []);

  const runAndClose = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
      router.back();
    } catch (error) {
      console.error('[trip]', failure, error);
      Alert.alert(failure, 'Inténtalo de nuevo.');
      setBusy(false);
    }
  };
  const save = () =>
    runAndClose(() => saveTrip({ ...trip, name: trip.name.trim() }), 'No se pudo guardar el viaje');
  const confirmDelete = () =>
    Alert.alert('¿Borrar este viaje?', 'Sus lugares dejarán de contar por él.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: () => runAndClose(() => deleteTrip(trip.id), 'No se pudo borrar el viaje'),
      },
    ]);

  if (picking) {
    return (
      <SafeAreaView style={styles.container}>
        <PlacePicker selected={trip.places} onToggle={togglePlace} onClose={closePicker} />
      </SafeAreaView>
    );
  }

  const days = daysInclusive(trip.startDate, trip.endDate);
  const canSave = trip.places.length > 0 && !busy;
  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title={existing ? 'Editar viaje' : 'Nuevo viaje'}
        action={
          existing && (
            <Pressable
              style={styles.iconButton}
              onPress={confirmDelete}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Borrar viaje"
            >
              <Icon name="delete-outline" color={colors.text} />
            </Pressable>
          )
        }
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput
          style={styles.name}
          value={trip.name}
          onChangeText={(name) => update({ name })}
          placeholder={
            trip.places.length > 0 ? tripTitle({ ...trip, name: '' }) : 'Nombre (opcional)'
          }
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Nombre del viaje"
          maxLength={80}
        />
        <View style={styles.dates}>
          <DateField
            label="Salida"
            value={trip.startDate}
            onChange={(startDate) =>
              update({ startDate, endDate: startDate > trip.endDate ? startDate : trip.endDate })
            }
          />
          <DateField
            label="Vuelta"
            value={trip.endDate}
            minimum={trip.startDate}
            onChange={(endDate) =>
              update({ endDate: endDate < trip.startDate ? trip.startDate : endDate })
            }
          />
        </View>
        <Text style={styles.muted}>
          {days} {days === 1 ? 'día' : 'días'}
        </Text>

        <Text style={styles.section}>Lugares</Text>
        {trip.places.map((placeId) => {
          const place = findPlace(placeId);
          return (
            <View key={placeId} style={styles.place}>
              <View style={styles.placeText}>
                <Text style={styles.placeName}>
                  {place?.flag ? `${place.flag}  ` : ''}
                  {place?.name ?? placeId}
                </Text>
                {place?.detail && <Text style={styles.muted}>{place.detail}</Text>}
              </View>
              <Pressable
                style={styles.iconButton}
                onPress={() => togglePlace(placeId)}
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${place?.name ?? placeId}`}
              >
                <Icon name="close" color={colors.textMuted} />
              </Pressable>
            </View>
          );
        })}
        <Pressable
          style={styles.addPlace}
          onPress={() => setPicking(true)}
          accessibilityRole="button"
        >
          <Icon name="plus" color={colors.accent} />
          <Text style={styles.addPlaceLabel}>Añadir países o ciudades</Text>
        </Pressable>
      </ScrollView>
      <Pressable
        style={[styles.save, !canSave && styles.disabled]}
        onPress={save}
        disabled={!canSave}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
      >
        <Text style={styles.saveLabel}>Guardar viaje</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, gap: 12 },
    name: {
      height: 56,
      paddingHorizontal: 14,
      borderRadius: 12,
      fontSize: 18,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    dates: { flexDirection: 'row', gap: 12 },
    muted: { fontSize: 14, color: colors.textMuted },
    section: { marginTop: 12, fontSize: 19, fontWeight: '700', color: colors.text },
    place: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 14,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    placeText: { flex: 1, paddingVertical: 8 },
    placeName: { fontSize: 16, color: colors.text },
    iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    addPlace: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
    addPlaceLabel: { fontSize: 16, fontWeight: '600', color: colors.accent },
    save: {
      height: 56,
      alignItems: 'center',
      justifyContent: 'center',
      margin: 16,
      borderRadius: 28,
      backgroundColor: colors.accent,
    },
    disabled: { opacity: 0.4 },
    saveLabel: { fontSize: 17, fontWeight: '600', color: colors.onAccent },
  }),
);
