import { useRef, useState } from 'react';
import { api } from '../api';
import { CloseIcon, PinIcon } from './Icons';

const MAX_PLACE_LENGTH = 200;

// `place` is { name, lat, lng } or null. `query` lives in the form around it,
// so the form can tell when something was typed but never picked.
export function PlacePicker({ id, place, query, onQueryChange, onPick }) {
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  // Only the newest search may show its answer.
  const latest = useRef(0);

  function reset() {
    latest.current += 1;
    setResults(null);
    setSearching(false);
    setError('');
  }

  async function find() {
    if (!query.trim()) return;
    reset();
    onQueryChange(query); // clears the form's reminder to press Find
    const search = latest.current;
    setSearching(true);
    try {
      const found = await api.findPlaces(query.trim());
      if (search === latest.current) setResults(found);
    } catch (err) {
      if (search === latest.current) setError(err.message);
    } finally {
      if (search === latest.current) setSearching(false);
    }
  }

  function pick({ name, detail, lat, lng }) {
    reset();
    const label = [name, detail].filter(Boolean).join(', ');
    onPick({ name: label.slice(0, MAX_PLACE_LENGTH), lat, lng });
  }

  if (place) {
    return (
      <div className="place-picker">
        <span className="field-label">Place</span>
        <div className="place-chosen">
          <PinIcon size={18} />
          <span className="place-chosen-name">{place.name}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Remove place"
            onClick={() => onPick(null)}
          >
            <CloseIcon size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="place-picker">
      <label className="field-label" htmlFor={id}>
        Place <span className="field-optional">(optional, for the trip map)</span>
      </label>
      <div className="place-search">
        <input
          id={id}
          value={query}
          onChange={(e) => {
            reset();
            onQueryChange(e.target.value);
          }}
          onKeyDown={(e) => {
            // Enter looks the place up rather than saving the item without it.
            if (e.key !== 'Enter' || !query.trim()) return;
            e.preventDefault();
            find();
          }}
          placeholder="Name or address"
          maxLength={120}
          autoComplete="off"
        />
        <button
          type="button"
          className="btn btn-soft"
          disabled={searching || !query.trim()}
          onClick={find}
        >
          {searching ? 'Finding…' : 'Find'}
        </button>
      </div>
      {error && <p className="error place-error" role="alert">{error}</p>}
      {results && results.length === 0 && (
        <p className="place-none" role="status">
          Nothing found. Try adding the city, or check the spelling.
        </p>
      )}
      {results && results.length > 0 && (
        <>
          <ul className="place-results" aria-label="Places found">
            {results.map((result) => (
              <li key={`${result.lat},${result.lng},${result.name}`}>
                <button type="button" onClick={() => pick(result)}>
                  <span className="place-result-name">{result.name}</span>
                  <span className="place-result-detail">{result.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="place-credit">
            Places from{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap
            </a>
          </p>
        </>
      )}
    </div>
  );
}
