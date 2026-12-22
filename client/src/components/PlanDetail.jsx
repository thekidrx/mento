import { useEffect, useRef, useState } from 'react';
import { api, thumbUrl } from '../api';
import { missingKind, splitItems } from '../pages/listsLogic';
import {
  findNowAndNext,
  formatDay,
  formatTime,
  groupByDay,
  splitTimeline,
} from '../pages/timelineLogic';
import { ArrowLeftIcon, CheckIcon, MapIcon, PencilIcon, PinIcon, TrashIcon } from './Icons';
import { toDateKey } from './monthGridLogic';
import { tripStops } from '../pages/tripLogic';
import { PhotoViewer } from './PhotoViewer';
import { PlanItemForm } from './PlanItemForm';
import { TripMap } from './TripMap';
import { useNow } from './useNow';
import { useRefreshOnVisible } from './useRefreshOnVisible';

function deleteQuestion(itemCount) {
  if (itemCount === 0) return 'Delete this plan?';
  if (itemCount === 1) return 'Delete this plan and its 1 item?';
  return `Delete this plan and its ${itemCount} items?`;
}

// "Now" and "Next" in words, so they are visible without scrolling a long trip.
function PlanStatus({ timed, nowIds, nextIds, now }) {
  const current = timed.filter((item) => nowIds.has(item.id));
  const next = timed.filter((item) => nextIds.has(item.id));
  if (current.length === 0 && next.length === 0) return null;
  const names = (items) => items.map((item) => item.text).join(', ');
  const nextIsToday = next.length > 0 && next[0].on_date === toDateKey(now);
  return (
    <div className="plan-status card">
      {current.length > 0 && (
        <div className="plan-status-row">
          <span className="plan-badge now">Now</span>
          <span className="plan-status-text">{names(current)}</span>
        </div>
      )}
      {next.length > 0 && (
        <div className="plan-status-row">
          <span className="plan-badge next">Next</span>
          <span className="plan-status-text">
            {names(next)}
            <span className="plan-status-when">
              {nextIsToday ? '' : `${formatDay(next[0].on_date, now)}, `}
              {formatTime(next[0].at_time)}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}

export function PlanDetail({ listId, onBack }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [viewing, setViewing] = useState(null); // { itemId, photoId }
  const [editingId, setEditingId] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // A ref, not state: two clicks in the same tick both see the old state.
  const deleting = useRef(false);
  const now = useNow();

  // keepError: set when reloading right after a failed action, so the
  // reload does not wipe the message explaining what went wrong.
  async function loadList({ keepError = false } = {}) {
    try {
      setList(await api.getList(listId));
      if (!keepError) setError('');
      return true;
    } catch (err) {
      if (missingKind(err) === 'list') {
        onBack('That plan was deleted.');
      } else {
        setError(err.message);
      }
      return false;
    }
  }

  useEffect(() => {
    loadList();
  }, [listId]);

  useRefreshOnVisible(() => loadList());

  // Runs one change, then reloads so the page always matches the server.
  async function run(action) {
    setError('');
    try {
      await action();
      await loadList();
      return true;
    } catch (err) {
      const missing = missingKind(err);
      if (missing === 'list') {
        onBack('That plan was deleted.');
        return false;
      }
      if (missing === 'item') {
        // Already removed (a second tap, or the other person got there
        // first). Reloading shows the truth; there is nothing to report.
        await loadList();
        return false;
      }
      setError(err.message);
      await loadList({ keepError: true });
      return false;
    }
  }

  async function handleEdit(itemId, changes) {
    const ok = await run(() => api.updateListItem(listId, itemId, changes));
    if (ok) setEditingId(null);
    return ok;
  }

  async function handleRename(e) {
    e.preventDefault();
    const ok = await run(() => api.renameList(listId, draftName));
    if (ok) setRenaming(false);
  }

  async function handleDeleteList() {
    if (deleting.current) return;
    deleting.current = true;
    setError('');
    try {
      await api.deleteList(listId);
      onBack();
    } catch (err) {
      if (missingKind(err) === 'list') {
        // Gone already, which is what was asked for.
        onBack();
      } else {
        deleting.current = false;
        setError(err.message);
      }
    }
  }

  if (!list) {
    return (
      <div className="lists-page">
        <button type="button" className="list-back" onClick={() => onBack()}>
          <ArrowLeftIcon size={18} />
          <span>Back to plans</span>
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    );
  }

  const { timed, anytime } = splitTimeline(list.items);
  const { open, done } = splitItems(anytime);
  const days = groupByDay(timed);
  const { nowIds, nextIds } = findNowAndNext(timed, now);
  const today = toDateKey(now);
  const stopCount = tripStops(timed).length;

  function renderItem(item) {
    const checked = Boolean(item.checked_at);
    const isNow = nowIds.has(item.id);
    const isNext = nextIds.has(item.id);

    if (editingId === item.id) {
      return (
        <li key={item.id} className="plan-editing">
          <PlanItemForm
            item={item}
            onSubmit={(changes) => handleEdit(item.id, changes)}
            onCancel={() => setEditingId(null)}
            onDelete={() => run(() => api.deleteListItem(listId, item.id))}
          />
        </li>
      );
    }

    const classes = ['list-item'];
    if (item.on_date) classes.push('timed');
    if (checked) classes.push('done');
    if (isNow) classes.push('is-now');
    return (
      <li key={item.id} className={classes.join(' ')}>
        <label className="list-item-main">
          {item.on_date && <span className="plan-time">{formatTime(item.at_time)}</span>}
          <input
            type="checkbox"
            className="sr-only"
            checked={checked}
            onChange={() => run(() => api.setListItemChecked(listId, item.id, !checked))}
          />
          <span className="list-check" aria-hidden="true">
            {checked && <CheckIcon size={16} />}
          </span>
          <span className="list-item-body">
            <span className="list-item-text">{item.text}</span>
            {item.place_name && (
              <span className="plan-place">
                <PinIcon size={13} />
                <span>{item.place_name}</span>
              </span>
            )}
            {isNow && <span className="plan-badge now">Now</span>}
            {isNext && <span className="plan-badge next">Next</span>}
            {checked && item.checked_by_name && (
              <span className="list-item-by">checked by {item.checked_by_name}</span>
            )}
          </span>
        </label>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Edit ${item.text}`}
          onClick={() => setEditingId(item.id)}
        >
          <PencilIcon size={16} />
        </button>
        {!item.on_date && (
          <button
            type="button"
            className="icon-btn danger"
            aria-label={`Delete ${item.text}`}
            onClick={() => run(() => api.deleteListItem(listId, item.id))}
          >
            <TrashIcon size={16} />
          </button>
        )}
        {item.photos.length > 0 && (
          <div className="item-thumbs">
            {item.photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                aria-label={`Open picture ${index + 1} of ${item.text}`}
                onClick={() => setViewing({ itemId: item.id, photoId: photo.id })}
              >
                <img src={thumbUrl(photo.id)} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="lists-page">
      <button type="button" className="list-back" onClick={() => onBack()}>
        <ArrowLeftIcon size={18} />
        <span>Back to plans</span>
      </button>

      {renaming ? (
        <form className="list-rename" onSubmit={handleRename}>
          <label className="sr-only" htmlFor="list-rename-input">Plan name</label>
          <input
            id="list-rename-input"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={60}
            required
            autoFocus
          />
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">Save</button>
            <button type="button" className="btn btn-ghost" onClick={() => setRenaming(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="list-header">
          <h1 className="page-title list-title">{list.name}</h1>
          <button
            type="button"
            className="icon-btn"
            aria-label="Rename plan"
            onClick={() => {
              setDraftName(list.name);
              setConfirmingDelete(false);
              setRenaming(true);
            }}
          >
            <PencilIcon size={18} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            aria-label="Delete plan"
            onClick={() => setConfirmingDelete(true)}
          >
            <TrashIcon size={18} />
          </button>
        </div>
      )}

      {confirmingDelete && (
        <div className="list-confirm card" role="alertdialog" aria-label="Delete plan">
          <p>{deleteQuestion(list.items.length)}</p>
          <div className="form-actions">
            <button type="button" className="btn btn-danger" onClick={handleDeleteList}>
              Delete
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setConfirmingDelete(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <PlanStatus timed={timed} nowIds={nowIds} nextIds={nextIds} now={now} />

      {stopCount >= 2 && (
        <button type="button" className="btn btn-soft trip-open" onClick={() => setShowMap(true)}>
          <MapIcon size={18} />
          <span>Trip map</span>
        </button>
      )}
      {stopCount === 1 && (
        <p className="trip-hint">Add a place to one more timed item to see your trip on a map.</p>
      )}
      {showMap && (
        <TripMap
          title={list.name}
          items={list.items}
          nowIds={nowIds}
          onClose={() => setShowMap(false)}
        />
      )}

      {/* No current user: changing or deleting a photo is done in Photos. */}
      {viewing && (
        <PhotoViewer
          photos={list.items.find((item) => item.id === viewing.itemId)?.photos || []}
          photoId={viewing.photoId}
          currentUserId={null}
          onNavigate={(photoId) => setViewing({ ...viewing, photoId })}
          onClose={() => setViewing(null)}
          onChanged={loadList}
        />
      )}

      <PlanItemForm onSubmit={(item) => run(() => api.addListItem(listId, item))} />
      {error && <p className="error" role="alert">{error}</p>}

      {list.items.length === 0 && (
        <p className="muted list-empty">Nothing here yet. Add the first item above.</p>
      )}

      {days.map((day) => (
        <section key={day.date} className="plan-day">
          <h2 className="plan-heading">
            {formatDay(day.date, now)}
            {day.date === today && <span className="plan-today">Today</span>}
          </h2>
          <ul className="list-items plan-line card">{day.items.map(renderItem)}</ul>
        </section>
      ))}

      {anytime.length > 0 && (
        <section className="plan-day">
          <h2 className="plan-heading">Anytime</h2>
          <ul className="list-items card">
            {open.map(renderItem)}
            {done.map(renderItem)}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <button
          type="button"
          className="btn btn-soft list-clear"
          onClick={() => run(() => api.clearCheckedItems(listId))}
        >
          Clear checked ({done.length})
        </button>
      )}
    </div>
  );
}
