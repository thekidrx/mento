import { SHOT_RATIO, cropTo, stripDate, stripLayout } from './boothLogic';
import { canvasToJpeg, loadImageUrl } from './imageResize';
import { THUMB_MAX_SIDE, THUMB_QUALITY, scaledSize } from './photosLogic';

const SHOT_WIDTH = 960;
const SHOT_QUALITY = 0.85;
const STRIP_QUALITY = 0.9;

function newCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

// Freezes the current camera picture. The drawing happens before the first
// await, so the moment is the one the caller chose.
export function captureShot(video) {
  const crop = cropTo(video.videoWidth, video.videoHeight, SHOT_RATIO);
  const width = Math.round(Math.min(SHOT_WIDTH, crop.width));
  const canvas = newCanvas(width, Math.round(width / SHOT_RATIO));
  canvas
    .getContext('2d')
    .drawImage(
      video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height
    );
  return canvasToJpeg(canvas, SHOT_QUALITY);
}

// shotUrl(column, shot) gives the address of each picture. Resolves to the
// strip and its thumbnail as base64 JPEGs.
export async function buildStrip(shotUrl, date) {
  const { width, height, cells, footerY } = stripLayout();
  const images = await Promise.all(cells.map((cell) => loadImageUrl(shotUrl(cell.column, cell.shot))));
  // The strip is still fine in a fallback font if these do not load.
  await Promise.all([
    document.fonts.load('700 56px Fraunces'),
    document.fonts.load('600 28px Quicksand'),
  ]).catch(() => {});

  const canvas = newCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  cells.forEach((cell, i) => {
    context.drawImage(images[i], cell.x, cell.y, cell.width, cell.height);
  });

  context.textAlign = 'center';
  context.fillStyle = '#c93a74';
  context.font = '700 56px Fraunces, Georgia, serif';
  context.fillText('R&S', width / 2, footerY + 60);
  context.fillStyle = '#6b5560';
  context.font = '600 28px Quicksand, sans-serif';
  context.fillText(stripDate(date), width / 2, footerY + 102);

  const small = scaledSize(width, height, THUMB_MAX_SIDE);
  const thumb = newCanvas(small.width, small.height);
  thumb.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);

  return {
    image: await canvasToJpeg(canvas, STRIP_QUALITY),
    thumb: await canvasToJpeg(thumb, THUMB_QUALITY),
  };
}
