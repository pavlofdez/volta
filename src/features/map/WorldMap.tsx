import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  type LngLat,
  type LngLatBounds,
  type MapRef,
  type PressEvent,
  type StyleSpecification,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import type { FeatureCollection, Point } from 'geojson';
import { memo, useMemo, useRef, useState } from 'react';
import { type NativeSyntheticEvent, StyleSheet, useWindowDimensions, View } from 'react-native';

import { type City, findCity, isCityId } from '@/data/cities';
import catalog from '@/data/generated/catalog.json';
import { countryHighLoaders, loadCountriesLow, regionLoaders } from '@/data/generated/geoIndex';
import { findCityNear, visibleCities } from '@/features/map/cityMarkers';
import {
  findPlaceIdAt,
  findVisibleCountryIds,
  hasRegions,
  placeFeature,
  ZOOM_DETAIL_THRESHOLD,
  ZOOM_REGIONS_THRESHOLD,
} from '@/features/map/lod';
import type { CountryStatus } from '@/store/countryStatus';
import { countryOfRegion, effectiveStatuses } from '@/store/derivedStatus';
import { usePreferences } from '@/store/preferences';
import { useTravelStatuses } from '@/store/trips';
import { mix } from '@/theme/color';
import type { Palette } from '@/theme/themes';
import { useTheme } from '@/theme/useTheme';

type FillLayer = Extract<StyleSpecification['layers'][number], { type: 'fill' }>;
type LineLayer = Extract<StyleSpecification['layers'][number], { type: 'line' }>;
type SymbolLayer = Extract<StyleSpecification['layers'][number], { type: 'symbol' }>;
type CircleLayer = Extract<StyleSpecification['layers'][number], { type: 'circle' }>;
type FillColor = NonNullable<NonNullable<FillLayer['paint']>['fill-color']>;

// Capas invisibles que fijan el orden de dibujo. Los países en detalle se montan y desmontan al
// mover el mapa, así que sin ellas el orden dependería de cuál se montó antes.
// océano < países (baja) < relleno en detalle < relleno de regiones < fronteras de regiones
// < fronteras de países < lugar seleccionado < ciudades < nombres
const anchor = (id: string) =>
  ({ id, type: 'background', layout: { visibility: 'none' } }) as const;

// Sin teselas ni servidores externos: el mapa funciona sin conexión. Las fuentes de los nombres
// van dentro de la app (plugins/withMapGlyphs.js). Los colores no están aquí, sino en capas
// normales, para que cambiar de tema no obligue a recargar el mapa entero.
const BASE_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'asset://glyphs/{fontstack}/{range}.pbf',
  sources: {},
  layers: [
    anchor('above-ocean'),
    anchor('above-low'),
    anchor('above-detail'),
    anchor('above-region-fills'),
    anchor('above-regions'),
    anchor('above-borders'),
    anchor('above-selection'),
    anchor('above-cities'),
    anchor('above-labels'),
  ],
};

// El mismo trazo en la vista mundial y en detalle, para que el mapa no cambie de aspecto al hacer
// zoom. Solo se afina un poco con el mundo entero en pantalla, donde taparía los países pequeños.
const countryBorder = (colors: Palette): LineLayer['paint'] => ({
  'line-color': colors.border,
  'line-width': ['interpolate', ['linear'], ['zoom'], 0.5, 0.9, 3, 1.4],
});

const LABEL_LAYOUT: SymbolLayer['layout'] = {
  'text-field': ['get', 'name'],
  'text-font': ['NotoSansMedium'],
  'text-size': ['interpolate', ['linear'], ['zoom'], 1, 11, 5, 15],
  'text-max-width': 8,
  // Si dos nombres chocan, se queda el del lugar más importante (Italia antes que Mónaco)
  'symbol-sort-key': ['get', 'rank'],
};
const labelPaint = (colors: Palette): SymbolLayer['paint'] => ({
  'text-color': colors.mapLabel,
  'text-halo-color': colors.mapLabelHalo,
  'text-halo-width': 1.5,
});

