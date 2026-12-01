import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { Icon } from '../../components/common/Icon';
import { colors } from '../../theme';
import { BUNDLED_STYLES } from './bundledStyles';
import { MAP_PROVIDER, PIN_PICKER_START } from './mapConfig';
// Installs the request policy (only the allowed host), exactly as for the preview: no map starts without it.
import './MapPreview';

/**
 * The ONE map the worker can press: it reports where they tapped, so a pin can be placed for an Inspection (owner approval
 * 2026-12-01, contract 5.15; development and pilot only). Everything else about the map matches `MapPreview`. It records
 * nothing itself, shows no coordinates and has no coordinate entry.
 */
export interface PinPosition {
  latitude: number;
  longitude: number;
}

export interface MapPinPickerProps {
  /** The pin as placed so far. */
  pin: PinPosition | null;
  onPick: (pin: PinPosition) => void;
  onLoaded: () => void;
  onFailed: () => void;
  accessibilityLabel: string;
}

export function MapPinPicker({ pin, onPick, onLoaded, onFailed, accessibilityLabel }: MapPinPickerProps) {
  // Where the view opens: on the pin being moved, otherwise zoomed out. It never follows later taps.
  const [start] = useState(() =>
    pin
      ? { center: [pin.longitude, pin.latitude] as [number, number], zoom: MAP_PROVIDER.previewZoom }
      : { center: [PIN_PICKER_START.longitude, PIN_PICKER_START.latitude] as [number, number], zoom: PIN_PICKER_START.zoom },
  );
  const mapStyle = (BUNDLED_STYLES[MAP_PROVIDER.id] ?? MAP_PROVIDER.styleUrl) as React.ComponentProps<typeof Map>['mapStyle'];
  return (
    <View style={styles.frame} testID="map-pin-picker" accessible accessibilityLabel={accessibilityLabel}>
      <Map
        style={styles.frame}
        mapStyle={mapStyle}
        androidView="texture"
        dragPan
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
        onPress={event => {
          const [longitude, latitude] = event.nativeEvent.lngLat;
          onPick({ latitude, longitude });
        }}>
        <Camera initialViewState={start} />
        {pin ? (
          <Marker lngLat={[pin.longitude, pin.latitude]} anchor="bottom">
            <View testID="map-pin-picker-marker">
              <Icon name="map-pin" size={36} color={colors.action.primary} />
            </View>
          </Marker>
        ) : null}
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
});
