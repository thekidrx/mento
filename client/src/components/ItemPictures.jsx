import { useEffect, useRef, useState } from 'react';
import { api, thumbUrl } from '../api';
import { MAX_ITEM_PICTURES, addPictures } from '../pages/timelineLogic';
import { CloseIcon, PhotoIcon, PlusIcon } from './Icons';

// The pictures of the item being added or edited. A picture is { id } once it
// is in Photos, or { key, file, url } while it only exists on this device.
export function ItemPictures({ pictures, onChange, disabled }) {
  const [choosing, setChoosing] = useState(false);
  const [photos, setPhotos] = useState(null);
  const [notice, setNotice] = useState('');
  const fileInput = useRef(null);
  const nextKey = useRef(1);
  const full = pictures.length >= MAX_ITEM_PICTURES;

  useEffect(() => {
    if (!choosing) return undefined;
    let closed = false;
    api
      .getPhotos()
      .then((found) => {
        if (!closed) setPhotos(found);
      })
      .catch((err) => {
        if (!closed) setNotice(err.message);
      });
    return () => {
      closed = true;
    };
  }, [choosing]);

  function handleFiles(e) {
    const files = Array.from(e.target.files || []);
    // Cleared so that picking the same file again still fires "change".
    e.target.value = '';
    const { kept, left } = addPictures(pictures, files);
    setNotice(left > 0 ? `An item can have up to ${MAX_ITEM_PICTURES} pictures.` : '');
    onChange([
      ...pictures,
      ...kept.map((file) => {
        nextKey.current += 1;
        return { key: `new-${nextKey.current}`, file, url: URL.createObjectURL(file) };
      }),
    ]);
  }

  function remove(picture) {
    setNotice('');
    if (picture.url) URL.revokeObjectURL(picture.url);
    onChange((current) => current.filter((p) => p !== picture));
  }

  // Not a picture this browser can show, or one deleted from Photos.
  function handleBroken(picture) {
    remove(picture);
    setNotice(picture.file ? `Couldn't read ${picture.file.name}` : 'That photo is no longer there.');
  }

  function toggle(photo) {
    const chosen = pictures.find((picture) => picture.id === photo.id);
    if (chosen) remove(chosen);
    else if (!full) onChange([...pictures, { id: photo.id }]);
  }

  return (
    <fieldset className="item-pictures" disabled={disabled}>
      <legend className="field-label">
        Pictures <span className="field-optional">optional</span>
      </legend>
      {pictures.length > 0 && (
        <ul className="item-pictures-chosen">
          {pictures.map((picture, index) => (
            <li key={picture.key || picture.id}>
              <img
                src={picture.url || thumbUrl(picture.id)}
                alt={`Picture ${index + 1}`}
                onError={() => handleBroken(picture)}
              />
              <button
                type="button"
                className="item-pictures-remove"
                aria-label={`Take picture ${index + 1} off this item`}
                onClick={() => remove(picture)}
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="item-pictures-actions">
        <button
          type="button"
          className="btn btn-soft"
          disabled={full}
          onClick={() => fileInput.current.click()}
        >
          <PlusIcon size={16} />
          <span>Add pictures</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          aria-expanded={choosing}
          onClick={() => setChoosing(!choosing)}
        >
          <PhotoIcon size={16} />
          <span>{choosing ? 'Close our photos' : 'From our photos'}</span>
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Add pictures"
        onChange={handleFiles}
      />
      {notice && <p className="item-pictures-note" role="status">{notice}</p>}
      {choosing && photos && photos.length === 0 && (
        <p className="item-pictures-note">No photos yet. Use Add pictures instead.</p>
      )}
      {choosing && photos && photos.length > 0 && (
        <div className="item-pictures-grid">
          {photos.map((photo) => {
            const chosen = pictures.some((picture) => picture.id === photo.id);
            return (
              <button
                key={photo.id}
                type="button"
                className={chosen ? 'active' : ''}
                aria-pressed={chosen}
                aria-label={photo.caption || `Photo from ${photo.taken_on}`}
                disabled={full && !chosen}
                onClick={() => toggle(photo)}
              >
                <img src={thumbUrl(photo.id)} alt="" loading="lazy" />
              </button>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
