const rearCamera = { facingMode: 'environment' };

export async function openScannerCamera(mediaDevices) {
  let stream;
  try {
    stream = await mediaDevices.getUserMedia({ video: { ...rearCamera, width: { ideal: 1280 }, height: { ideal: 960 } } });
  } catch (error) {
    if (error.name !== 'OverconstrainedError') throw error;
    stream = await mediaDevices.getUserMedia({ video: rearCamera });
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
  return stream;
}
