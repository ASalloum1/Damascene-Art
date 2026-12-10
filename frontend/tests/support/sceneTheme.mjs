// A scene theme's names for E2E steps that choose a theme. They come from the scene
// service's own ai-services/scene-generation/app/themes.py, which the stacks'
// stand-ins serve too (#230), so a renamed theme changes the tests with it.
import { sceneThemes } from '../../../tools/dev/scene-themes.mjs';

/** `{ id, name_en, name_ar }` of theme `id`; throws when the service has no such theme. */
export function sceneTheme(id) {
  const theme = sceneThemes().find((entry) => entry.id === id);
  if (!theme) throw new Error(`sceneTheme: the scene service has no theme "${id}"`);
  return theme;
}
