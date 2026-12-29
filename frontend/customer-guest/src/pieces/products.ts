import type { Piece } from '../lib/api';

// A scene is made from the photos of one product, and this list says which one, by its names. Every shop has its own
// numbers (docs/demo-shop.md), but the same product has the same name in all of them. One of the two names is enough, so
// a correction in one language does not take the scene away. To give a scene to another product, write its names here.
const PRODUCTS = {
  'shell-box': ['صندوق بأغصان الصدف الأبيض', 'Box with white shell branches'],
  'mosaic-box': ['صندوق موزاييك مثمّن', 'Octagonal mosaic box'],
  clutch: ['شنتة خشب بأربع نجوم من الصدف', 'Wooden clutch with four shell stars'],
  tray: ['صينية مثمّنة محفورة ومطعّمة بالصدف', 'Carved octagonal tray with shell inlay'],
  board: ['صندوق طاولة زهر مطعّم بالصدف', 'Backgammon box with shell inlay'],
  'board-film': ['صندوق طاولة زهر مطعّم بالصدف', 'Backgammon box with shell inlay'],
} as const;
export type SceneName = keyof typeof PRODUCTS;
export const SCENE_NAMES = Object.keys(PRODUCTS) as SceneName[];

type Named = Pick<Piece, 'name' | 'english_name'>;
/** Without the marks over Arabic letters, capitals and extra spaces. */
const plain = (name: string | null) => (name ?? '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const isArabic = (scene: SceneName, piece: Named) => plain(piece.name) === plain(PRODUCTS[scene][0]);
const isEnglish = (scene: SceneName, piece: Named) => plain(piece.english_name) === plain(PRODUCTS[scene][1]);

/** The product of a scene among these, or none. */
export const pieceOf = <T extends Named>(scene: SceneName, pieces: T[]): T | undefined => pieces.find((one) => isArabic(scene, one)) ?? pieces.find((one) => isEnglish(scene, one));
export const scenesNamed = (piece: Named) => SCENE_NAMES.filter((scene) => isArabic(scene, piece) || isEnglish(scene, piece));
