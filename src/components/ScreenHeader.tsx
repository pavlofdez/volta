import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { makeStyles, useTheme } from '@/theme/useTheme';

interface Props {
  title: string;
  /** Por defecto vuelve a la pantalla anterior. */
  onBack?: () => void;
  /** Botón de la derecha. */
  action?: ReactNode;
}

/** Cabecera de las pantallas que se abren encima de las pestañas. */
export function ScreenHeader({ title, onBack, action }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={styles.header}>
      <Pressable
        style={styles.side}
        onPress={onBack ?? (() => router.back())}
        accessibilityRole="button"
        accessibilityLabel="Volver"
      >
        <Icon name="arrow-left" color={colors.text} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.side}>{action}</View>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    header: { height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
    side: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    title: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '700', color: colors.text },
  }),
);
