import { useEffect, useRef, useState } from 'react';
import { BoothStrip, useStrip } from '../components/BoothStrip';
import { ArrowLeftIcon } from '../components/Icons';
import { useBooth } from '../components/useBooth';
import { useCamera } from '../components/useCamera';
import { SHOTS, countdownAt, missedFlash } from './boothLogic';
import { captureShot } from './boothStrip';

const TICK_MS = 40;
const RETRY_MS = 1000;

// The strip this person has finished with. Kept outside the component so
// coming back to the booth does not show it again.
let dismissedRoundId = null;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function personStatus(person) {
  if (!person.present) return 'Not here yet';
  return person.ready ? 'Ready' : 'In the booth';
}

function reasonText(reason) {
  if (!reason) return '';
  return reason.code === 'left'
    ? `${reason.name} left the booth, so that round was stopped.`
    : "Some photos didn't arrive. Try again?";
}

export function BoothPage({ currentUserId, onClose }) {
  const booth = useBooth();
  const { state, replaced, clockOffset, sendShot, restart } = booth;
  const [dismissed, setDismissed] = useState(dismissedRoundId);
  const [notice, setNotice] = useState('');
  const [count, setCount] = useState({ shot: 0, number: null });
  const video = useRef(null);

  const phase = state ? state.phase : 'waiting';
  const round = state ? state.round : null;
  const people = state ? state.people : [];
  const me = people.find((person) => person.id === currentUserId);
  const partner = people.find((person) => person.id !== currentUserId);

  const isPlaying = phase === 'posing' || phase === 'developing';
  const playingId = isPlaying && !replaced ? round.id : null;
  const playingFrom = playingId ? round.startAt : null;
  const doneRound = phase === 'done' && round.id !== dismissed ? round : null;
  const { strip, failed, retry } = useStrip(doneRound, people);
  const showStrip = strip !== null && doneRound !== null && strip.roundId === doneRound.id;

  const camera = useCamera(!replaced && !showStrip);

  // Takes the four shots. The clock difference is fixed at the start, so the
  // numbers cannot jump in the middle of a countdown.
  useEffect(() => {
    if (playingId === null) return undefined;
    const offset = clockOffset();
    let next = 0;
    let stopped = false;
    setNotice('');

    function giveUp(message) {
      stopped = true;
      clearInterval(timer);
      setNotice(message);
      restart();
    }

    async function send(shot, picture) {
      let image;
      try {
        image = await picture;
      } catch {
        if (!stopped) giveUp("A photo couldn't be taken, so the round was stopped.");
        return;
      }
      while (!stopped) {
        try {
          await sendShot(playingId, shot, image);
          return;
        } catch (err) {
          // An answer from the server means trying again will not help.
          if (err.status && err.status < 500) return;
          await wait(RETRY_MS);
        }
      }
    }

    function tick() {
      const now = Date.now() + offset;
      if (next < SHOTS && missedFlash(playingFrom, next, now)) {
        giveUp('You were away for a moment, so the round was stopped.');
        return;
      }
      const current = countdownAt(playingFrom, now);
      if (current.shot > next) {
        if (!video.current || !video.current.videoWidth) {
          giveUp('Your camera stopped, so the round was stopped.');
          return;
        }
        send(next, captureShot(video.current));
        next += 1;
      }
      setCount((old) =>
        old.shot === current.shot && old.number === current.number ? old : current
      );
      if (next === SHOTS) clearInterval(timer);
    }
    const timer = setInterval(tick, TICK_MS);
    tick();

    return () => {
      stopped = true;
      clearInterval(timer);
      setCount({ shot: 0, number: null });
    };
  }, [playingId, playingFrom, clockOffset, sendShot, restart]);

  // Being ready means the camera works.
  const wasReady = Boolean(me && me.ready);
  const { setReady } = booth;
  useEffect(() => {
    if (camera.error && wasReady) setReady(false);
  }, [camera.error, wasReady, setReady]);

  function takeAnother() {
    dismissedRoundId = round.id;
    setDismissed(round.id);
  }

  const heading = (
    <div className="page-heading booth-heading">
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        <ArrowLeftIcon size={18} />
        <span>Leave booth</span>
      </button>
      <h1 className="page-title">Photo booth</h1>
    </div>
  );

  if (replaced) {
    return (
      <div className="booth-page">
        {heading}
        <div className="empty-state card">
          <p className="empty-title">The booth is open on another device</p>
          <button type="button" className="btn btn-primary" onClick={booth.takeOver}>
            Use this one instead
          </button>
        </div>
      </div>
    );
  }

  if (showStrip) {
    return (
      <div className="booth-page">
        {heading}
        <BoothStrip
          key={strip.roundId}
          strip={strip}
          saved={doneRound.savedPhotoId !== null}
          onAgain={takeAnother}
        />
      </div>
    );
  }

  const developing = phase === 'developing' || doneRound !== null;
  const curtainsClosed = developing || !camera.ready;
  const message = notice || reasonText(state && state.reason);

  return (
    <div className="booth-page">
      {heading}
      <div className="booth-frame">
        <div className="booth-sign" aria-hidden="true">
          R&amp;S Photo booth
        </div>
        <div className={`booth-stage${curtainsClosed ? ' closed' : ''}`}>
          <video
            ref={(element) => {
              video.current = element;
              camera.videoRef(element);
            }}
            autoPlay
            muted
            playsInline
          />
          <span className="booth-curtain left" />
          <span className="booth-curtain right" />
          {phase === 'posing' && count.number !== null && (
            <span key={`${count.shot}-${count.number}`} className="booth-number">
              {count.number}
            </span>
          )}
          {isPlaying && count.shot > 0 && (
            <span key={`flash-${count.shot}`} className="booth-flash" />
          )}
          {developing && (
            <p className="booth-stage-text" role="status">
              {failed ? "The photos didn't load." : 'Developing your strip…'}
            </p>
          )}
          {!developing && !camera.ready && !camera.error && (
            <p className="booth-stage-text">Starting your camera…</p>
          )}
        </div>
        <div className="booth-lamps" aria-hidden="true">
          {Array.from({ length: SHOTS }, (_, n) => (
            <span key={n} className={`booth-lamp${isPlaying && count.shot > n ? ' on' : ''}`} />
          ))}
        </div>
      </div>

      {booth.reconnecting && <p className="banner" role="status">Reconnecting…</p>}

      {failed && doneRound && (
        <div className="booth-actions">
          <button type="button" className="btn btn-primary" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {phase === 'posing' && (
        <p className="booth-hint" role="status">
          {count.shot === 0 ? 'Get ready!' : `${count.shot} of ${SHOTS}`}
        </p>
      )}

      {!isPlaying && !developing && (
        <>
          {message && <p className="banner" role="status">{message}</p>}
          {camera.error && (
            <div className="booth-camera-error" role="alert">
              <p className="error">{camera.error}</p>
              <button type="button" className="btn btn-soft" onClick={camera.retry}>
                Try again
              </button>
            </div>
          )}
          <ul className="booth-people">
            {[me, partner].filter(Boolean).map((person) => (
              <li
                key={person.id}
                className={`booth-person${person.present ? ' here' : ''}${
                  person.ready ? ' ready' : ''
                }`}
              >
                <span className="avatar" aria-hidden="true">
                  {person.name.charAt(0).toUpperCase()}
                </span>
                <span>
                  <strong>{person.id === currentUserId ? 'You' : person.name}</strong>
                  <span className="booth-person-status">{personStatus(person)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="booth-actions">
            <button
              type="button"
              className={`btn ${wasReady ? 'btn-soft' : 'btn-primary'}`}
              disabled={!me || !camera.ready}
              onClick={() => {
                setNotice('');
                setReady(!wasReady);
              }}
            >
              {wasReady ? 'Not ready yet' : "I'm ready"}
            </button>
          </div>
          <p className="booth-hint">
            {wasReady && partner
              ? `Waiting for ${partner.name}. It starts as soon as you're both ready.`
              : 'Four photos each. You see each other when the strip comes out.'}
          </p>
        </>
      )}
    </div>
  );
}
