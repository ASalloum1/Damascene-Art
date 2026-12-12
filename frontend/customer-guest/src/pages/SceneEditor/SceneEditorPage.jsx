// SceneEditorPage — customer-side AI image edit shell.
//
// PROTOTYPE ONLY (#252 round 6): the owner compares two designs. ?variant=A (the default) is
// A′, the current page with the owner's three notes; ?variant=D is a redesign from scratch;
// ?variant=R2 keeps round 2 reachable until the owner picks. The state and wiring stay in
// useSceneEditor.js (network calls in src/api/sceneEditor.js); the designs live in
// pages/prototype-252/scene-editor/ until #255 ports the chosen one here. ?state= forces the
// loading, slow, empty, unavailable, limit and error views.
import { lazy } from 'react';
import { createVariantPage } from '../../prototype/createVariantPage.jsx';
import SceneEditorA2 from '../prototype-252/scene-editor/SceneEditorA2.jsx';

const SCENE_EDITOR_STATES = ['loading', 'slow', 'empty', 'unavailable', 'limit', 'error'];
const SceneEditorVariants = createVariantPage('scene-editor', [
  { key: 'A', name: { ar: 'A′: الحالية مع ملاحظاتك', en: 'A′: current with your notes' }, Component: SceneEditorA2 },
  { key: 'D', name: { ar: 'D: تصميم جديد من الصفر', en: 'D: redesigned from scratch' }, Component: lazy(() => import('../prototype-252/scene-editor/SceneEditorD.jsx')) },
  { key: 'R2', name: { ar: 'الجولة الثانية', en: 'Round 2' }, Component: lazy(() => import('../prototype-252/scene-editor/SceneEditorRound2.jsx')) },
], { states: SCENE_EDITOR_STATES });

export default function SceneEditorPage(props) {
  return <SceneEditorVariants {...props} />;
}
