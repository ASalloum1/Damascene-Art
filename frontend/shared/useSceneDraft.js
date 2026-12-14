// R-IMG handleImagesChange. Match the input used for generation even when a
// different source is picked later. Saved scenes have their own publication lifecycle.
import { useState } from 'react';

export function useSceneDraft(images, keepPublished = false) {
  const [scene, setScene] = useState(null);
  const [cleared, setCleared] = useState(false);
  const [sourceImageId, setSourceImageId] = useState(null);
  const active = (id) => images.some((image) => image.id === id && image.reviewChange !== 'removed');

  if (sourceImageId != null && !active(sourceImageId)) setSourceImageId(null);
  if (scene && !keepPublished && !active(scene.generatedFrom)) {
    setScene(null);
    setCleared(true);
  }

  function select(id) {
    setSourceImageId(id);
    setCleared(false);
  }

  function generated(next, source) {
    setScene({ ...next, generatedFrom: source.id });
    setCleared(false);
  }

  return { scene, generated, sourceImageId, select, cleared };
}
