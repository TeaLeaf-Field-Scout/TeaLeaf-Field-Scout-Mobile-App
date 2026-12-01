import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map, Marker, TransformRequestManager } from '@maplibre/maplibre-react-native';
import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import { Icon } from '../../components/common/Icon';
import { borderWidth, colors, radius } from '../../theme';
import { accuracyCircle } from './accuracyCircle';
import { BUNDLED_STYLES } from './bundledStyles';
import { MAP_PREVIEW_HEIGHT, MAP_PROVIDER } from './mapConfig';
import { buildHostPolicyTransform } from './mapHostPolicy';
import { findNearbyRoad } from './nearbyRoad';
import type { RoadQueryMap } from './nearbyRoad';

/** Figma marker size (Map Placeholder, node 184:164). */
const MARKER_SIZE = 28;
/** Figma "Device position ring" (36 dp, node 184:162) and "Device position marker" (14 dp, node 184:163). */
const DEVICE_RING_SIZE = 36;
const DEVICE_DOT_SIZE = 14;

// REQUEST POLICY. Installed as soon as this module loads, before any map is drawn: every request that is not https on
// an allowed host is refused (see mapHostPolicy.ts). If it cannot be installed (an empty allow-list, a missing native
// module) this throws, `MapErrorBoundary` shows the failure state, and the map never starts: it fails closed.
TransformRequestManager.addUrlTransform(buildHostPolicyTransform(MAP_PROVIDER.allowedHosts));

/**
 * A compact, read-only map preview (F3.3-D2). This file is the ONLY place that imports MapLibre.
 *
 * It knows nothing about observations, evidence or the capture session: it draws a marker at
 * the coordinates it is given and reports whether the map loaded. It never requests the
 * device location, never writes anything and never moves the marker. It has no press, long-press or
 * region-change handler, so nothing drawn here can change a recorded location.
 *
 * STYLE. The style is the bundled copy for the provider (`bundledStyles.ts`), so a change on the provider's server
 * cannot name other hosts; a provider without a bundled copy falls back to its style URL. Both are held to the host
 * allow-list above.
 *
 * MARKER (Figma Map Placeholder). Device GPS evidence is the blue "device position" ring and dot; Manual Selection
 * evidence is the green pin. They are plain views and an icon: no image, no new dependency.
 *
 * INTERACTION. By default (the Capture-step preview) the camera is centred on the marker and panning, rotating and tilting are
 * switched off: the map is a picture of the recorded location, so a gesture can neither move the marker away from it nor capture
 * the page scroll. Pinch and double-tap zoom are left on. With `interactive` (the Map tab, which does not scroll) panning is on
 * too; rotation and tilt stay off. Moving or zooming a map NEVER changes a recorded location: there is no press or region-change
 * handler, no manual pin and no typed coordinates (manual pin selection is a later phase).
 *
 * ACCURACY CIRCLE. With a reported `accuracyMeters` > 0 a circle of that radius is drawn around the marker (a GeoJSON polygon, see
 * `accuracyCircle.ts`; one location source only, MapLibre's own user-location layer is not used). With an unknown or 0 accuracy
 * there is no circle: nothing is invented.
 *
 * FOLLOWING A NEW POSITION. When the coordinates change the marker and the circle move with them and the camera eases to the new
 * centre. `recenterKey` (a counter) eases the camera back to the marker after the worker panned away.
 *
 * The built-in attribution button, logo and compass are off: the wrapper shows the required
 * attribution as visible text.
 *
 * NEARBY ROAD. When `onNearbyRoad` is given, once the map has finished drawing it reads a road name from the labels ALREADY
 * rendered near the marker (`nearbyRoad.ts`): a local query, no network request, nothing sent, nothing logged. It reports a
 * name or `null`, never an address.
 *
 * The caller guarantees valid coordinates (latitude -90..90, longitude -180..180).
 */

export interface MapPreviewProps {
  latitude: number;
  longitude: number;
  /** Where the location came from; it only decides which Figma marker is drawn. Default: device. */
  source?: 'device' | 'manual';
  /** The accuracy the device reported (metres). Unknown or 0: no circle. */
  accuracyMeters?: number;
  /** Pan on (the Map tab). Default off (the Capture-step preview must not trap the page scroll). */
  interactive?: boolean;
  /** Fill the parent's height instead of the fixed preview height. */
  fill?: boolean;
  /** Increase to ease the camera back to the marker. */
  recenterKey?: number;
  zoom?: number;
  height?: number;
  /** Spoken description of the map. */
  accessibilityLabel?: string;
  onLoaded?: () => void;
  /** Called each time MapLibre reports that everything visible is drawn (tiles included). The Map tab waits for it. */
  onRendered?: () => void;
  /** Called after every frame MapLibre draws: `true` when nothing visible is missing, `false` while tiles are still missing. */
  onFrame?: (fully: boolean) => void;
  onFailed?: () => void;
  /** Called once after the map has drawn, with the nearest rendered road name (or number), or `null`. Optional. */
  onNearbyRoad?: (road: string | null) => void;
  testID?: string;
}

