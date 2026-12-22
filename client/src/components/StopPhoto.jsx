import { useState } from 'react';
import { photoUrl } from '../api';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons';

// Stays invisible until it has loaded, so an empty frame is never shown.
function Slide({ photo, alt, onHide, onShown, onError }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <button
      type="button"
      className={`trip-photo-frame${loaded ? ' is-loaded' : ''}`}
      aria-label="Hide photo"
      onClick={onHide}
      onAnimationEnd={(e) => {
        if (e.animationName === 'trip-photo-in') onShown();
      }}
    >
      <img
        src={photoUrl(photo.id)}
        alt={photo.caption || alt}
        onLoad={() => {
          setLoaded(true);
          // With less motion it does not swing in; it is simply there.
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) onShown();
        }}
        onError={onError}
      />
    </button>
  );
}

// The pictures that swing in over the map at a stop, one at a time.
export function StopPhoto({ photos, index, alt, onPick, onHide, onShown, onError }) {
  const photo = photos[index];
  return (
    <div className="trip-photo">
      <Slide
        key={photo.id}
        photo={photo}
        alt={alt}
        onHide={onHide}
        onShown={() => onShown(photo.id)}
        onError={() => onError(photo.id)}
      />
      {photos.length > 1 && (
        <div className="trip-photo-pager">
          <button
            type="button"
            aria-label="Previous picture"
            disabled={index === 0}
            onClick={() => onPick(index - 1)}
          >
            <ChevronLeftIcon size={18} />
          </button>
          <span>{index + 1} of {photos.length}</span>
          <button
            type="button"
            aria-label="Next picture"
            disabled={index === photos.length - 1}
            onClick={() => onPick(index + 1)}
          >
            <ChevronRightIcon size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
