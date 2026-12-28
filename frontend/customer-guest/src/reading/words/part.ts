import type { ReactNode } from 'react';
import type { Lang } from '../../lib/lang';

export type Both<T> = Record<Lang, T>;
/** One heading and its text. A link can end in #id to open the page at it. */
export type Part = { id: string; title: Both<string>; text: Both<ReactNode> };
