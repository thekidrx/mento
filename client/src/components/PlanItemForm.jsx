import { useId, useRef, useState } from 'react';
import { PhotoChoice } from './PhotoChoice';
import { PlacePicker } from './PlacePicker';

// Used both to add an item and to edit one. `onSubmit` gets { text, on_date,
// at_time, place, photo } and resolves to true once saved.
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
  const [photo, setPhoto] = useState(
    item?.photo_mode === 'own' ? { id: item.photo_id } : item?.photo_mode || null
  );
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeUnpicked, setPlaceUnpicked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const textInput = useRef(null);
  // A ref, not state: two clicks in the same tick both see the old state.
  const saving = useRef(false);
  const id = useId();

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
    const ok = await onSubmit({
      text,
      on_date: date || null,
      at_time: time || null,
      place,
      // "Our photos" with none picked is the same as not choosing.
      photo: photo?.id === null ? null : photo,
    });
    saving.current = false;
    setSubmitting(false);
    if (ok && !editing) {
      // The date stays, so a whole day can be typed in one go.
      setText('');
      setTime('');
      setPlace(null);
      setPhoto(null);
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
          setPhoto(null); // chosen for the old place
          setPlaceQuery('');
          setPlaceUnpicked(false);
        }}
      />
      {placeUnpicked && (
        <p className="error place-error" role="alert">
          Press Find and pick the place, or empty the Place box.
        </p>
      )}
      {place && <PhotoChoice value={photo} onChange={setPhoto} />}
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
            {editing ? 'Save' : 'Add'}
          </button>
        </div>
      </div>
    </form>
  );
}
