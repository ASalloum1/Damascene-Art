// PROTOTYPE ONLY (#252): the scene editor's wiring for variants B and C: useSceneEditor (the
// same hook variant A uses), plus the slow notice and the owner's forced ?state= views. Only
// the forced views use stand-in data (a real catalog photo as the source and canned
// outcomes), marked on screen by ForcedStateRibbon. No forced view calls the scene service.
import { useMemo } from 'react';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useSceneEditor } from '../../SceneEditor/useSceneEditor.js';
import { describeSceneError } from '../../SceneEditor/sceneEditorCopy.js';
import { useSlowFlag } from '../shared/useSlowFlag.js';
import { useStandInPhoto } from '../shared/useStandInPhoto.js';
import { useAuthPreferences } from '../../../../../shared/authPreferencesContext.js';
import { getSceneEditor252Copy } from './sceneEditor252Copy.js';

const SCENE_STATES = ['loading', 'slow', 'empty', 'unavailable', 'limit', 'error'];
// A scene normally takes 5 to 30 seconds (sceneEditorCopy.resultLoadingSub).
const SLOW_SCENE_MS = 30000;
const FORCED_ERRORS = { unavailable: 'scene.unavailable', limit: 'rate_limited', error: 'unknown' };

export function useSceneScreen(props) {
  const editor = useSceneEditor(props);
  const { preferences } = useAuthPreferences();
  const extra = getSceneEditor252Copy(editor.english);
  const forcedState = usePrototypeState(SCENE_STATES);
  const standIn = useStandInPhoto(Boolean(forcedState));
  const liveSlow = useSlowFlag(editor.generating, SLOW_SCENE_MS);

  const liveSource = editor.sourceType === 'upload' ? editor.uploadPreviewUrl : editor.catalogProduct?.image ?? null;
  const view = {
    source: liveSource,
    generating: editor.generating,
    slow: liveSlow,
    result: editor.currentResult,
    history: editor.previousGenerations,
    error: editor.error,
    errorCode: editor.errorCode,
  };
  if (forcedState) {
    view.source = standIn?.image ?? null;
    view.generating = forcedState === 'loading' || forcedState === 'slow';
    view.slow = forcedState === 'slow';
    view.result = null;
    if (forcedState === 'empty') view.history = [];
    const code = FORCED_ERRORS[forcedState];
    view.error = code ? describeSceneError({ errorCode: code }, editor.english) : null;
    view.errorCode = code ?? null;
  }

  // The shared English placeholder says "piece"; B and C say "product".
  const t = useMemo(() => ({ ...editor.t, promptPlaceholder: extra.promptPlaceholder }), [editor.t, extra.promptPlaceholder]);
  return { ...editor, t, theme: preferences.theme, extra, forcedState, view };
}
