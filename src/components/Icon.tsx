import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import type { ComponentProps } from 'react';

import type { CountryStatus } from '@/store/countryStatus';

export type IconName = ComponentProps<typeof MaterialDesignIcons>['name'];

export const STATUS_ICONS: Record<CountryStatus, IconName> = {
  visited: 'flag-outline',
  wantToVisit: 'heart-outline',
  lived: 'home-outline',
};

/** Icono decorativo: la etiqueta accesible va en el botón que lo contiene. */
export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: string }) {
  return <MaterialDesignIcons name={name} size={size} color={color} accessible={false} />;
}
