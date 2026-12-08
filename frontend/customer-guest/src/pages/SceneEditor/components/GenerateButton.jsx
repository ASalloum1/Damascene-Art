// GenerateButton — the primary CTA with a visible 5s throttle.
//
// The 5-second floor is the wiring-checklist client-side throttle from
// `docs/scene-generation-integration.md` §7. We render the countdown
// in-place so the user always understands why the button is disabled.

import { Sparkles, Loader2 } from 'lucide-react';
import { sceneEditorCopy } from '../sceneEditorCopy.js';
import styles from '../SceneEditor.module.css';

export function GenerateButton({
  onClick,
  disabled = false,
  generating = false,
  throttleRemaining = 0,
  t = sceneEditorCopy(false),
}) {
  const isThrottled = throttleRemaining > 0;
  const blocked = disabled || generating || isThrottled;

  let label;
  let icon;
  if (generating) {
    label = t.generating;
    icon = <Loader2 size={18} className={styles.spinIcon} aria-hidden="true" />;
  } else if (isThrottled) {
    label = t.wait(throttleRemaining);
    icon = <Sparkles size={18} aria-hidden="true" />;
  } else {
    label = t.generate;
    icon = <Sparkles size={18} aria-hidden="true" />;
  }

  return (
    <button
      type="button"
      className={styles.generateBtn}
      onClick={onClick}
      disabled={blocked}
      aria-busy={generating ? 'true' : 'false'}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export default GenerateButton;
