import type { ComponentType } from 'react';
import { shop, type Piece } from '../lib/api';
import { useLoad } from '../lib/load';
import { Board } from './Board';
import { BoardFilm } from './BoardFilm';
import { Clutch } from './Clutch';
import { MosaicBox } from './MosaicBox';
import { pieceOf, scenesNamed, type SceneName } from './products';
import { ShellBox } from './ShellBox';
import { Tray } from './Tray';

const SCENES: Record<SceneName, ComponentType<{ piece: Piece }>> = {
  'shell-box': ShellBox, 'mosaic-box': MosaicBox, clutch: Clutch, tray: Tray, board: Board, 'board-film': BoardFilm,
};
export const scenesOf = (piece: Piece) => scenesNamed(piece).map((name) => ({ name, View: SCENES[name] }));

/**
 * The scene of its product. A hidden or removed product takes its scene with it. A sold-out one keeps the scene, without
 * a price and with the way to order one like it, as on its own page.
 */
export function Scene({ name }: { name: SceneName }) {
  const View = SCENES[name];
  const { data: onSale } = useLoad('pieces', shop.all);
  const ready = onSale && pieceOf(name, onSale);
  const { data: soldOut } = useLoad(onSale && !ready ? 'sold-out' : null, shop.soldOut);
  const piece = ready ?? (soldOut && pieceOf(name, soldOut));
  return piece ? <View piece={piece} /> : null;
}
