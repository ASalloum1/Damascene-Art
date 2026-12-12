// SceneEditorPage — customer-side AI image edit shell.
//
// PROTOTYPE ONLY (#252 round 2): the owner chose a second round on the current page with
// variant C's image box, so the page renders that design. The state and wiring stay in
// useSceneEditor.js (network calls in src/api/sceneEditor.js); the design lives in
// pages/prototype-252/scene-editor/SceneEditorRound2.jsx until #255 ports it here.
// App.jsx already loads this page lazily, so the design is a plain import (no second chunk).
import SceneEditorRound2 from '../prototype-252/scene-editor/SceneEditorRound2.jsx';

export default function SceneEditorPage(props) {
  return <SceneEditorRound2 {...props} />;
}
