import { useCallback, useEffect, useState } from 'react';

const PROBLEMS = {
  NotAllowedError:
    'The camera is blocked. Allow it for this site in your browser settings, then try again.',
  NotFoundError: 'No camera was found on this device.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};

// Runs the front camera while `active`, and always lets go of it afterwards.
// Give `videoRef` to the <video> that should show it.
export function useCamera(active) {
  const [stream, setStream] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    let current = null;
    setError('');

    function stop() {
      if (current) current.getTracks().forEach((track) => track.stop());
      setStream(null);
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser can't use the camera here. Open the site's https address.");
        return;
      }
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        current = opened;
        // The page may have closed while the permission question was open.
        if (cancelled) {
          stop();
          return;
        }
        opened.getVideoTracks()[0].addEventListener('ended', () => {
          if (cancelled) return;
          stop();
          setError('The camera stopped.');
        });
        setStream(opened);
      } catch (err) {
        if (!cancelled) setError(PROBLEMS[err.name] || "The camera couldn't be started.");
      }
    }
    start();

    return () => {
      cancelled = true;
      stop();
    };
  }, [active, attempt]);

  const videoRef = useCallback(
    (video) => {
      if (video && video.srcObject !== stream) video.srcObject = stream;
    },
    [stream]
  );

  return {
    videoRef,
    ready: stream !== null,
    error,
    retry: () => setAttempt((n) => n + 1),
  };
}