type LabelCollection = FeatureCollection<Point, { id: string; name: string; rank: number }>;
type LabelledPlace = { id: string; name: string | null; label: number[]; labelRank?: number };
const labelsFor = (places: LabelledPlace[]): LabelCollection => ({
  type: 'FeatureCollection',
  features: places.flatMap(({ id, name, label, labelRank = 0 }) =>
    name
      ? [
          {
            type: 'Feature' as const,
            properties: { id, name, rank: labelRank },
            geometry: { type: 'Point' as const, coordinates: label },
          },
        ]
      : [],
  ),
});
const COUNTRY_LABELS = labelsFor(catalog.countries);
const regionCatalog = catalog.regions as Record<string, LabelledPlace[]>;

/**
 * Color de relleno según el id de cada feature. El estado va en la expresión y no en las
 * propiedades del GeoJSON: así marcar un lugar no obliga a reenviar las geometrías al mapa.
 */
function fillColorFor(
  statuses: Record<string, CountryStatus>,
  colors: Palette,
  fallback: string = colors.land,
): FillColor {
  const cases = Object.entries(statuses).flatMap(([id, status]) => [id, colors[status]]);
  // `match` necesita al menos un caso
  if (cases.length === 0) return fallback;
  return ['match', ['get', 'id'], ...cases, fallback] as unknown as FillColor;
}

interface Viewport {
  center: LngLat;
  zoom: number;
  bounds: LngLatBounds;
}

// Antes de que el mapa avise de su posición se ve el mundo entero
const WORLD_BOUNDS: LngLatBounds = [-180, -60, 180, 80];

const NO_LABELS = labelsFor([]);
const CITY_LABEL_LAYOUT: SymbolLayer['layout'] = {
  ...LABEL_LAYOUT,
  'text-size': 13,
  'text-anchor': 'top',
  'text-offset': [0, 0.5],
};

/** Las marcadas van primero para que ninguna otra les quite el sitio al nombre. */
const cityPoints = (cities: City[], statuses: Record<string, CountryStatus>): LabelCollection =>
  labelsFor(
    cities.map(({ id, name, point, priority }) => ({
      id,
      name,
      label: point,
      labelRank: statuses[id] ? -1e12 - priority : -priority,
    })),
  );

/** Regiones de un país. Las no marcadas llevan un tono suave del color del país, si lo tiene. */
const CountryRegions = memo(function CountryRegions({
  countryId,
  countryStatus,
  statuses,
  colors,
}: {
  countryId: string;
  colors: Palette;
  /** Estado marcado a mano en el país: solo ese se extiende a sus regiones. */
  countryStatus: CountryStatus | undefined;
  statuses: Record<string, CountryStatus>;
}) {
  const paint = useMemo(() => {
    const own = Object.entries(statuses).filter(([id]) => countryOfRegion(id) === countryId);
    const fallback = countryStatus ? mix(colors[countryStatus], colors.land, 0.45) : colors.land;
    return { 'fill-color': fillColorFor(Object.fromEntries(own), colors, fallback) };
  }, [countryId, countryStatus, statuses, colors]);

  return (
    <GeoJSONSource id={`regions-${countryId}`} data={regionLoaders[countryId]()} tolerance={0}>
      <Layer
        id={`regions-fill-${countryId}`}
        type="fill"
        beforeId="above-region-fills"
        paint={paint}
      />
      <Layer
        id={`regions-border-${countryId}`}
        type="line"
        beforeId="above-regions"
        layout={{ 'line-join': 'round' }}
        paint={{ 'line-color': colors.border, 'line-width': 0.7 }}
      />
    </GeoJSONSource>
  );
});

