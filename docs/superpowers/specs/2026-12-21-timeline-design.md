# Timeline — Design

Status: approved by the user on 2026-12-21 and built. Extends
`2026-11-09-shared-lists-design.md`.

## Purpose

Turn the Lists tab into **Timeline**: make a plan such as "NYC trip", add
things with a time, and see the day laid out in order, so that opening it
shows what you should be doing at each point.

## Decided by the user

- The tab is called Timeline. Items always show in time order.
- Every existing list and item stays, inside Timeline. Items without a time
  sit in a tickable "Anytime" checklist under the timeline.
- Opening a plan highlights what is Now and what is Next. No phone
  notifications.
- A plan can cover several days. A timed item has a date and a time, and
  items are grouped under day headings.

## Proposed (our calls, for the user to correct)

- **Adding:** one form with what, date and time. Leave date and time empty
  for an Anytime item. One without the other is refused with a plain
  message. After adding, the date stays filled in and the time clears.
- **Editing:** any item's text, date and time can be changed or removed, so
  an old list item can be given a time.
- **Ticking:** timed items can be ticked too. They stay in their place,
  crossed out, with who ticked them.
- **Clear checked:** only removes ticked Anytime items. It never removes
  anything from the timeline.
- **Now:** the latest item today whose time has passed, unless ticked.
  Items with the same time share the highlight. Items have no end time, so
  Now lasts until the next item starts or the day ends.
- **Next:** the earliest unticked item still to come, on any day.
- **Whose clock:** the phone's. Times are stored as typed ("2027-01-15",
  "13:00") with no time zone, so 1:00 PM in New York stays 1:00 PM. The
  server's clock is not used. The highlights update while the page is open.
- **Plan cards:** name, dates if any (for example "Jan 15 – 16") and
  progress. Newest plan first, as today.
- **Sharing:** as today. Both people can change everything, and changes by
  the other person appear on returning to the page or doing something.

## Not included

Phone notifications, end times, links to the Calendar tab, maps, repeating
items, live updating.

## Approaches

1. **Optional date and time on existing list items (chosen).** Nothing
   moves, and old lists work immediately.
2. Separate plan tables. Cleaner names in the code, but existing lists
   would have to be copied across or kept as a second feature.
3. Build on Calendar events. They have dates but no times, and trip details
   would crowd the calendar.

## Technical notes

- `list_items` gains nullable `on_date` (YYYY-MM-DD) and `at_time` (HH:MM,
  24 hour). `schema.sql` covers new databases. `db.js` checks
  `PRAGMA table_info` at startup and adds missing columns with
  `ALTER TABLE ... ADD COLUMN`. This is safe to repeat, changes no rows,
  and the previous version of the site can still use the upgraded database.
- The `/api/lists` addresses stay. Adding and updating an item accept both
  fields, validated together, including real calendar dates. Sending only
  `checked` still works. The overview also returns first and last dates.
- The server sorts timed items by date, time, then id. Grouping by day and
  choosing Now and Next are pure client functions that take the current
  time as an argument.

## Testing

- Upgrade a populated database file with the old tables: all rows survive,
  a second start is harmless.
- Server: validation, sort order, editing, ticking, clear checked leaving
  timed items alone.
- Client: day grouping, Now and Next (ties, ticked items, before, during
  and after a trip, midnight), date and time labels.
- Real browser with two logins at phone and desktop widths, on a temporary
  database.
