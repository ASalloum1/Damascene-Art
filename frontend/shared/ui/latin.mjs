/** Writes Arabic digits as 0-9 (ADR 0037). */
export const toLatinNum = (value) => String(value).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) % 16));