interface Props {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/**
 * Mapa mundial. Los países se colorean según su estado; al tocar uno se avisa con
 * `onSelect`. A partir de ZOOM_DETAIL_THRESHOLD, todos los países visibles se
 * dibujan en alta resolución (sustituyendo a su versión tosca, no encima de ella). En la vista
 * de regiones, a partir de ZOOM_REGIONS_THRESHOLD se ven y se tocan las regiones de cada país.
 */
export function WorldMap({ selectedId, onSelect }: Props) {
  const { colors } = useTheme();
  const { mapMode, hiddenStatuses } = usePreferences();
  const allStatuses = useTravelStatuses();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const [viewport, setViewport] = useState<Viewport | null>(null);

  const { detailIds, regionIds } = useMemo(() => {
    const visible =
      viewport && viewport.zoom >= ZOOM_DETAIL_THRESHOLD
        ? findVisibleCountryIds(viewport.bounds)
        : [];
    const showRegions =
      mapMode === 'regions' && viewport !== null && viewport.zoom >= ZOOM_REGIONS_THRESHOLD;
    return { detailIds: visible, regionIds: showRegions ? visible.filter(hasRegions) : [] };
  }, [viewport, mapMode]);

  // El filtro se aplica al final: un país heredado de una región visitada sigue siendo «visitado»
  const { marked, statuses, countryStatuses } = useMemo(() => {
    const visible = (all: Record<string, CountryStatus>) =>
      Object.fromEntries(Object.entries(all).filter(([, s]) => !hiddenStatuses.includes(s)));
    const effective = visible(effectiveStatuses(allStatuses));
    return {
      marked: visible(allStatuses),
      statuses: effective,
      countryStatuses: Object.fromEntries(
        Object.entries(effective).filter(([id]) => !isCityId(id) && !countryOfRegion(id)),
      ),
    };
  }, [allStatuses, hiddenStatuses]);
  const fillPaint = useMemo(
    () => ({ 'fill-color': fillColorFor(countryStatuses, colors) }),
    [countryStatuses, colors],
  );
  const borderPaint = useMemo(() => countryBorder(colors), [colors]);
  const labelStyle = useMemo(() => labelPaint(colors), [colors]);
  const regionLabels = useMemo(
    () => labelsFor(regionIds.flatMap((id) => regionCatalog[id])),
    [regionIds],
  );
  const cities = useMemo(
    () =>
      mapMode === 'cities'
        ? visibleCities(
            viewport?.bounds ?? WORLD_BOUNDS,
            viewport?.zoom ?? 1,
            Object.keys(marked).filter(isCityId),
          )
        : [],
    [mapMode, viewport, marked],
  );
  const cityData = useMemo(() => cityPoints(cities, marked), [cities, marked]);
  const cityPaint = useMemo((): CircleLayer['paint'] => {
    const own = Object.fromEntries(Object.entries(marked).filter(([id]) => isCityId(id)));
    return {
      'circle-color': fillColorFor(own, colors, colors.surface),
      'circle-radius': 5,
      'circle-stroke-color': colors.mapLabel,
      'circle-stroke-width': 1.5,
    };
  }, [marked, colors]);
  const selectedCity = selectedId ? findCity(selectedId) : undefined;
  // De cerca, los nombres de los países estorban a los de las ciudades
  const showCountryNames = mapMode !== 'cities' || (viewport?.zoom ?? 1) < ZOOM_DETAIL_THRESHOLD;
  const selected = selectedId ? placeFeature(selectedId, viewport?.zoom ?? 1) : undefined;

  // Solo al terminar el gesto, para no recalcular en cada frame
  const handleRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const { center, zoom, bounds } = event.nativeEvent;
    setViewport({ center, zoom, bounds });
  };

  // La ficha tapa la parte de abajo: si el lugar tocado queda detrás, se sube el mapa
  const revealAboveSheet = async (y: number) => {
    if (y < size.height * 0.4) return;
    const target = y - size.height * 0.25;
    try {
      const center = await mapRef.current?.unproject([size.width / 2, size.height / 2 + target]);
      if (center) cameraRef.current?.easeTo({ center, duration: 300 });
    } catch (error) {
      console.warn('[map] no se pudo centrar el lugar', error);
    }
  };

  const handlePress = (event: NativeSyntheticEvent<PressEvent>) => {
    const { lngLat, point } = event.nativeEvent;
    const zoom = viewport?.zoom ?? 1;
    const id =
      findCityNear(cities, lngLat, zoom)?.id ?? findPlaceIdAt(lngLat, zoom, detailIds, regionIds);
    onSelect(id);
    if (id) revealAboveSheet(point[1]);
  };

