# Timeline Implementation Plan

**Goal:** Turn Lists into Timeline: plans whose items may have a date and
time, shown in order with Now and Next.

**Architecture:** Two nullable columns on `list_items`; same API addresses;
pure client logic for grouping and highlights.

**Spec:** `docs/superpowers/specs/2026-12-21-timeline-design.md`

## Constraints

- No existing row is changed, hidden or deleted. No new dependencies.
- The server never decides what "now" is.
- Do not commit or push unless the user asks. Leave the photo booth alone.

## Review focus

- An old populated database, started twice: nothing lost, no error.
- Only a date or only a time: refused, item unchanged.
- Impossible dates (2027-02-30): refused.
- Ticking a timed item, then "Clear checked": the item stays.
- A page left open past an item's time, or past midnight: highlights move.

## Task 1: Database and server

Files: `server/schema.sql`, `server/db.js`, `server/routes/lists.js`;
tests `server/__tests__/db.test.js` (new), `lists.test.js`.

- [x] Failing tests: upgrade, validation, order, edit, tick, clear, overview.
- [x] `list_items.on_date TEXT`, `at_time TEXT`; `addMissingColumns(db)` in
      `db.js`.
- [x] `POST /:id/items` takes `{ text, on_date?, at_time? }`.
- [x] `PUT /:id/items/:itemId` takes `{ checked }` or
      `{ text, on_date, at_time }`.
- [x] `GET /` adds `first_date`, `last_date`. `GET /:id` returns timed items
      first (date, time, id), then untimed in the existing order.
- [x] `clear-checked` only removes rows where `on_date IS NULL`.

## Task 2: Client logic

Files: `client/src/pages/timelineLogic.js`; test `timelineLogic.test.js`.

- [x] `formatTime('13:00')` → `1:00 PM`; `formatDay(key, now)`;
      `dateRangeLabel(first, last)`.
- [x] `splitTimeline(items)` → `{ timed, anytime }`; `groupByDay(timed)` →
      `[{ date, items }]`, sorting again itself.
- [x] `findNowAndNext(timed, now)` → `{ nowIds: Set, nextIds: Set }`.

## Task 3: Screens

Files: `App.jsx`, `Icons.jsx` (`TimelineIcon`), `api.js`,
`pages/Timeline.jsx` and `components/PlanDetail.jsx` (renamed from
`Lists.jsx` and `ListDetail.jsx`), `components/PlanItemForm.jsx` (new, used
for add and edit), `index.css`.

- [x] Build the screens; refresh the clock every 15 seconds and on return.

## Task 4: Verify

- [x] All tests and a production build.
- [x] Real browser, two logins, 375px and desktop, starting from a database
      made by the old code with lists in it.
