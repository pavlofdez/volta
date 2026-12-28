import { memo } from 'react';
import Svg, { Circle, Defs, Path, Text as SvgText, TextPath } from 'react-native-svg';

import { STAMP_SIZE, stampDesign } from '@/features/trips/stampDesign';
import { formatDate } from '@/lib/dates';

interface Props {
  countryId: string;
  size: number;
  /** Fecha de la primera visita. */
  date?: string;
}

/** Sello de un país. Decorativo: el nombre accesible va en quien lo contiene. */
export const Stamp = memo(function Stamp({ countryId, size, date }: Props) {
  const { color, frame, silhouette, top, bottom } = stampDesign(countryId);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${STAMP_SIZE} ${STAMP_SIZE}`} accessible={false}>
      <Defs>
        <Path id="top" d="M33 100A67 67 0 0 1 167 100" />
        <Path id="bottom" d="M23 100A77 77 0 0 0 177 100" />
      </Defs>
      <Path d={frame} fill="none" stroke={color} strokeWidth={4} />
      <Circle cx={100} cy={100} r={84} fill="none" stroke={color} strokeWidth={1.5} />
      <Circle cx={100} cy={100} r={60} fill="none" stroke={color} strokeWidth={1.5} />
      <Path d={silhouette} fill={color} fillRule="evenodd" fillOpacity={0.85} />
      <Circle cx={28} cy={100} r={3} fill={color} />
      <Circle cx={172} cy={100} r={3} fill={color} />
      <SvgText fill={color} fontSize={top.fontSize} fontWeight="bold" textAnchor="middle">
        <TextPath href="#top" startOffset="50%">
          {top.text}
        </TextPath>
      </SvgText>
      {bottom && (
        <SvgText fill={color} fontSize={bottom.fontSize} fontWeight="bold" textAnchor="middle">
          <TextPath href="#bottom" startOffset="50%">
            {bottom.text}
          </TextPath>
        </SvgText>
      )}
      {date && (
        <SvgText x={100} y={146} fill={color} fontSize={11} fontWeight="bold" textAnchor="middle">
          {formatDate(date).toUpperCase()}
        </SvgText>
      )}
    </Svg>
  );
});
