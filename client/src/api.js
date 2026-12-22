const BASE = '/api';

let unauthorizedHandler = () => {};

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...options,
  });
  if (res.status === 401) {
    unauthorizedHandler();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    // The parsed body, for errors that carry more than a message.
    err.data = data;
    throw err;
  }
  return data;
}

export function photoUrl(id) {
  return `${BASE}/photos/${id}/image`;
}

export function thumbUrl(id) {
  return `${BASE}/photos/${id}/thumb`;
}

export function boothShotUrl(roundId, userId, shot) {
  return `${BASE}/booth/rounds/${roundId}/shots/${userId}/${shot}`;
}

// The booth checks in every second, so a stuck request must give up quickly.
const boothRequest = (path, body, options = {}) =>
  request(`/booth${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
    ...options,
  });

export const api = {
  login: (username, password) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  getEvents: () => request('/events'),
  createEvent: (event) => request('/events', { method: 'POST', body: JSON.stringify(event) }),
  updateEvent: (id, event) => request(`/events/${id}`, { method: 'PUT', body: JSON.stringify(event) }),
  deleteEvent: (id) => request(`/events/${id}`, { method: 'DELETE' }),
  getNotes: () => request('/notes'),
  createNote: (message) => request('/notes', { method: 'POST', body: JSON.stringify({ message }) }),
  deleteNote: (id) => request(`/notes/${id}`, { method: 'DELETE' }),
  getLists: () => request('/lists'),
  createList: (name) => request('/lists', { method: 'POST', body: JSON.stringify({ name }) }),
  getList: (id) => request(`/lists/${id}`),
  renameList: (id, name) =>
    request(`/lists/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  deleteList: (id) => request(`/lists/${id}`, { method: 'DELETE' }),
  // An item is { text, on_date, at_time, place, photo }. All but the text can be
  // null; a place is { name, lat, lng } and a photo is 'none' or { id }.
  addListItem: (listId, item) =>
    request(`/lists/${listId}/items`, { method: 'POST', body: JSON.stringify(item) }),
  updateListItem: (listId, itemId, item) =>
    request(`/lists/${listId}/items/${itemId}`, { method: 'PUT', body: JSON.stringify(item) }),
  setListItemChecked: (listId, itemId, checked) =>
    request(`/lists/${listId}/items/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify({ checked }),
    }),
  getStopPhotos: (listId) => request(`/lists/${listId}/stop-photos`),
  findPlaces: (query) => request(`/places?${new URLSearchParams({ q: query })}`),
  deleteListItem: (listId, itemId) =>
    request(`/lists/${listId}/items/${itemId}`, { method: 'DELETE' }),
  clearCheckedItems: (listId) => request(`/lists/${listId}/clear-checked`, { method: 'POST' }),
  getPhotos: () => request('/photos'),
  uploadPhoto: (photo) => request('/photos', { method: 'POST', body: JSON.stringify(photo) }),
  updatePhoto: (id, details) =>
    request(`/photos/${id}`, { method: 'PUT', body: JSON.stringify(details) }),
  deletePhoto: (id) => request(`/photos/${id}`, { method: 'DELETE' }),
  enterBooth: (deviceId) => boothRequest('/enter', { deviceId }),
  syncBooth: (deviceId) => boothRequest('/sync', { deviceId }),
  setBoothReady: (deviceId, ready) => boothRequest('/ready', { deviceId, ready }),
  // keepalive lets this finish even when the page is closing.
  leaveBooth: (deviceId) => boothRequest('/leave', { deviceId }, { keepalive: true }),
  sendBoothShot: (deviceId, roundId, shot, image) =>
    boothRequest(`/rounds/${roundId}/shots/${shot}`, { deviceId, image }, {
      signal: AbortSignal.timeout(15000),
    }),
  saveBoothStrip: (roundId, strip) =>
    boothRequest(`/rounds/${roundId}/save`, strip, { signal: AbortSignal.timeout(60000) }),
  getUsers: () => request('/users'),
  getWordleToday: () => request('/wordle/today'),
  submitWordleGuess: (guess) =>
    request('/wordle/guess', { method: 'POST', body: JSON.stringify({ guess }) }),
  getWordleScore: () => request('/wordle/score'),
  getSudokuToday: () => request('/sudoku/today'),
  startSudoku: () => request('/sudoku/start', { method: 'POST' }),
  finishSudoku: () => request('/sudoku/finish', { method: 'POST' }),
  getSudokuScore: () => request('/sudoku/score'),
  getSpotToday: () => request('/spot/today'),
  startSpot: () => request('/spot/start', { method: 'POST' }),
  tapSpot: (x, y) => request('/spot/tap', { method: 'POST', body: JSON.stringify({ x, y }) }),
  getSpotScore: () => request('/spot/score'),
};
