import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { makeStyles, useTheme } from '@/theme/useTheme';

interface Props {
  icon: IconName;
  title: string;
  description: string;
}

/** Pantalla de una sección que todavía no existe. */
export function ComingSoon({ icon, title, description }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <Icon name={icon} size={56} color={colors.textMuted} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      <Text style={styles.soon}>Próximamente</Text>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      padding: 32,
      backgroundColor: colors.background,
    },
    title: { fontSize: 24, fontWeight: '700', color: colors.text },
    description: { fontSize: 16, textAlign: 'center', color: colors.textMuted },
    soon: { marginTop: 8, fontSize: 15, fontWeight: '600', color: colors.accent },
  }),
);
