# Photo Booth — Design

Status: approved and built on 2026-12-21.

## Purpose

Add a photo booth to R&S Web that both people use at the same time, each
on their own device. They pose to one shared countdown, and the site
joins their pictures into a single photo strip that is revealed to both
with an animation.

Success looks like: both open the booth, tap ready, and about 20 seconds
later watch the same strip slide out, with no setup beyond allowing the
camera.

It has failed, even if it technically works, if the two countdowns feel
out of step, if one person's shots go missing without explanation, or if
someone sees the other's poses before the reveal.

## Decided by the user

- Both partners take photos on their own end, with animation.
- Both are in the booth at the same time, live.
- Neither sees the other's poses until the strip comes out.

## Suggested by the designer, not yet questioned

- Four shots each, side by side: one column per person, one row per shot.
- The booth opens from a "Photo booth" button on the Photos page. A sixth
  tab would crowd the menu on a phone.
- A strip is saved only when one of them presses Save.
- Preview is mirrored, like a mirror. The finished strip is not, so
  writing on clothes reads the right way round.
- No sound.

## Not included

Live video of each other, filters, stickers, choice of layout, uploading
an existing picture, using the booth alone, and notifying the other
person that you are waiting. Any of these can be added later.

## What the user sees

**1. Waiting**
- Own mirrored camera preview, framed as a booth with open curtains.
- Two name badges: "Not here yet", "In the booth" or "Ready".
- An "I'm ready" button, which can be undone until both are ready. It is
  disabled until the camera is working.
- "Leave booth" returns to the Photos timeline.

**2. Posing**
- Starts by itself 2 seconds after both are ready.
- For each shot: a large 3, 2, 1, then a white flash and "1 of 4". There
  are 1.5 seconds between a flash and the next countdown.
- Only the person's own camera is visible.

**3. Developing**
- The curtains close, with "Developing your strip…", until all eight
  shots have arrived.

**4. The strip**
- The strip slides out of a slot, and its pictures fade from pale and
  washed out to full colour, row by row.
- The strip is white, with "R&S" and the date at the bottom.
- Buttons: "Save to Photos", "Download" and "Take another".
- When either person saves, both see "Saved to Photos".
- "Take another" returns that person to Waiting; a new round needs both.

With reduced motion turned on, the flash, curtains, slide and developing
effect are replaced by simple fades. The countdown numbers remain.

**When something goes wrong**
- Camera blocked, missing or in use: a message saying which, how to fix
  it, and a "Try again" button.
- Partner leaves or disconnects while posing: "Sam left the booth." and
  back to Waiting. That round's shots are discarded.
- Shots have not all arrived 30 seconds after the last flash: "Some
  photos didn't arrive. Try again?" and back to Waiting.
- A person's own connection drops: "Reconnecting…" until it recovers.
- The booth is opened twice by one person: the newest one takes over and
  the older says "The booth is open on another device."

## Approaches

**What each person sees while posing**
- *Surprise at the end* — chosen by the user. Most reliable, light on the
  Pi, and makes the reveal the high point.
- *Small live preview* — easier to match poses, but more traffic through
  the Pi and it spoils the reveal.
- *Full live video* — closest to being together, but the most work, and
  some networks would need a separate relay service.

