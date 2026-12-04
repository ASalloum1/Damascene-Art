export const CAMERA_PREFERENCE_KEY = 'damascene.phone-camera.v1';

const rearCamera = { facingMode: { ideal: 'environment' } };
const quality = { width: { ideal: 1280 }, height: { ideal: 960 } };

function stopStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function getPreference(storage) {
  try {
    const value = JSON.parse(storage?.getItem(CAMERA_PREFERENCE_KEY) || 'null');
    return value?.version === 1 && typeof value.deviceId === 'string' && value.deviceId.length > 0
      ? value.deviceId
      : null;
  } catch {
    return null;
  }
}

export function rememberSuccessfulCamera(storage, source) {
  if (!source?.deviceId || source.facingMode === 'user') return false;
  try {
    storage?.setItem(CAMERA_PREFERENCE_KEY, JSON.stringify({ version: 1, deviceId: source.deviceId }));
    return Boolean(storage);
  } catch {
    return false;
  }
}

export function getCameraSource(stream) {
  try {
    const { deviceId, facingMode } = stream.getVideoTracks()[0]?.getSettings?.() || {};
    return { deviceId, facingMode };
  } catch {
    return {};
  }
}

function isQualityConstraintError(error) {
  return error?.name === 'OverconstrainedError' && ['width', 'height'].includes(error.constraint);
}

function isPreferredDeviceUnavailable(error) {
  return error?.name === 'NotFoundError'
    || (error?.name === 'OverconstrainedError' && error.constraint === 'deviceId');
}

async function requestSource(mediaDevices, deviceId, includeQuality, isCurrent) {
  const video = deviceId
    ? { deviceId: { exact: deviceId }, ...(includeQuality ? quality : {}) }
    : { ...rearCamera, ...(includeQuality ? quality : {}) };

  let stream;
  try {
    stream = await mediaDevices.getUserMedia({ video });
  } catch (error) {
    if (!includeQuality || !isQualityConstraintError(error) || !isCurrent()) throw error;
    stream = await mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : rearCamera });
  }

  if (!isCurrent()) {
    stopStream(stream);
    return null;
  }
  return stream;
}

function isFrontFacing(stream) {
  return getCameraSource(stream).facingMode === 'user';
}

export async function openScannerCamera(mediaDevices, storage = globalThis.localStorage, isCurrent = () => true) {
  const preferredDeviceId = getPreference(storage);
  let usedPreferredDevice = false;
  let stream;

  if (preferredDeviceId) {
    try {
      stream = await requestSource(mediaDevices, preferredDeviceId, true, isCurrent);
      usedPreferredDevice = Boolean(stream);
      const selectedDeviceId = getCameraSource(stream).deviceId;
      if (selectedDeviceId && selectedDeviceId !== preferredDeviceId) {
        stopStream(stream);
        stream = null;
        usedPreferredDevice = false;
      }
    } catch (error) {
      if (!isCurrent()) return null;
      if (!isPreferredDeviceUnavailable(error)) throw error;
    }
    if (!stream && !isCurrent()) return null;
  }

  if (!stream) stream = await requestSource(mediaDevices, null, true, isCurrent);
  if (!stream) return null;

  if (isFrontFacing(stream)) {
    stopStream(stream);
    if (!usedPreferredDevice || !isCurrent()) throw new Error('Rear-facing camera unavailable');
    stream = await requestSource(mediaDevices, null, true, isCurrent);
    if (!stream) return null;
    if (isFrontFacing(stream)) {
      stopStream(stream);
      throw new Error('Rear-facing camera unavailable');
    }
  }

  const track = stream.getVideoTracks()[0];
  try {
    if (track?.getCapabilities?.().focusMode?.includes('continuous')) {
      const constraints = track.getConstraints();
      await track.applyConstraints({ ...constraints, advanced: [...(constraints.advanced || []), { focusMode: 'continuous' }] });
    }
  } catch {
    // Optional autofocus must not prevent an otherwise usable camera.
  }

  if (!isCurrent()) {
    stopStream(stream);
    return null;
  }
  return stream;
}
