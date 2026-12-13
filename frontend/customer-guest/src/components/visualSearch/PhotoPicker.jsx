// PhotoPicker: the visual-search page's photo inputs (#252, design C): a drop target that is
// also the "choose a photo" button, and a camera button for phones. The search hook
// validates the file (type, 10 MB), so this only hands it over.
import { useRef, useState } from 'react';
import { Camera, ImageUp } from 'lucide-react';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export function PhotoPicker({ copy, extra, onFile, className, dropClassName, activeClassName, children, cameraClassName }) {
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const take = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  };

  return (
    <div className={className}>
      <button
        type="button"
        className={`${dropClassName} ${dragging ? activeClassName : ''}`}
        aria-label={copy.dropZoneLabel}
        onClick={() => fileRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files?.[0];
          if (file) onFile(file);
        }}
      >
        {dragging ? <span>{extra.dropHere}</span> : children}
      </button>
      <button type="button" className={cameraClassName} onClick={() => cameraRef.current?.click()}>
        <Camera size={18} aria-hidden="true" />
        <span>{copy.takePhoto}</span>
      </button>
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={take} />
      <input ref={cameraRef} type="file" accept={ACCEPT} capture="environment" hidden onChange={take} />
    </div>
  );
}

export const PickerIcon = ImageUp;
