import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Piece } from '../lib/api'
import { useLang } from '../lib/lang'
import { calm, whenNear, whenSeen } from '../lib/near'
import { nextFrame, oneAtATime } from '../lib/programs'
import { useDark } from '../lib/theme'
import { PieceLine } from '../parts/PieceLine'
import type { Mosaic, Placement } from './mosaic/engine'

/** The part of the photograph that box.webp holds, in the photograph's own pixels. */
const PHOTO = { x: 92, y: 326, width: 936, height: 746 }
const LID = { top: 340, bottom: 854, middle: 549, width: 912 }
const FOOT = 1062
const MOST_SLICES = 3

interface Layout { placement: Placement; height: number }

/** The whole lid fits one screen; the sides may run past its lower edge. */
function layOut(width: number, screen: number, wordsEnd: number, gap: number): Layout {
  const across = width / 2
  if (width < 900) {
    const scale = Math.min(width * 0.97, 640) / LID.width
    const middle = wordsEnd + 20 + 428 * scale
    return { placement: { scale, x: across - 560 * scale, y: middle - LID.middle * scale, pitch: 0.42, slices: 'row' }, height: middle + 620 * scale }
  }
  // The Arabic letters of this site are small for their size, so the title is larger; its gap keeps the lid in its place.
  const top = wordsEnd + width * gap
  const scale = Math.max(0.62, Math.min((width * 0.64) / LID.width, (screen - top - 24) / (LID.bottom - LID.top)))
  return { placement: { scale, x: across - 560 * scale, y: top - LID.top * scale, pitch: 0, slices: 'beside' }, height: top + (FOOT - LID.top + 120) * scale }
}

