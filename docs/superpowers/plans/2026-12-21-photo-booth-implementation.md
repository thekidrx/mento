# Photo Booth Implementation Plan

> **For agentic workers:** execute with superpowers:executing-plans, task by task.

**Goal:** A live two-person photo booth that turns eight shots into one shared strip.

**Architecture:** The server holds one in-memory booth and schedules each round's start time. Devices check in every second, run the countdown from their estimate of the server clock, and upload shots. Each device draws the same strip on a canvas.

**Tech Stack:** Express 4, better-sqlite3, React 18, Vite, Vitest. No new dependencies.

**Spec:** docs/superpowers/specs/2026-12-21-photo-booth-design.md

## Global Constraints

- 4 shots each; start lead 2000 ms; flash n at `startAt + 3000 + n * 4500`.
- Gone after 10 s without a check-in; developing fails 30 s after the last flash.
- Shots: JPEG, at most 600 KB and 960x720, quality 0.85. Memory only, dropped 10 minutes after done.
- Strip: longest side at most 2000 px; caption "Photo booth".
- On Windows run tests with `node node_modules/vitest/vitest.mjs run` (the `&` in the folder name breaks npx).

## Review Focus

- One person opens the booth on two devices: newest wins, older is told (Task 2).
- Partner leaves after the strip is done: the other can still view and save (Task 2).
- Both press Save at once: one photo (Task 3).
- A phone is locked mid-round: the round ends, no late picture (Task 4, `missedFlash`).
- Camera permission arrives after leaving the page: the camera is still stopped (Task 5, by hand).

### Task 1: Shared photo storage
**Files:** create `server/photoStore.js`; modify `server/routes/photos.js`.
**Produces:** `createPhotoStore(db, photosDir)` -> `{ publicPhoto(id), add({ image, thumb, takenOn, caption, userId }) -> photo, filePaths(row) }`; exports `PHOTO_SELECT`, `MAX_IMAGE_BYTES`, `MAX_THUMB_BYTES`.
- [x] Move the code; existing photos tests pass unchanged.

### Task 2: Booth state
**Files:** create `server/boothState.js`, `server/__tests__/boothState.test.js`.
**Produces:** `createBooth({ now })` -> `{ enter, sync, setReady, leave, addShot, getShot, round, markSaved, view }`. Failures throw `BoothError(status, message)`.
- [x] Tests first: ready and undo, start time, replaced device, timeout, departure, hidden shots, repeat upload, late shots, expiry, leaving after done.
- [x] Implement until they pass.

### Task 3: Booth routes
**Files:** create `server/routes/booth.js`, `server/__tests__/booth.test.js`; modify `server/app.js`.
**Consumes:** Tasks 1 and 2.
- [x] Tests first: login required, full round, early viewing refused, bad and oversized images, double save.
- [x] Implement until they pass; full server suite passes.

### Task 4: Client helpers
**Files:** create `client/src/pages/boothLogic.js`, `client/src/__tests__/boothLogic.test.js`; modify `client/src/api.js`.
**Produces:** `bestOffset(samples)`, `countdownAt(startAt, now)`, `missedFlash(startAt, n, now)`, `cropTo(width, height, ratio)`, `stripLayout()`.
- [x] Tests first, then implement.

### Task 5: Booth screens
**Files:** create `pages/Booth.jsx`, `pages/boothStrip.js`, `components/useBooth.js`, `components/useCamera.js`, `components/BoothStrip.jsx`; modify `Photos.jsx`, `imageResize.js`, `Icons.jsx`, `index.css`.
- [x] Build the four phases, errors, animations and reduced motion.
- [x] `vite build` succeeds.

### Task 6: Check in real browsers
- [x] Two sessions with a simulated camera: full round, save, retake, departure, blocked camera, second device, phone width.
