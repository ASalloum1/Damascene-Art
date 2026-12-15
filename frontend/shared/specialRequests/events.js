// Window events between the requests board and the host app's shell (spec #245).

/** Fired when the requests change on the board, with `detail.attention`, so the sidebar badge recounts. */
export const SPECIAL_REQUESTS_UPDATED = 'special-requests-updated';
/** Fired by the host app on a realtime notification, so an open board reloads. */
export const SPECIAL_REQUESTS_REFRESH = 'special-requests-refresh';