**Keeping the two devices in step** (designer's call)
- *Check in once a second* — chosen. Each open booth asks the server for
  the current state every second. The server sets the start time ahead,
  so a check-in delay does not affect when the flash fires. It uses plain
  requests like the rest of the site, and doubles as "who is here".
- *A held-open connection (WebSocket or server-sent events)* — reacts
  faster, but needs reconnect handling and gains nothing here because the
  countdown is scheduled in advance.

## Server

New `server/boothState.js` (pure logic, clock passed in) and
`server/routes/booth.js`, mounted at `/api/booth` after `requireAuth`
with its own 8 MB JSON parser, before the default parser, as Photos is.

Booth state lives in memory only. A restart empties the booth, which the
devices treat as an interrupted round. There is one booth, one server
process and two people. No database change is needed.

**Phases:** `waiting` → `posing` → `developing` → `done`. Failure or
departure during posing or developing returns to `waiting` with a reason.

| Route | Purpose |
|---|---|
| `POST /enter` `{ deviceId }` | Join; replaces this person's older device |
| `POST /sync` `{ deviceId }` | Check in; returns the state below |
| `POST /ready` `{ deviceId, ready }` | Set or undo ready |
| `POST /leave` `{ deviceId }` | Leave at once |
| `POST /rounds/:id/shots/:n` `{ deviceId, image }` | Upload own shot 0–3 |
| `GET /rounds/:id/shots/:userId/:n` | Fetch a shot |
| `POST /rounds/:id/save` `{ image, thumb, taken_on }` | Save the strip |

State contains `serverNow`, `phase`, `people` (id, name, present, ready),
`reason`, and `round` (`id`, `startAt`, `savedPhotoId`).

Rules:
- A person who has not checked in for 10 seconds has left. This is
  evaluated on each request; there are no background timers.
- Both ready creates a round with a random id and `startAt` = now + 2 s.
- Flash `n` fires at `startAt + 3000 + n × 4500` milliseconds.
- Shots cannot be fetched, by anyone, until all eight have arrived. This
  is enforced on the server, so the surprise cannot be spoiled.
- Repeating an upload of the same shot succeeds without changing it, so
  a device can safely retry.
- Shots must be JPEGs of 600 KB or less, checked with `decodeJpeg`.
- Shots are never written to disk. They are dropped when the next round
  starts, or 10 minutes after the round is done.
- A finished round remains available to someone who disconnects or
  leaves after it is done.
- Only an old or replaced device gets 409. Unknown rounds give 404, and
  shots requested early give 409 with a different message.

**Saving.** The file-and-row code in `routes/photos.js` moves to a shared
`server/photoStore.js`, used by both routes. Saving the same round twice
returns the existing photo, so both pressing Save makes only one. The
strip is an ordinary photo, captioned "Photo booth", belonging to whoever
saved it; the existing edit, delete and backup rules apply.

## Client

- `pages/Booth.jsx`: the screen, chosen by phase.
- `components/useBooth.js`: check-ins, clock offset and actions.
- `components/useCamera.js`: starts the front camera without audio, and
  always stops it on leaving, so the camera light goes off.
- `components/BoothStrip.jsx`: the reveal and its buttons.
- `pages/boothLogic.js`: pure, tested helpers for clock offset, the
  countdown at a given moment, crop area and strip layout.
- `pages/boothStrip.js`: draws the strip on a canvas.
- `Photos.jsx`, `api.js`, `Icons.jsx`, `index.css`: entry button, calls,
  icon and styles using the existing colours and fonts.

**Clock.** Each check-in estimates the difference between the device and
server clocks, using the midpoint of the request. The estimate from the
quickest recent request is used. The goal is both flashes within about
a quarter of a second on an ordinary connection.

**Shots.** Each is cropped from the centre to 4:3, at most 960×720, JPEG
quality 0.85, and uploaded right after its flash while posing continues.
Failed uploads retry until the round ends.

**Strip.** Each device builds it from the same eight shots with the lower
user id on the left, so both look the same. It is at most 2000 pixels on
its longer side, and is saved with a normal 480-pixel thumbnail.

**A device that misses a flash by over a second**, such as a phone whose
owner switched apps, leaves the round instead of sending a late picture.

The screen is kept awake in the booth where the browser supports it.
Cameras only work over HTTPS or on localhost. The Cloudflare address is
HTTPS, so nothing changes in deployment.

## Testing

- Server unit tests with a controlled clock: joining, replacing a device,
  ready and undo, start time, timeouts, departure, late shots, expiry.
- Route tests with two logged-in people: a full round, the ban on early
  viewing, bad and oversized images, retries, double save, logged out.
- Existing Photos tests must pass unchanged after the shared code moves.
- Client unit tests for every helper in `boothLogic.js`.
- By hand: two separate browser sessions with a simulated camera, through
  a full round and each failure, at phone and desktop widths.
- Only the user can check real phones with real cameras.
