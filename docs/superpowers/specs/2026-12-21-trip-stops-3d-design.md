# Trip Stops in 3D, with Photos — Design

Status: approved by the user on 2026-12-21 and built. Extends
`2026-12-21-trip-map-design.md`.

## Purpose

When the trip map reaches a stop, show the place: tilt into 3D, circle it
slowly, and bring up a real photo.

## Decided by the user

- 3D buildings on the free map plus real photos, rather than Google's
  realistic 3D.

## Proposed (our calls, for the user to correct)

- **At each stop while playing:** the map glides in, tilts, buildings rise,
  and the view circles slowly. After about a second the photo pops up. The
  stop lasts about 6 seconds with a photo and 4 without (3 today). Then the
  photo closes, the map flattens and travels on.
- **When paused at a stop:** the photo stays and the circling stops.
- **The photo:** appears as a framed card over the upper part of the map,
  swinging in with a gentle 3D tilt and a slow zoom. The stop's marker stays
  visible below it. Tapping the photo hides it, to see the buildings; tapping
  a small photo button brings it back.
- **Which photo, in order:**
  1. One picked from the Photos tab, for that item.
  2. Otherwise, a Wikipedia photo of a place with that exact name.
  3. Otherwise none, just the 3D view.
- **Picking one:** once an item has a place, its form gets a Photo choice:
  Automatic, Choose from our photos, or No photo. Either person can use any
  photo in the Photos tab. If that photo is later deleted, the stop goes
  back to Automatic.
- **Not the nearest photo:** testing showed Wikipedia's nearest article can
  be wrong or upsetting (beside Brooklyn Bridge, one is about a shooting).
  So the article must have the place's own name (or be Wikipedia's redirect
  for it, such as MoMA) and be within 2 km. Fewer photos, but the right ones.
- **Credit:** Wikipedia photos show the photographer and licence with a
  link, which their licences require.
- **Whole trip view:** stays flat, seen from above.
- **Reduced motion:** 3D view without circling, tilting or swinging.
- **Slow phones:** if the map cannot draw smoothly at a stop, circling is
  skipped for the rest of that trip.

## Not included

Realistic 3D buildings, turning a photo into a 3D model, several photos per
stop, uploading a photo from the Timeline (use the Photos tab first),
restaurant or hotel photos from paid services.

## Approaches

1. **3D buildings from the current map, plus photos (chosen).** Free. The
   map data already holds building heights, so there is no new library.
2. Google Photorealistic 3D. Most realistic, but needs a payment card, may
   cost money and is heavy on phones.
3. Photos only, flat map. Simplest, but not the 3D asked for.

## Outside services

- **Wikipedia and Wikimedia Commons**, new. Our server sends only place
  names, in one request for the whole trip, when the trip map is opened.
  Phones then load the chosen pictures straight from Wikimedia.
- They limit bursts of requests (seen in testing), so results, including
  "nothing found", are kept in the database for 30 days. If the service is
  busy, the trip plays without those photos and tries again next time.
- The user's own photos never leave the site.

## Technical notes

- `list_items` gains nullable `photo_id` and `photo_mode` (null for
  automatic, `own`, `none`), through `addMissingColumns`. A new
  `place_photos` table holds the Wikipedia results.
- `GET /api/lists/:id/stop-photos` returns the photo for each placed item.
  The server only accepts picture and credit addresses on Wikimedia hosts
  over https, and credit text is stripped to plain text.
- Deleting a photo needs no change to the Photos code: a missing photo is
  treated as Automatic when read.
- Pure functions, tested without a map or network: choosing the photo,
  matching articles, and timing of a stop.

## Testing

- Upgrade of a populated database that already has places.
- Server tests with a fake Wikipedia: matching, distance, redirects,
  ambiguous names, missing credit, busy service, caching.
- Real browser at phone and desktop widths, two logins, temporary database:
  own photo, Wikipedia photo, none, pause, jump, close mid-stop, deleted
  photo, reduced motion.
