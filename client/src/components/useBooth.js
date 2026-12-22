import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { bestOffset } from '../pages/boothLogic';

const CHECK_IN_MS = 1000;
const CLOCK_SAMPLES = 10;

function newDeviceId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

// Keeps this device's place in the booth, checking in every second.
export function useBooth() {
  const [state, setState] = useState(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [visit, setVisit] = useState(0);
  const device = useRef(null);
  const samples = useRef([]);
  const sent = useRef(0);
  const applied = useRef(0);

  // Runs one call and takes in the state it returns. Answers can arrive out
  // of order; an older one never overwrites a newer one.
  const run = useCallback(async (call) => {
    const deviceId = device.current;
    sent.current += 1;
    const order = sent.current;
    const sentAt = Date.now();
    try {
      const next = await call(deviceId);
      if (device.current !== deviceId) return;
      samples.current = [
        ...samples.current.slice(1 - CLOCK_SAMPLES),
        { sentAt, receivedAt: Date.now(), serverNow: next.serverNow },
      ];
      setReconnecting(false);
      if (order > applied.current) {
        applied.current = order;
        setState(next);
      }
    } catch (err) {
      if (device.current !== deviceId) return;
      if (err.status === 409) setReplaced(true);
      else setReconnecting(true);
    }
  }, []);

  useEffect(() => {
    if (replaced) return undefined;
    // New for every visit, so a late "leave" from the last one is harmless.
    const deviceId = newDeviceId();
    device.current = deviceId;
    let timer;
    let stopped = false;

    async function checkIn(call) {
      await run(call);
      if (!stopped) timer = setTimeout(() => checkIn(api.syncBooth), CHECK_IN_MS);
    }
    checkIn(api.enterBooth);

    const leave = () => api.leaveBooth(deviceId).catch(() => {});
    window.addEventListener('pagehide', leave);
    return () => {
      stopped = true;
      clearTimeout(timer);
      device.current = null;
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [replaced, visit, run]);

  // Phones dim and lock while two people are getting into position.
  useEffect(() => {
    let lock = null;
    let done = false;
    async function keepAwake() {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) next.release();
        else lock = next;
      } catch {
        // Low battery, for example. The booth works without it.
      }
    }
    keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', keepAwake);
      if (lock) lock.release();
    };
  }, []);

  return {
    state,
    reconnecting,
    replaced,
    clockOffset: useCallback(() => bestOffset(samples.current), []),
    setReady: useCallback((ready) => run((id) => api.setBoothReady(id, ready)), [run]),
    sendShot: useCallback(
      (roundId, shot, image) => api.sendBoothShot(device.current, roundId, shot, image),
      []
    ),
    // Leaves and comes straight back, which ends a round in progress.
    restart: useCallback(() => setVisit((n) => n + 1), []),
    takeOver: useCallback(() => setReplaced(false), []),
  };
}
