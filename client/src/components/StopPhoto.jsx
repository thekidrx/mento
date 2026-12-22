import { useState } from 'react';
import { photoUrl } from '../api';

export function stopPhotoUrl(photo) {
  return photo.source === 'own' ? photoUrl(photo.photo_id) : photo.image_url;
}

// The picture that swings in over the map at a stop. It stays invisible until
// it has loaded, so an empty frame is never shown.
export function StopPhoto({ photo, alt, onHide, onError }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <figure className={`trip-photo${loaded ? ' is-loaded' : ''}`}>
      <button type="button" className="trip-photo-frame" aria-label="Hide photo" onClick={onHide}>
        <img
          src={stopPhotoUrl(photo)}
          alt={photo.caption || alt}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={onError}
        />
      </button>
      {photo.source === 'wikipedia' && (
        <figcaption className="trip-photo-credit">
          <a href={photo.page_url} target="_blank" rel="noreferrer">
            Photo: {photo.credit}, {photo.license}
          </a>
        </figcaption>
      )}
    </figure>
  );
}
