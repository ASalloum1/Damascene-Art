// Photo state for the «محادثة دعم جديدة» form (#230). Kept separate from the reply
// composer's photo so the two never cross-wire. Checks the server's own rule
// (JPEG, PNG or WebP, at most 5120 KB) and never resizes or recompresses.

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
  const size = formatPhotoSize(error.bytes, english);
  return english
    ? `This photo is ${size}; the limit is 5 MB. Choose a smaller photo.`
    : `حجم هذه الصورة ${size}، والحد 5 ميغابايت. اختر صورة أصغر.`;
}

export function useStartPhoto() {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const resetInput = () => {
    if (inputRef.current) inputRef.current.value = '';
  };

  const attach = useCallback((next) => {
    setFile(next);
    setError(null);
  }, []);

  const showError = useCallback((nextError) => setError(nextError), []);

  const clear = useCallback(() => {
    setFile(null);
    setError(null);
    resetInput();
  }, []);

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
    setFile(candidate);
    setError(null);
  }, []);

  const openPicker = useCallback(() => inputRef.current?.click(), []);

  // The object URL is revoked in an effect, so hide it on the render where the file is already gone.
  return { file, previewUrl: file ? previewUrl : null, error, inputRef, choose, attach, showError, clear, openPicker };
}
