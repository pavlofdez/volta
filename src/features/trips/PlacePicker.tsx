import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { searchPlaces } from '@/data/places';
import { makeStyles, useTheme } from '@/theme/useTheme';

interface Props {
  selected: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
}

/** Buscador para añadir o quitar los lugares de un viaje. */
export function PlacePicker({ selected, onToggle, onClose }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const places = useMemo(() => searchPlaces(query), [query]);

  // Atrás vuelve al viaje, no lo cierra
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true;
      });
      return () => subscription.remove();
    }, [onClose]),
  );

  return (
    <>
      <ScreenHeader
        title="Lugares del viaje"
        onBack={onClose}
        action={
          <Pressable
            style={styles.done}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Listo"
          >
            <Icon name="check" color={colors.accent} />
          </Pressable>
        }
      />
      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar país, región o ciudad"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Buscar país, región o ciudad"
        autoCorrect={false}
        autoFocus
        returnKeyType="search"
      />
      <FlatList
        data={places}
        extraData={selected}
        keyExtractor={(place) => place.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={styles.empty}>Sin resultados</Text>}
        renderItem={({ item }) => {
          const isSelected = selected.includes(item.id);
          return (
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              onPress={() => onToggle(item.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
            >
              <View style={styles.rowText}>
                <Text style={styles.name}>
                  {item.flag ? `${item.flag}  ` : ''}
                  {item.name}
                </Text>
                {item.detail && <Text style={styles.detail}>{item.detail}</Text>}
              </View>
              <Icon
                name={isSelected ? 'check-circle' : 'plus-circle-outline'}
                color={isSelected ? colors.accent : colors.textMuted}
              />
            </Pressable>
          );
        }}
      />
    </>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    done: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    search: {
      height: 48,
      marginHorizontal: 16,
      marginBottom: 8,
      paddingHorizontal: 14,
      borderRadius: 12,
      fontSize: 16,
      color: colors.text,
      backgroundColor: colors.raised,
    },
    row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 },
    pressed: { backgroundColor: colors.raised },
    rowText: { flex: 1, paddingVertical: 8 },
    name: { fontSize: 16, color: colors.text },
    detail: { fontSize: 13, color: colors.textMuted },
    empty: { padding: 32, textAlign: 'center', fontSize: 15, color: colors.textMuted },
  }),
);
