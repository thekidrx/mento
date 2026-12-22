# Trip Map — Design

Status: approved by the user on 2026-12-21 and built. Extends
`2026-12-21-timeline-design.md`.

## Purpose

Let a plan such as "NYC trip" be watched as an animation: a map that travels
from stop to stop in time order.

## Decided by the user

- An animated map, rather than Google Street View pictures or a Google 3D
  flyover.

## Proposed (our calls, for the user to correct)

- **Adding a place:** the item form gets an optional Place field. Typing a
  name or address and pressing Find lists up to five matches; tapping one
  chooses it. It can be changed or removed. Existing items have no place
  and keep working.
- **Trip map button:** appears on a plan once two timed items have places.
  With one, a hint says to add another.
- **The map:** opens filling the screen, showing all stops, numbered in time
  order and joined by a dotted line. Items without a place or a time are
  not on the map.
- **Playing:** Play starts at stop 1. The map glides to each stop while a
  solid line and a marker travel along the route. On arrival a card shows
  the number, day, time and what you are doing, for about three seconds.
  At the end the map zooms out to the whole trip, with Play again.
- **Controls:** Play/Pause, Back, Next and Close. Tapping a numbered stop
  jumps there. The screen stays on the same stop when paused.
- **Now:** the stop that is Now on the timeline is highlighted.
- **Lines, not directions:** stops are joined by gentle curves, not roads or
  subway routes.
- **Same place twice in a row:** the card changes; the map stays put.
- **Reduced motion:** if the phone asks for less animation, the map jumps
  between stops instead of gliding.
- **If the map cannot load:** a plain message, and the timeline still works.

## Not included

Photos at stops (a good next step), Google images, turn-by-turn routes,
travel times, live location, offline maps, saving the animation as a video.

## Approaches

1. **MapLibre with OpenFreeMap (chosen).** Free, no account or key, smooth
   zooming. Adds one sizeable library, loaded only when the map is opened.
2. Leaflet with picture tiles. Smaller, but zooming between stops is jerky.
3. Google Maps. Familiar look, but needs an account with a payment card.

## Outside services

- **OpenFreeMap** supplies the map. Phones contact it directly, so it can
  see which areas are viewed. Free, no request limits, no guarantees.
- **Photon (komoot)** finds places. Our server asks on the user's behalf,
  only when Find is pressed, sending only the search text. Results are
  remembered briefly so repeats are not sent. "Extensive usage will be
  throttled"; two people searching by hand is light use.
- Plan names, item text, dates and accounts are never sent to either.
- The "OpenStreetMap" credit must stay visible on the map and beside the
  search results.

## Technical notes

- `list_items` gains nullable `place_name`, `place_lat`, `place_lng`, added
  by the existing `addMissingColumns`. The three are saved together or not
  at all, and coordinates must be in range.
- New signed-in route `GET /api/places?q=` with a time limit, a response
  size cap and a plain error if the search service is down. Tests use a
  fake service.
- Editing an item without sending a place leaves its place alone.
- Pure client functions, tested without a map: choosing and numbering stops,
  the curve between two points (including across the date line), and the
  play/pause/next steps.

## Testing

- Upgrade of a populated database that already has Timeline dates.
- Server and client tests for the points above.
- Real browser at phone and desktop widths, two logins, temporary database,
  including play, pause, jump, close midway and no map connection.
