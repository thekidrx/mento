import { useEffect, useRef, useState } from 'react';
import { api, boothShotUrl } from '../api';
import { stripLayout } from '../pages/boothLogic';
import { buildStrip } from '../pages/boothStrip';
import { toDateKey } from './monthGridLogic';

// Long enough for the curtains to finish closing.
const SHORTEST_WAIT_MS = 1600;
const layout = stripLayout();

const percent = (part, whole) => `${(part / whole) * 100}%`;

// Draws the strip for a finished round. `strip` is null until it is ready.
export function useStrip(round, people) {
  const [strip, setStrip] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const roundId = round ? round.id : null;
  const startAt = round ? round.startAt : null;
  const columns = people.map((person) => person.id).join(',');

  useEffect(() => {
    setStrip(null);
    setFailed(false);
    if (roundId === null) return undefined;
    let cancelled = false;
    const userIds = columns.split(',');
    Promise.all([
      buildStrip((column, shot) => boothShotUrl(roundId, userIds[column], shot), new Date(startAt)),
      new Promise((resolve) => setTimeout(resolve, SHORTEST_WAIT_MS)),
    ])
      .then(([built]) => {
        if (!cancelled) setStrip({ ...built, roundId, takenOn: toDateKey(new Date(startAt)) });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [roundId, startAt, columns, attempt]);

  return { strip, failed, retry: () => setAttempt((n) => n + 1) };
}

export function BoothStrip({ strip, saved, onAgain }) {
  const [savedHere, setSavedHere] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);
  const src = `data:image/jpeg;base64,${strip.image}`;
  const isSaved = saved || savedHere;

  useEffect(() => {
    heading.current.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await api.saveBoothStrip(strip.roundId, {
        image: strip.image,
        thumb: strip.thumb,
        taken_on: strip.takenOn,
      });
      setSavedHere(true);
    } catch (err) {
      setError(err.status ? err.message : "Couldn't save the strip. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="booth-result">
      <h2 className="booth-result-title" ref={heading} tabIndex={-1}>
        Here you are!
      </h2>
      <div className="booth-slot" aria-hidden="true" />
      <div className="booth-chute">
        <div className="booth-strip">
          <img src={src} width={layout.width} height={layout.height} alt="Your photo strip" />
          {layout.cells.map((cell) => (
            <span
              key={`${cell.column}-${cell.shot}`}
              className="booth-develop"
              style={{
                left: percent(cell.x, layout.width),
                top: percent(cell.y, layout.height),
                width: percent(cell.width, layout.width),
                height: percent(cell.height, layout.height),
                animationDelay: `${1.6 + cell.shot * 0.7}s`,
              }}
            />
          ))}
        </div>
      </div>
      <div className="booth-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={saving || isSaved}
          onClick={save}
        >
          {isSaved ? 'Saved to Photos' : saving ? 'Saving…' : 'Save to Photos'}
        </button>
        <a className="btn btn-soft" href={src} download={`photo-booth-${strip.takenOn}.jpg`}>
          Download
        </a>
        <button type="button" className="btn btn-soft" onClick={onAgain}>
          Take another
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
