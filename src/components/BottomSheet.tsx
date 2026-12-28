import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';

import { makeStyles } from '@/theme/useTheme';

const HIDDEN_OFFSET = 400;
const DISMISS_DISTANCE = 80;

interface Props {
  /** Se arrastra junto con el tirador: título, botones de cabecera... */
  header: ReactNode;
  children?: ReactNode;
  onClose: () => void;
  /** Botón atrás de Android. Por defecto cierra el panel. */
  onBack?: () => void;
}

/** Panel inferior. Se cierra deslizando la cabecera hacia abajo o con el botón atrás. */
export function BottomSheet({ header, children, onClose, onBack = onClose }: Props) {
  const styles = useStyles();
  const [translateY] = useState(() => new Animated.Value(HIDDEN_OFFSET));

  useEffect(() => {
    Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: true }).start();
  }, [translateY]);

  // Con el teclado abierto ocupa todo el hueco que queda, para que lo que se escribe no salte de
  // sitio según cuántos resultados haya
  const [typing, setTyping] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener('keyboardDidShow', () => setTyping(true)),
      Keyboard.addListener('keyboardDidHide', () => setTyping(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack();
        return true;
      });
      return () => subscription.remove();
    }, [onBack]),
  );

  const pan = useMemo(() => {
    const settle = () =>
      Animated.spring(translateY, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 6 && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => translateY.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) =>
        dy > DISMISS_DISTANCE || vy > 0.8 ? onClose() : settle(),
      onPanResponderTerminate: settle,
    });
  }, [onClose, translateY]);

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        style={[styles.sheet, typing && styles.sheetTyping, { transform: [{ translateY }] }]}
      >
        <View {...pan.panHandlers}>
          <View style={styles.handle} />
          {header}
        </View>
        {children}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    overlay: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
    sheetTyping: { height: '90%', maxHeight: '90%' },
    sheet: {
      maxHeight: '60%',
      paddingHorizontal: 20,
      paddingBottom: 20,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: colors.surface,
      elevation: 12,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: -2 },
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 5,
      marginTop: 10,
      marginBottom: 14,
      borderRadius: 3,
      backgroundColor: colors.raised,
    },
  }),
);
