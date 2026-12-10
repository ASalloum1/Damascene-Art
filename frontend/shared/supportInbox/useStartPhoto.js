// Photo state for the «محادثة دعم جديدة» form. Kept apart from the reply box's photo
// so the two never cross-wire. Checks the server's own rule (JPEG, PNG or WebP, at
// most 5120 KB) and never resizes or recompresses.

import { useCallback, useEffect, useRef, useState } from 'react';

export const START_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const START_PHOTO_MAX_BYTES = 5120 * 1024;
const ACCEPTED_TYPES = new Set(START_PHOTO_ACCEPT.split(','));

const sizeFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export function formatPhotoSize(bytes, english) {
  if (bytes < 1024 * 1024) {
    const kilobytes = sizeFormat.format(Math.max(1, Math.round(bytes / 1024)));
    return english ? `${kilobytes} KB` : `${kilobytes} كيلوبايت`;
  }
  const megabytes = sizeFormat.format(bytes / (1024 * 1024));
  return english ? `${megabytes} MB` : `${megabytes} ميغابايت`;
}

export function photoErrorText(error, english) {
  if (!error) return null;
  if (error.kind === 'type') {
    return english
      ? 'Only JPEG, PNG or WebP images can be attached. Choose another file.'
      : 'تُقبل صور JPEG أو PNG أو WebP فقط. اختر ملفاً آخر.';
  }
  // Round up, so a photo just over the limit never reads as "5 MB".
  const megabytes = sizeFormat.format(Math.ceil((error.bytes / (1024 * 1024)) * 10) / 10);
  return english
    ? `This photo is ${megabytes} MB; the limit is 5 MB. Choose a smaller photo.`
    : `حجم هذه الصورة ${megabytes} ميغابايت، والحد 5 ميغابايت. اختر صورة أصغر.`;
}

/**
 * The start form's photo. `inputRef` is the form's file input, which the hook clears
 * after every pick so choosing the same file again still fires `change`.
 */
export function useStartPhoto(inputRef) {
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState(null);
  const previewUrlRef = useRef(null);

  // The preview URL is made and revoked with the file it shows, in the handlers below.
  const replacePhoto = useCallback((file) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const previewUrl = file ? URL.createObjectURL(file) : null;
    previewUrlRef.current = previewUrl;
    setPhoto(file ? { file, previewUrl } : null);
  }, []);

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
  }, []);

  const resetInput = useCallback(() => {
    if (inputRef.current) inputRef.current.value = '';
  }, [inputRef]);

  const clear = useCallback(() => {
    replacePhoto(null);
    setError(null);
    resetInput();
  }, [replacePhoto, resetInput]);

  /** Validates a picked or dropped file; a refused file keeps the previous photo. */
  const choose = useCallback((candidate) => {
    resetInput();
    if (!candidate) return;
    if (!ACCEPTED_TYPES.has(candidate.type)) {
      setError({ kind: 'type' });
      return;
    }
    if (candidate.size > START_PHOTO_MAX_BYTES) {
      setError({ kind: 'size', bytes: candidate.size });
      return;
    }
    replacePhoto(candidate);
    setError(null);
  }, [replacePhoto, resetInput]);

  const openPicker = useCallback(() => inputRef.current?.click(), [inputRef]);

  return {
    file: photo?.file ?? null,
    previewUrl: photo?.previewUrl ?? null,
    error,
    choose,
    clear,
    openPicker,
  };
}
