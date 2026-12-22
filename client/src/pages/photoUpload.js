import { api } from '../api';
import { resizeToJpeg } from './imageResize';
import { PHOTO_MAX_SIDE, PHOTO_QUALITY, THUMB_MAX_SIDE, THUMB_QUALITY } from './photosLogic';

// Shrinks an image file and adds it to Photos. Resolves to the saved photo.
export async function uploadPhotoFile(file, details) {
  const image = await resizeToJpeg(file, PHOTO_MAX_SIDE, PHOTO_QUALITY);
  const thumb = await resizeToJpeg(file, THUMB_MAX_SIDE, THUMB_QUALITY);
  return api.uploadPhoto({ image, thumb, ...details });
}
