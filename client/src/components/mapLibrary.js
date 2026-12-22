// The map library is large, so this file is only ever loaded with import(),
// the first time a trip map is opened.
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

// Bundling moves the library away from its worker file, so say where it is.
maplibregl.setWorkerUrl(new URL(workerUrl, window.location.href).toString());

export { maplibregl };
