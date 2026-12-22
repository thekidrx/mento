import { useEffect, useReducer, useRef, useState } from 'react';
import { dateRangeLabel, formatDay, formatTime } from '../pages/timelineLogic';
import {
  START,
  curveBetween,
  groupStops,
  linePrefix,
  playback,
  routeLine,
  travelMs,
  tripStops,
} from '../pages/tripLogic';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PauseIcon,
  PinIcon,
  PlayIcon,
} from './Icons';

// Free and needs no account: https://openfreemap.org
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright';
const LOAD_TIMEOUT_MS = 20000;
const STOP_MS = 3000;
const STOP_ZOOM = 14.5;
const WHOLE_TRIP = { padding: 56, maxZoom: 15 };
const ROUTE_COLOR = '#c93a74';

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const wantsLessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function lineData(coordinates) {
  const features =
    coordinates.length < 2
      ? []
      : [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }];
  return { type: 'FeatureCollection', features };
}

function boundsOf(stops) {
  const lngs = stops.map((stop) => stop.lngLat[0]);
  const lats = stops.map((stop) => stop.lngLat[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

function addRoute(map, stops) {
  const layout = { 'line-cap': 'round', 'line-join': 'round' };
  map.addSource('trip-route', { type: 'geojson', data: lineData(routeLine(stops)) });
  map.addSource('trip-travelled', { type: 'geojson', data: lineData([]) });
  map.addLayer({
    id: 'trip-route',
    type: 'line',
    source: 'trip-route',
    layout,
    paint: { 'line-color': ROUTE_COLOR, 'line-width': 4, 'line-dasharray': [0.1, 2] },
  });
  map.addLayer({
    id: 'trip-travelled',
    type: 'line',
    source: 'trip-travelled',
    layout,
    paint: { 'line-color': ROUTE_COLOR, 'line-width': 5 },
  });
}

export function TripMap({ title, items, nowIds, onClose }) {
  // Fixed on opening, so a change by the other person cannot move the stops
  // in the middle of the animation.
  const [stops] = useState(() => tripStops(items));
  const [trip, dispatch] = useReducer(
    (state, action) => playback(state, { count: stops.length, ...action }),
    START
  );
  const [status, setStatus] = useState('loading'); // loading | ready | failed
  const [attempt, setAttempt] = useState(0);
  const [tilesFailing, setTilesFailing] = useState(false);
  const [arrivedAt, setArrivedAt] = useState(START.index);
  const container = useRef(null);
  const closeButton = useRef(null);
  const drawn = useRef(null); // { map, traveller, markers } once the map is up
  const previousIndex = useRef(START.index);
  const currentIndex = useRef(START.index);
  currentIndex.current = trip.index;

  const ready = status === 'ready';
  const arrived = arrivedAt === trip.index;
  const stop = trip.index === -1 ? null : stops[trip.index];

  // Take focus on open, hand it back on close, and stop the page behind scrolling.
  useEffect(() => {
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    let closed = false;
    let map = null;
    let settled = false;
    let sawTile = false;

    function fail(err) {
      if (closed || settled) return;
      settled = true;
      console.warn('Trip map could not load:', err?.message);
      setStatus('failed');
    }

    const timer = setTimeout(() => fail(new Error('timed out')), LOAD_TIMEOUT_MS);

    import('./mapLibrary')
      .then(({ maplibregl }) => {
        if (closed || settled) return;
        map = new maplibregl.Map({
          container: container.current,
          style: MAP_STYLE,
          bounds: boundsOf(stops),
          fitBoundsOptions: WHOLE_TRIP,
          // The credit is a condition of using the map, so never folded away.
          attributionControl: { compact: false },
          dragRotate: false,
          touchPitch: false,
        });
        map.touchZoomRotate.disableRotation();
        map.on('error', (e) => {
          if (!settled) fail(e.error);
          else if (!closed && !sawTile) setTilesFailing(true);
        });
        map.on('sourcedata', (e) => {
          if (closed || sawTile || !e.tile || e.sourceId.startsWith('trip-')) return;
          sawTile = true;
          setTilesFailing(false);
        });
        map.on('style.load', () => {
          if (closed || settled) return;
          settled = true;
          clearTimeout(timer);
          addRoute(map, stops);

          const markers = groupStops(stops).map(({ lngLat, indexes }) => {
            const element = document.createElement('button');
            element.type = 'button';
            element.className = 'trip-stop';
            element.textContent = indexes.map((i) => stops[i].number).join(' · ');
            element.setAttribute(
              'aria-label',
              indexes.map((i) => `Stop ${stops[i].number}: ${stops[i].text}`).join(', ')
            );
            element.addEventListener('click', () => {
              // A place visited more than once steps through its visits.
              const later = indexes.find((i) => i > currentIndex.current);
              dispatch({ type: 'jump', index: later ?? indexes[0] });
            });
            new maplibregl.Marker({ element }).setLngLat(lngLat).addTo(map);
            return { element, indexes };
          });

          const dot = document.createElement('div');
          dot.className = 'trip-traveller';
          dot.hidden = true;
          const traveller = new maplibregl.Marker({ element: dot })
            .setLngLat(stops[0].lngLat)
            .addTo(map);

          drawn.current = { map, traveller, dot, markers };
          setStatus('ready');
        });
      })
      .catch(fail);

    return () => {
      closed = true;
      clearTimeout(timer);
      drawn.current = null;
      if (map) map.remove();
    };
  }, [attempt]);

  // Moves the map, the line and the travelling dot whenever the stop changes.
  useEffect(() => {
    if (!ready) return undefined;
    const { map, traveller, dot } = drawn.current;
    const { index } = trip;
    const cameFrom = previousIndex.current;
    previousIndex.current = index;
    const instant = wantsLessMotion();
    const travelled = (line) => map.getSource('trip-travelled').setData(lineData(line));

    if (index === -1) {
      dot.hidden = true;
      travelled(trip.finished ? routeLine(stops) : []);
      if (cameFrom !== -1) {
        map.fitBounds(boundsOf(stops), {
          ...WHOLE_TRIP,
          duration: instant ? 0 : 2000,
          essential: true,
        });
      }
      setArrivedAt(-1);
      return undefined;
    }

    const target = stops[index].lngLat;
    const behind = routeLine(stops.slice(0, index + 1));
    // Only the next stop along is travelled to; anything else is a jump.
    const travelling = index > 0 && cameFrom === index - 1;
    dot.hidden = false;

    function arrive() {
      travelled(behind);
      traveller.setLngLat(target);
      setArrivedAt(index);
    }

    if (instant) {
      map.jumpTo({ center: target, zoom: STOP_ZOOM });
      arrive();
      return undefined;
    }

    const duration = travelling ? travelMs(stops[index - 1].lngLat, target) : 1500;
    map.flyTo({ center: target, zoom: STOP_ZOOM, duration, easing: ease, essential: true });

    const done = travelling ? routeLine(stops.slice(0, index)) : [];
    const leg = travelling ? curveBetween(stops[index - 1].lngLat, target) : null;
    if (!travelling) {
      travelled(behind);
      traveller.setLngLat(target);
    }

    let frame = 0;
    const startedAt = performance.now();
    function step(time) {
      const progress = Math.max(0, (time - startedAt) / duration);
      if (progress >= 1) {
        arrive();
        return;
      }
      if (leg) {
        const line = linePrefix(leg, ease(progress));
        travelled([...done, ...line]);
        traveller.setLngLat(line[line.length - 1]);
      }
      frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [trip.index, trip.finished, ready]);

  // Stays a moment at each stop, then moves on.
  useEffect(() => {
    if (!trip.playing || !arrived) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'next' }), STOP_MS);
    return () => clearTimeout(timer);
  }, [trip.playing, trip.index, arrived]);

  useEffect(() => {
    drawn.current?.markers.forEach(({ element, indexes }) => {
      element.classList.toggle('is-current', indexes.includes(trip.index));
      element.classList.toggle('is-now', indexes.some((i) => nowIds.has(stops[i].id)));
    });
  });

  let playLabel = 'Play';
  if (trip.playing) playLabel = 'Pause';
  else if (trip.finished) playLabel = 'Play again';

  return (
    <div className="trip-map" role="dialog" aria-modal="true" aria-label={`Trip map: ${title}`}>
      <header className="trip-map-head">
        <h2 className="trip-map-title">{title}</h2>
        <button
          ref={closeButton}
          type="button"
          className="icon-btn trip-map-close"
          aria-label="Close trip map"
          onClick={onClose}
        >
          <CloseIcon size={22} />
        </button>
      </header>

      <div className="trip-map-stage">
        <div ref={container} className="trip-map-canvas" />
        {status === 'loading' && <p className="trip-map-message" role="status">Loading the map…</p>}
        {status === 'failed' && (
          <div className="trip-map-message" role="alert">
            <p>The map could not load. Your timeline is safe and still works.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStatus('loading');
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}
        {ready && tilesFailing && (
          <p className="trip-map-notice" role="status">The map pictures are not loading right now.</p>
        )}
      </div>

      <div className="trip-map-panel">
        <div className="trip-card" aria-live="polite">
          {stop ? (
            <>
              <span className="trip-card-number">{stop.number}</span>
              <div className="trip-card-body">
                <p className="trip-card-when">
                  {arrived
                    ? `${formatDay(stop.on_date)} · ${formatTime(stop.at_time)}`
                    : 'On the way to'}
                  {arrived && nowIds.has(stop.id) && <span className="plan-badge now">Now</span>}
                </p>
                <p className="trip-card-text">{stop.text}</p>
                <p className="trip-card-place">
                  <PinIcon size={14} />
                  <span>{stop.place_name}</span>
                </p>
              </div>
            </>
          ) : (
            <div className="trip-card-body">
              <p className="trip-card-when">
                {dateRangeLabel(stops[0].on_date, stops[stops.length - 1].on_date)}
              </p>
              <p className="trip-card-text">
                {trip.finished ? 'That’s the whole trip!' : `${stops.length} stops`}
              </p>
              <p className="trip-card-place">Press Play, or tap a stop on the map.</p>
            </div>
          )}
        </div>
        <div className="trip-controls">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous stop"
            disabled={!ready || trip.index === -1}
            onClick={() => dispatch({ type: 'back' })}
          >
            <ChevronLeftIcon size={24} />
          </button>
          <button
            type="button"
            className="btn btn-primary trip-play"
            disabled={!ready}
            onClick={() => dispatch({ type: trip.playing ? 'pause' : 'play' })}
          >
            {trip.playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
            <span>{playLabel}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next stop"
            disabled={!ready || trip.finished}
            onClick={() => dispatch({ type: 'next' })}
          >
            <ChevronRightIcon size={24} />
          </button>
        </div>
      </div>
    </div>
  );
}
