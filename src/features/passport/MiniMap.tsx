import { memo, useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';

import { MINI_MAP, pathsByStatus } from '@/features/passport/worldPaths';
import type { CountryStatus } from '@/store/countryStatus';
import { useTheme } from '@/theme/useTheme';

const STATUSES: CountryStatus[] = ['wantToVisit', 'visited', 'lived'];

/** Mapa del mundo en pequeño. `statuses` son los estados efectivos de los países. */
export const MiniMap = memo(function MiniMap({
  statuses,
}: {
  statuses: Record<string, CountryStatus>;
}) {
  const { colors } = useTheme();
  const paths = useMemo(() => pathsByStatus(statuses), [statuses]);
  // El contorno, del color del fondo, separa los países entre sí
  return (
    <Svg
      width="100%"
      style={{ aspectRatio: MINI_MAP.width / MINI_MAP.height }}
      viewBox={`0 0 ${MINI_MAP.width} ${MINI_MAP.height}`}
      accessibilityLabel="Mapa del mundo con tus países"
    >
      <Path d={paths.none} fill={colors.miniLand} stroke={colors.background} strokeWidth={1} />
      {STATUSES.map(
        (status) =>
          paths[status] && (
            <Path
              key={status}
              d={paths[status]}
              fill={colors[status]}
              stroke={colors.background}
              strokeWidth={0.6}
            />
          ),
      )}
    </Svg>
  );
});
