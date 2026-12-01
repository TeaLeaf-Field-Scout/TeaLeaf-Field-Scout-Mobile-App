/**
 * Jest stand-in for @maplibre/maplibre-react-native (F3.3-D2). The real package needs the native
 * MapLibre module and ships no Jest mock. These components render plain views and record the
 * props they were given, so tests can read them and trigger the load and failure callbacks.
 * No map, network or device is involved.
 */
const React = require('react');
const { View } = require('react-native');

const state = {
  maps: [],
  cameras: [],
  markers: [],
  sources: [],
  layers: [],
  eased: [],
  transforms: [],
  // What the map handle answers to the road lookup (`project`, `queryRenderedFeatures`), and what it was asked.
  road: { point: [200, 100], features: [], failProject: false, failQuery: false, projectCalls: [], queryCalls: [] },
};

// Records the request transforms the app installs (the real manager rewrites MapLibre's request URLs natively).
// `fail` lets a test make installation throw, to check that the map then fails closed.
const TransformRequestManager = {
  fail: false,
  addUrlTransform(options) {
    if (TransformRequestManager.fail) {
      throw new Error('transform module unavailable');
    }
    state.transforms.push(options);
    return options.id;
  },
};

// The real Map hands out a ref with project() and queryRenderedFeatures(); both are local queries of what is drawn.
const Map = React.forwardRef(function Map(props, ref) {
  React.useImperativeHandle(ref, () => ({
    project: async lngLat => {
      state.road.projectCalls.push(lngLat);
      if (state.road.failProject) {
        throw new Error('project failed');
      }
      return state.road.point;
    },
    queryRenderedFeatures: async (bounds, options) => {
      state.road.queryCalls.push({ bounds, options });
      if (state.road.failQuery) {
        throw new Error('query failed');
      }
      return state.road.features;
    },
  }));
  state.maps.push(props);
  return React.createElement(View, { testID: 'maplibre-map' }, props.children);
});
function Camera(props) {
  state.cameras.push(props);
  React.useImperativeHandle(props.ref, () => ({ easeTo: options => state.eased.push(options), jumpTo: () => {}, flyTo: () => {} }));
  return null;
}
// Records the GeoJSON source and its layers (the accuracy circle).
function GeoJSONSource(props) {
  state.sources.push(props);
  return React.createElement(View, { testID: 'maplibre-source-' + props.id }, props.children);
}
function Layer(props) {
  state.layers.push(props);
  return null;
}
function Marker(props) {
  state.markers.push(props);
  return React.createElement(View, { testID: 'maplibre-marker' }, props.children);
}

module.exports = {
  Map,
  Camera,
  GeoJSONSource,
  Layer,
  Marker,
  TransformRequestManager,
  __mock: {
    state,
    transformManager: TransformRequestManager,
    last: key => state[key][state[key].length - 1],
    reset: () => {
      state.maps.length = 0;
      state.cameras.length = 0;
      state.markers.length = 0;
      state.sources.length = 0;
      state.layers.length = 0;
      state.eased.length = 0;
      state.transforms.length = 0;
      Object.assign(state.road, { point: [200, 100], features: [], failProject: false, failQuery: false });
      state.road.projectCalls.length = 0;
      state.road.queryCalls.length = 0;
      TransformRequestManager.fail = false;
    },
  },
};
