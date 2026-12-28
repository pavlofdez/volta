import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert } from 'react-native';

import {
  type Backup,
  BackupError,
  describeBackup,
  parseBackup,
  restoreBackup,
  serializeBackup,
} from '@/features/settings/backup';
import { todayIso } from '@/lib/dates';
import { useCountryStatuses, useReloadCountryStatuses } from '@/store/countryStatus';
import { usePreferences } from '@/store/preferences';
import { useTrips } from '@/store/trips';

/** Exportar y cargar copias de seguridad, con sus avisos. */
export function useBackup() {
  const db = useSQLiteContext();
  const statuses = useCountryStatuses();
  const reloadStatuses = useReloadCountryStatuses();
  const { trips, reloadTrips } = useTrips();
  const { update, restore: restorePreferences, ...preferences } = usePreferences();
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error('[backup]', failure, error);
      Alert.alert(failure, error instanceof BackupError ? error.message : 'Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const exportBackup = () =>
    run(async () => {
      const today = todayIso();
      const file = new File(Paths.cache, `volta-${today}.json`);
      file.create({ overwrite: true });
      await file.write(serializeBackup({ statuses, trips, preferences }, today));
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: 'Guardar copia de seguridad',
      });
    }, 'No se pudo exportar la copia');

  const replaceWith = (backup: Backup) =>
    run(async () => {
      await restoreBackup(db, backup);
      await Promise.all([reloadStatuses(), reloadTrips()]);
      restorePreferences(backup.preferences);
      Alert.alert('Copia cargada', `Has recuperado ${describeBackup(backup)}.`);
    }, 'No se pudo cargar la copia');

  const importBackup = () =>
    run(async () => {
      // Sin filtrar por tipo: muchos móviles no reconocen los .json y no dejarían elegirlos
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (picked.canceled) return;
      const backup = parseBackup(await new File(picked.assets[0].uri).text());
      Alert.alert(
        '¿Sustituir tus datos?',
        `La copia tiene ${describeBackup(backup)}. Reemplazará lo que hay ahora en la app: ${describeBackup({ statuses, trips })}.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Sustituir', style: 'destructive', onPress: () => replaceWith(backup) },
        ],
      );
    }, 'No se pudo cargar la copia');

  return { busy, exportBackup, importBackup };
}
