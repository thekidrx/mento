import { useId, useRef, useState } from 'react';
import { uploadPhotoFile } from '../pages/photoUpload';
import { defaultTakenOn } from '../pages/photosLogic';
import { ItemPictures } from './ItemPictures';
import { PlacePicker } from './PlacePicker';

// Used both to add an item and to edit one. `onSubmit` gets { text, on_date,
// at_time, place, photo_ids } and resolves to true once saved.
export function PlanItemForm({ item, onSubmit, onCancel, onDelete }) {
  const editing = Boolean(item);
  const [text, setText] = useState(item?.text || '');
  const [date, setDate] = useState(item?.on_date || '');
  const [time, setTime] = useState(item?.at_time || '');
  const [place, setPlace] = useState(
    item?.place_name
      ? { name: item.place_name, lat: item.place_lat, lng: item.place_lng }
      : null
  );
  const [pictures, setPictures] = useState(() =>
    (item?.photos || []).map(({ id: photoId }) => ({ id: photoId }))
  );
  const [pictureError, setPictureError] = useState('');
  const [uploading, setUploading] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeUnpicked, setPlaceUnpicked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const textInput = useRef(null);
  // A ref, not state: two clicks in the same tick both see the old state.
  const saving = useRef(false);
  const id = useId();

  // Adds the new pictures to Photos and returns the ids of all of them, or
  // null if one failed. Those already added are kept, so trying again does
  // not add them twice.
  async function savePictures() {
    const saved = [...pictures];
    const total = pictures.filter((picture) => picture.file).length;
    let current = 0;
    try {
      for (const [index, { file, url }] of pictures.entries()) {
        if (!file) continue;
        current += 1;
        setUploading(total > 1 ? `Adding picture ${current} of ${total}` : 'Adding picture');
        const photo = await uploadPhotoFile(file, {
          taken_on: defaultTakenOn(file.lastModified),
          caption: '',
        });
        URL.revokeObjectURL(url);
        saved[index] = { id: photo.id };
      }
      return saved.map((picture) => picture.id);
    } catch (err) {
      setPictureError(`A picture could not be added: ${err.message}`);
      return null;
    } finally {
      setPictures(saved);
      setUploading('');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving.current) return;
    // Saving now would quietly drop the place they were in the middle of adding.
    if (!place && placeQuery.trim()) {
      setPlaceUnpicked(true);
      return;
    }
    saving.current = true;
    setSubmitting(true);
    setPictureError('');
    const photoIds = await savePictures();
    const ok = photoIds !== null && await onSubmit({
      text,
      on_date: date || null,
      at_time: time || null,
      place,
      photo_ids: photoIds,
    });
    saving.current = false;
    setSubmitting(false);
    if (ok && !editing) {
      // The date stays, so a whole day can be typed in one go.
      setText('');
      setTime('');
      setPlace(null);
      setPictures([]);
      textInput.current?.focus();
    }
  }

  return (
    <form className={`plan-form${editing ? '' : ' card'}`} onSubmit={handleSubmit}>
      <label className="sr-only" htmlFor={`${id}-text`}>
        {editing ? 'What' : 'New item'}
      </label>
      <input
        id={`${id}-text`}
        ref={textInput}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="What are you doing?"
        maxLength={200}
        required
        autoFocus={editing}
      />
      <div className="plan-form-when">
        <div>
          <label className="field-label" htmlFor={`${id}-date`}>Date</label>
          <input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`${id}-time`}>Time</label>
          <input
            id={`${id}-time`}
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
      </div>
      <PlacePicker
        id={`${id}-place`}
        place={place}
        query={placeQuery}
        onQueryChange={(value) => {
          setPlaceQuery(value);
          setPlaceUnpicked(false);
        }}
        onPick={(picked) => {
          setPlace(picked);
          setPlaceQuery('');
          setPlaceUnpicked(false);
        }}
      />
      {placeUnpicked && (
        <p className="error place-error" role="alert">
          Press Find and pick the place, or empty the Place box.
        </p>
      )}
      <ItemPictures pictures={pictures} onChange={setPictures} disabled={submitting} />
      {pictureError && <p className="error place-error" role="alert">{pictureError}</p>}
      <div className="plan-form-foot">
        {date || time ? (
          <button
            type="button"
            className="plan-form-clear"
            onClick={() => {
              setDate('');
              setTime('');
            }}
          >
            Remove date and time
          </button>
        ) : (
          <span className="plan-form-hint">No time? It goes under Anytime.</span>
        )}
        <div className="form-actions">
          {editing && (
            <>
              <button type="button" className="btn btn-ghost plan-form-delete" onClick={onDelete}>
                Delete
              </button>
              <button type="button" className="btn btn-ghost" onClick={onCancel}>
                Cancel
              </button>
            </>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {uploading || (editing ? 'Save' : 'Add')}
          </button>
        </div>
      </div>
    </form>
  );
}