/** The star of the lid is a bundle of rods: they rise under the hand, and the whole star can be pulled up and sliced. */
export function MosaicBox({ piece }: { piece: Piece }) {
  const { t, lang } = useLang()
  const dark = useDark()
  const section = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const still = useRef<HTMLImageElement>(null)
  const mosaic = useRef<Mosaic | null>(null)
  const placement = useRef<Placement | null>(null)
  const [near, setNear] = useState(false)
  const [live, setLive] = useState(false)
  const [slices, setSlices] = useState(0)
  const [busy, setBusy] = useState(false)

  useLayoutEffect(() => {
    const place = () => {
      const from = section.current!.getBoundingClientRect()
      const layout = layOut(from.width, window.innerHeight, title.current!.getBoundingClientRect().bottom - from.top, lang === 'ar' ? -0.033 : 0.012)
      const { scale, x, y } = layout.placement
      section.current!.style.setProperty('--stage', `${Math.round(layout.height)}px`)
      still.current!.style.width = `${PHOTO.width * scale}px`
      still.current!.style.transform = `translate(${x + PHOTO.x * scale}px, ${y + PHOTO.y * scale}px)`
      placement.current = layout.placement
      mosaic.current?.place(layout.placement)
    }
    place()
    void document.fonts.ready.then(() => { if (section.current) place() })
    const observer = new ResizeObserver(place)
    observer.observe(title.current!)
    observer.observe(section.current!)
    return () => observer.disconnect()
  }, [lang])

  // It is not the first section here, so it loads when the page comes near it.
  useEffect(() => whenNear(section.current!, () => setNear(true)), [])

  useEffect(() => {
    if (!near) return
    let stopped = false
    let hello: (() => void) | undefined
    const canvas = document.createElement('canvas')
    canvas.className = 'mosaic-canvas'
    canvas.setAttribute('aria-hidden', 'true')

    void import('./mosaic/engine').then(async ({ createMosaic, loadMosaic }) => {
      const assets = await loadMosaic('/mosaic-box')
      const made = await oneAtATime(async () => (stopped ? null : createMosaic(canvas, assets, {
        calm: calm(),
        side: lang === 'ar' ? -1 : 1,
        shadow: dark ? [0.03, 0.015, 0.012] : [0.13, 0.08, 0.055],
      })))
      if (!made) return
      if (stopped) { made.destroy(); return }
      stage.current!.append(canvas)
      mosaic.current = made
      // One page holds several live scenes, and a phone may take the graphics back from one: its photo returns.
      canvas.addEventListener('webglcontextlost', () => { canvas.remove(); mosaic.current = null; setLive(false) }, { once: true })
      made.place(placement.current!)
      await nextFrame()
      if (mosaic.current !== made) return
      setLive(true)
      hello = whenSeen(still.current!, () => made.ripple(undefined, undefined, 0.17), { share: 0.6 })
    }).catch((error: unknown) => console.error('MosaicBox: the live mosaic did not start, the photograph stays', error))

    return () => {
      stopped = true
      hello?.()
      mosaic.current?.destroy()
      mosaic.current = null
      canvas.remove()
      setLive(false)
      setSlices(0)
      setBusy(false)
    }
  }, [near, lang, dark])

  const at = (event: PointerEvent) => {
    const from = stage.current!.getBoundingClientRect()
    return [event.clientX - from.left, event.clientY - from.top] as const
  }
  const release = () => mosaic.current?.release()

  // A finger has no hover, so the rods rise under it as soon as it lands, and the wave runs out from there.
  const press = (event: PointerEvent) => {
    if ((event.target as Element).closest('a, button')) return
    if (event.pointerType !== 'mouse') mosaic.current?.point(...at(event))
    mosaic.current?.ripple(...at(event), 0.14)
  }

  async function run(event: MouseEvent, action: (mosaic: Mosaic) => Promise<void>, next: number) {
    const current = mosaic.current
    const byKey = event.detail === 0
    if (!current || busy) return
    setBusy(true)
    await action(current)
    if (mosaic.current !== current) return
    setSlices(next)
    setBusy(false)
    // The pressed button may have gone: the keyboard goes on to the one that is left.
    if (byKey) requestAnimationFrame(() => { if (document.activeElement === document.body) section.current?.querySelector<HTMLElement>('.mosaic-actions button')?.focus() })
  }

  return (
    <section className="mosaic-scene ground" ref={section} aria-labelledby="mosaic-title"
      onPointerMove={(event) => mosaic.current?.point(...at(event))}
      onPointerDown={press}
      onPointerUp={(event) => { if (event.pointerType !== 'mouse') release() }}
      onPointerLeave={release}
      onPointerCancel={release}>
      <div className="mosaic-stage" ref={stage} data-live={live || undefined}>
        <img ref={still} src="/mosaic-box/box.webp" width={PHOTO.width} height={PHOTO.height} loading="lazy"
          alt={t('صندوق موزاييك مثمّن، على غطائه نجمة كبيرة من قطع صغيرة ملوّنة', 'Octagonal mosaic box with a large star of small coloured pieces on its lid')} />
      </div>
      <h2 id="mosaic-title" ref={title}>{t('النجمة لا تُرسم،', 'The star is cut,')}<br />{t('بل تُقطع', 'not drawn')}</h2>
      <div className="mosaic-side">
        <p>{t('عيدان من الخشب والصدف تُجمع في حزمة، ثم تُقطع شرائح رفيعة، وفي كل شريحة النجمة نفسها.', 'Rods of wood and shell are bound into a bundle, then sliced thin. Every slice holds the same star.')}</p>
        {live ? (
          <div className="mosaic-actions">
            {slices < MOST_SLICES ? (
              <button type="button" className="solid" aria-disabled={busy} onClick={(event) => { void run(event, (m) => m.cut(), slices + 1) }}>
                {slices === 0 ? t('اقطع شريحة', 'Cut a slice') : t('اقطع شريحة أخرى', 'Cut another slice')}
              </button>
            ) : null}
            {slices > 0 ? (
              <button type="button" className={slices === MOST_SLICES ? 'solid' : 'outline'} aria-disabled={busy} onClick={(event) => { void run(event, (m) => m.restore(), 0) }}>
                {t('أعد النجمة', 'Put the star back')}
              </button>
            ) : null}
          </div>
        ) : null}
        <p className="sr" role="status">{slices > 0 ? t(`قُطعت ${slices} من ${MOST_SLICES} شرائح، وعلى كل منها النجمة نفسها.`, `${slices} of ${MOST_SLICES} slices cut, each with the same star.`) : ''}</p>
      </div>
      <div className="mosaic-piece"><PieceLine piece={piece} /></div>
    </section>
  )
}
