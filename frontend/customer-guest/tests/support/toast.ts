import type { Screen } from 'e2e';

/**
 * The customer Toast (src/components/Toast.jsx) holding `text`. Toasts render in a portal
 * on document.body, outside <main>, so a test can tell an operation error (Toast) from a
 * field or load error (inside <main>) by where the text appears (#243 round 2).
 */
export function toast(screen: Screen, text: string) {
  return screen.getByRole('alert').filter({ hasText: text });
}