export function MapPreview({
  latitude,
  longitude,
  source = 'device',
  accuracyMeters,
  interactive = false,
  fill = false,
  recenterKey = 0,
  zoom = MAP_PROVIDER.previewZoom,
  height = MAP_PREVIEW_HEIGHT,
  accessibilityLabel,
  onLoaded,
  onRendered,
  onFrame,
  onFailed,
  onNearbyRoad,
  testID = 'map-preview',
}: MapPreviewProps) {
  // MapLibre takes [longitude, latitude]. Memoised so an unrelated re-render never re-centres the camera.
  const center = useMemo<[number, number]>(() => [longitude, latitude], [longitude, latitude]);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const circle = useMemo(() => accuracyCircle(latitude, longitude, accuracyMeters), [latitude, longitude, accuracyMeters]);
  // A new position (Retry GPS, following) or a re-centre request eases the camera to the marker. Not on the first render.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    cameraRef.current?.easeTo({ center, duration: 400 });
  }, [center, recenterKey]);
  // The nearby road is read again for a new position (it is a local query of the labels already drawn).
  useEffect(() => {
    roadQueried.current = false;
  }, [center]);
  const roadQueried = useRef(false);
  // Fires whenever MapLibre has drawn everything; the road is read only the first time.
  const handleRendered = useCallback(() => {
    onRendered?.();
    if (!onNearbyRoad || roadQueried.current || !mapRef.current) {
      return;
    }
    roadQueried.current = true;
    findNearbyRoad(mapRef.current as unknown as RoadQueryMap, center, MAP_PROVIDER.roadLayers).then(onNearbyRoad, () => onNearbyRoad(null));
  }, [onRendered, onNearbyRoad, center]);
  const mapStyle = (BUNDLED_STYLES[MAP_PROVIDER.id] ?? MAP_PROVIDER.styleUrl) as React.ComponentProps<typeof Map>['mapStyle'];
  return (
    <View style={[styles.frame, fill ? styles.fill : { height }]} testID={testID} accessible accessibilityLabel={accessibilityLabel}>
      <Map
        ref={mapRef}
        style={styles.map}
        mapStyle={mapStyle}
        androidView="texture"
        dragPan={interactive}
        touchRotate={false}
        touchPitch={false}
        touchZoom
        doubleTapZoom
        attribution={false}
        logo={false}
        compass={false}
        scaleBar={false}
        onDidFinishLoadingMap={onLoaded}
        onDidFailLoadingMap={onFailed}
        onDidFinishRenderingMapFully={handleRendered}
        onDidFinishRenderingFrame={onFrame ? () => onFrame(false) : undefined}
        onDidFinishRenderingFrameFully={onFrame ? () => onFrame(true) : undefined}>
        {interactive ? (
          // Interactive: the camera is moved by the worker, so it is NOT controlled by props (they would fight the gesture); it is eased by ref.
          <Camera ref={cameraRef} initialViewState={{ center, zoom }} />
        ) : (
          <Camera ref={cameraRef} initialViewState={{ center, zoom }} center={center} zoom={zoom} />
        )}
        {circle ? (
          <GeoJSONSource id="accuracy-circle" data={circle}>
            <Layer id="accuracy-circle-fill" type="fill" paint={{ 'fill-color': colors.status.info, 'fill-opacity': 0.15 }} />
            <Layer id="accuracy-circle-line" type="line" paint={{ 'line-color': colors.status.info, 'line-width': 1.5, 'line-opacity': 0.7 }} />
          </GeoJSONSource>
        ) : null}
        <Marker lngLat={center} anchor={source === 'manual' ? 'bottom' : 'center'}>
          <View testID={`${testID}-marker`}>
            {source === 'manual' ? (
              // Figma "Manual pin marker": map-pin, 28 dp, green600 stroke (red is for errors only).
              <Icon name="map-pin" size={MARKER_SIZE} color={colors.action.primary} />
            ) : (
              <View testID={`${testID}-marker-device`} style={styles.deviceRing}>
                <View style={styles.deviceDot} />
              </View>
            )}
          </View>
        </Marker>
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    height: MAP_PREVIEW_HEIGHT,
    backgroundColor: colors.background.surface,
  },
  fill: { flex: 1 },
  map: { flex: 1 },
  deviceRing: {
    width: DEVICE_RING_SIZE,
    height: DEVICE_RING_SIZE,
    borderRadius: DEVICE_RING_SIZE / 2,
    borderWidth: 1,
    borderColor: colors.status.info,
    backgroundColor: colors.status.infoSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceDot: {
    width: DEVICE_DOT_SIZE,
    height: DEVICE_DOT_SIZE,
    borderRadius: DEVICE_DOT_SIZE / 2,
    backgroundColor: colors.status.info,
  },
});
