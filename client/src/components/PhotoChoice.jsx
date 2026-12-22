import { useEffect, useState } from 'react';
import { api, thumbUrl } from '../api';

const CHOICES = [
  { id: 'auto', label: 'Automatic' },
  { id: 'own', label: 'Our photos' },
  { id: 'none', label: 'No photo' },
];

const HINTS = {
  auto: 'Uses a Wikipedia photo when there is one of this exact place.',
  none: 'Shows only the 3D map at this stop.',
};

// `value` is null (automatic), 'none', { id } for one of their own photos, or
// { id: null } while they are still choosing one.
export function PhotoChoice({ value, onChange }) {
  const [photos, setPhotos] = useState(null);
  const [error, setError] = useState('');
  const mode = value === null ? 'auto' : value === 'none' ? 'none' : 'own';

  useEffect(() => {
    if (mode !== 'own' || photos) return undefined;
    let closed = false;
    api
      .getPhotos()
      .then((found) => {
        if (!closed) setPhotos(found);
      })
      .catch((err) => {
        if (!closed) setError(err.message);
      });
    return () => {
      closed = true;
    };
  }, [mode]);

  return (
    <fieldset className="photo-choice">
      <legend className="field-label">Photo on the trip map</legend>
      <div className="photo-choice-modes">
        {CHOICES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={`photo-choice-mode${mode === id ? ' active' : ''}`}
            aria-pressed={mode === id}
            onClick={() => {
              if (id === mode) return;
              setError('');
              onChange(id === 'auto' ? null : id === 'none' ? 'none' : { id: null });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {HINTS[mode] && <p className="place-credit">{HINTS[mode]}</p>}
      {mode === 'own' && (
        <>
          {error && <p className="error place-error" role="alert">{error}</p>}
          {photos && photos.length === 0 && (
            <p className="place-credit">No photos yet. Add some in the Photos tab first.</p>
          )}
          {photos && photos.length > 0 && (
            <div className="photo-choice-grid">
              {photos.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  className={`photo-choice-photo${value.id === photo.id ? ' active' : ''}`}
                  aria-pressed={value.id === photo.id}
                  aria-label={photo.caption || `Photo from ${photo.taken_on}`}
                  onClick={() => onChange({ id: photo.id })}
                >
                  <img src={thumbUrl(photo.id)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}