  return (
    <View style={styles.container} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      <Map
        ref={mapRef}
        style={styles.container}
        mapStyle={BASE_STYLE}
        attribution={false}
        logo={false}
        compass={false}
        touchPitch={false}
        touchRotate={false}
        onRegionDidChange={handleRegionDidChange}
        onPress={handlePress}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: [10, 30], zoom: 1 }}
          minZoom={0.5}
          maxZoom={9}
        />
        <Layer
          id="ocean"
          type="background"
          beforeId="above-ocean"
          paint={{ 'background-color': colors.ocean }}
        />
        <GeoJSONSource id="countries" data={loadCountriesLow()}>
          <Layer
            id="countries-fill"
            type="fill"
            beforeId="above-low"
            filter={['!', ['in', ['get', 'id'], ['literal', detailIds]]]}
            paint={fillPaint}
          />
          <Layer
            id="countries-border"
            type="line"
            beforeId="above-low"
            filter={['!', ['in', ['get', 'id'], ['literal', detailIds]]]}
            layout={{ 'line-join': 'round' }}
            paint={borderPaint}
          />
        </GeoJSONSource>
        {/* tolerance={0}: MapLibre simplifica cada feature por separado y abriría huecos entre
            fronteras que en nuestros datos coinciden exactamente. */}
        {detailIds.map((id) => (
          <GeoJSONSource key={id} id={`detail-${id}`} data={countryHighLoaders[id]()} tolerance={0}>
            <Layer id={`detail-fill-${id}`} type="fill" beforeId="above-detail" paint={fillPaint} />
            <Layer
              id={`detail-border-${id}`}
              type="line"
              afterId="above-regions"
              layout={{ 'line-join': 'round' }}
              paint={borderPaint}
            />
          </GeoJSONSource>
        ))}
        {regionIds.map((id) => (
          <CountryRegions
            key={id}
            countryId={id}
            countryStatus={marked[id]}
            statuses={statuses}
            colors={colors}
          />
        ))}
        {selected && (
          <GeoJSONSource id="selected" data={selected} tolerance={0}>
            <Layer
              id="selected-fill"
              type="fill"
              beforeId="above-selection"
              paint={{ 'fill-color': colors.background, 'fill-opacity': 0.35 }}
            />
            <Layer
              id="selected-border"
              type="line"
              beforeId="above-selection"
              layout={{ 'line-join': 'round' }}
              paint={{ 'line-color': colors.accent, 'line-width': 3 }}
            />
          </GeoJSONSource>
        )}
        <GeoJSONSource id="cities" data={cityData}>
          <Layer id="city-dots" type="circle" beforeId="above-cities" paint={cityPaint} />
          <Layer
            id="city-names"
            type="symbol"
            beforeId="above-labels"
            layout={CITY_LABEL_LAYOUT}
            paint={labelStyle}
          />
        </GeoJSONSource>
        {selectedCity && (
          <GeoJSONSource
            id="selected-city"
            data={{ type: 'Point', coordinates: selectedCity.point }}
          >
            <Layer
              id="selected-city-ring"
              type="circle"
              beforeId="above-cities"
              paint={{
                'circle-opacity': 0,
                'circle-radius': 11,
                'circle-stroke-color': colors.accent,
                'circle-stroke-width': 3,
              }}
            />
          </GeoJSONSource>
        )}
        <GeoJSONSource id="country-labels" data={showCountryNames ? COUNTRY_LABELS : NO_LABELS}>
          <Layer
            id="country-names"
            type="symbol"
            beforeId="above-labels"
            filter={['!', ['in', ['get', 'id'], ['literal', regionIds]]]}
            layout={LABEL_LAYOUT}
            paint={labelStyle}
          />
        </GeoJSONSource>
        <GeoJSONSource id="region-labels" data={regionLabels}>
          <Layer
            id="region-names"
            type="symbol"
            beforeId="above-labels"
            layout={LABEL_LAYOUT}
            paint={labelStyle}
          />
        </GeoJSONSource>
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
