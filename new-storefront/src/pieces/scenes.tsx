import type { ComponentType } from 'react';
import { shop, type Piece } from '../lib/api';
import { useLoad } from '../lib/load';
import { Board } from './Board';
import { BoardFilm } from './BoardFilm';
import { Clutch } from './Clutch';
import { MosaicBox } from './MosaicBox';
import products from './scenes.json';
import { ShellBox } from './ShellBox';
import { Tray } from './Tray';

// A scene is made from the photos of one product, and scenes.json says which one: scene name, product number.
// To give a scene to another product, change its number there. No page knows a product number.
export type SceneName = keyof typeof products;
const SCENES: Record<SceneName, ComponentType<{ piece: Piece }>> = {
  'shell-box': ShellBox, 'mosaic-box': MosaicBox, clutch: Clutch, tray: Tray, board: Board, 'board-film': BoardFilm,
};
const NAMES = Object.keys(products) as SceneName[];

export const shownInScene = new Set<number>(Object.values(products));
export const scenesOf = (id: number) => NAMES.filter((name) => products[name] === id).map((name) => ({ name, View: SCENES[name] }));

/**
 * The scene of its product. A hidden or removed product takes its scene with it. A sold-out one keeps the scene, without
 * a price and with the way to order one like it, as on its own page.
 */
export function Scene({ name }: { name: SceneName }) {
  const id = products[name], View = SCENES[name];
  const { data: onSale } = useLoad('pieces', shop.all);
  const ready = onSale?.find((piece) => piece.id === id);
  const { data: soldOut } = useLoad(onSale && !ready ? 'sold-out' : null, shop.soldOut);
  const piece = ready ?? soldOut?.find((one) => one.id === id);
  return piece ? <View piece={piece} /> : null;
}
