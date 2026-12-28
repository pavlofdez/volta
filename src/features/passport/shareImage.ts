import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import { Alert, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/** Convierte una vista en imagen y abre el menú de compartir del móvil. */
export async function shareImage(view: RefObject<ComponentRef<typeof View> | null>): Promise<void> {
  try {
    const uri = await captureRef(view, { format: 'png', quality: 1 });
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Compartir mi pasaporte' });
  } catch (error) {
    console.error('[share] fallo al compartir', error);
    Alert.alert('No se pudo compartir', 'Inténtalo de nuevo.');
  }
}
