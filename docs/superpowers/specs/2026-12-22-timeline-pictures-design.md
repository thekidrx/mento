# Your own pictures on the timeline

Status: chosen by the user on 2026-12-22 and built. Replaces the photo part of
[2026-12-21-trip-stops-3d-design.md](2026-12-21-trip-stops-3d-design.md); the
Wikipedia photos are gone.

## Decided by the user

- Pictures show both under the item in the timeline and at its stop on the trip map.
- An item holds several, up to 10.
- A picture added from the timeline also goes into Photos. Deleting it in
  Photos removes it from the timeline.

## How it works

- `list_item_photos` links items to photos, in the order chosen. The API sends
  each item with its `photos` and accepts `photo_ids`; leaving it out of an
  edit keeps the pictures as they are.
- New files are uploaded only when the item is saved, so cancelling leaves
  nothing behind. If one fails, those already added are not added twice.
- Taking a picture off an item, or deleting the item, keeps it in Photos.
- Any item can have pictures; the trip map shows those with a date, time and place.
- On the map the pictures play one after another. Each one's time starts when
  it has finished appearing, and one that takes over 10 seconds is passed over.
  Turning them by hand pauses the trip.
- On the first start, a photo picked with the earlier version is moved to the
  new table, and the old columns and the Wikipedia cache are removed.
