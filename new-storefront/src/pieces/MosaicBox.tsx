import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { useLanguage, useT, useTheme } from '~/lib/look'
import type { Mosaic, Placement } from './mosaic/engine'
import { PriceLine } from './price-line'

/** The part of the photograph that box.webp holds, in the photograph's own pixels. */
const PHOTO = { x: 92, y: 326, width: 936, height: 746 }
const LID = { top: 340, bottom: 854, middle: 549, width: 912 }
const FOOT = 1062
const PRODUCT = 34
const MOST_SLICES = 3

interface Layout { placement: Placement; height: number }

/** The whole lid fits the first screen; the sides may run past its lower edge. */
function layOut(width: number, screen: number, wordsEnd: number, gap: number): Layout {
  const across = width / 2
  if (width < 900) {
    const scale = Math.min(width * 0.97, 640) / LID.width
    const middle = wordsEnd + 20 + 428 * scale
    return { placement: { scale, x: across - 560 * scale, y: middle - LID.middle * scale, pitch: 0.42, slices: 'row' }, height: middle + 620 * scale }
  }
  const top = wordsEnd + width * gap
  const scale = Math.max(0.62, Math.min((width * 0.64) / LID.width, (screen - top - 24) / (LID.bottom - LID.top)))
  return { placement: { scale, x: across - 560 * scale, y: top - LID.top * scale, pitch: 0, slices: 'beside' }, height: top + (FOOT - LID.top + 120) * scale }
}

export function Hero() {
  const t = useT()
  const language = useLanguage()
  const theme = useTheme()
  const section = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const still = useRef<HTMLImageElement>(null)
  const mosaic = useRef<Mosaic | null>(null)
  const placement = useRef<Placement | null>(null)
  const [live, setLive] = useState(false)
  const [slices, setSlices] = useState(0)
  const [busy, setBusy] = useState(false)

  useLayoutEffect(() => {
    const place = () => {
      const from = section.current!.getBoundingClientRect()
      const layout = layOut(from.width, window.innerHeight, title.current!.getBoundingClientRect().bottom - from.top, language === 'ar' ? -0.012 : 0.012)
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
  }, [language])

  useEffect(() => {
    let stopped = false
    let hello = 0
    const canvas = document.createElement('canvas')
    canvas.className = 'mosaic-canvas'
    canvas.setAttribute('aria-hidden', 'true')

    void import('./mosaic/engine').then(async ({ createMosaic, loadMosaic }) => {
      const assets = await loadMosaic('/mosaic-box')
      if (stopped) return
      stage.current!.append(canvas)
      const made = createMosaic(canvas, assets, {
        calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
        side: language === 'ar' ? -1 : 1,
        shadow: theme === 'dark' ? [0, 0.01, 0.02] : [0.05, 0.12, 0.17],
      })
      if (!made) { canvas.remove(); return }
      mosaic.current = made
      made.place(placement.current!)
      setLive(true)
      canvas.addEventListener('webglcontextlost', () => setLive(false), { once: true })
      hello = window.setTimeout(() => made.ripple(undefined, undefined, 0.17), 450)
    }).catch((error: unknown) => console.error('Hero: the live mosaic did not start, the photograph stays', error))

    return () => {
      stopped = true
      clearTimeout(hello)
      mosaic.current?.destroy()
      mosaic.current = null
      canvas.remove()
      setLive(false)
      setSlices(0)
      setBusy(false)
    }
  }, [language, theme])

  const at = (event: PointerEvent) => {
    const from = stage.current!.getBoundingClientRect()
    return [event.clientX - from.left, event.clientY - from.top] as const
  }
  const release = () => mosaic.current?.release()

  async function run(action: (mosaic: Mosaic) => Promise<void>, next: number) {
    const current = mosaic.current
    if (!current || busy) return
    setBusy(true)
    await action(current)
    if (mosaic.current !== current) return
    setSlices(next)
    setBusy(false)
  }

  return (
    <section className="mosaic-scene" ref={section} aria-labelledby="mosaic-title"
      onPointerMove={(event) => mosaic.current?.point(...at(event))}
      onPointerDown={(event) => { if (!(event.target as Element).closest('a, button')) mosaic.current?.ripple(...at(event), 0.14) }}
      onPointerUp={(event) => { if (event.pointerType !== 'mouse') release() }}
      onPointerLeave={release}
      onPointerCancel={release}>
      <div className="mosaic-stage" ref={stage} data-live={live || undefined}>
        <img ref={still} src="/mosaic-box/box.webp" width={PHOTO.width} height={PHOTO.height} fetchPriority="high"
          alt={t('صندوق موزاييك مثمّن، على غطائه نجمة كبيرة من قطع صغيرة ملوّنة', 'Octagonal mosaic box with a large star of small coloured pieces on its lid')} />
      </div>
      <h1 id="mosaic-title" ref={title}>{t(<>النجمة لا تُرسم،<br />بل تُقطع</>, <>The star is cut,<br />not drawn</>)}</h1>
      <div className="mosaic-side">
        <p>{t('عيدان من الخشب والصدف تُجمع في حزمة، ثم تُقطع شرائح رفيعة، وفي كل شريحة النجمة نفسها.', 'Rods of wood and shell are bound into a bundle, then sliced thin. Every slice holds the same star.')}</p>
        {live ? (
          <div className="mosaic-actions">
            {slices < MOST_SLICES ? (
              <button type="button" className="ink-button" aria-disabled={busy} onClick={() => { void run((m) => m.cut(), slices + 1) }}>
                {slices === 0 ? t('اقطع شريحة', 'Cut a slice') : t('اقطع شريحة أخرى', 'Cut another slice')}
              </button>
            ) : null}
            {slices > 0 ? (
              <button type="button" className={slices === MOST_SLICES ? 'ink-button' : 'plain-button'} aria-disabled={busy} onClick={() => { void run((m) => m.restore(), 0) }}>
                {t('أعد النجمة', 'Put the star back')}
              </button>
            ) : null}
          </div>
        ) : null}
        <p className="sr-only" role="status">{slices > 0 ? t(`قُطعت ${slices} من ${MOST_SLICES} شرائح، وعلى كل منها النجمة نفسها.`, `${slices} of ${MOST_SLICES} slices cut, each with the same star.`) : ''}</p>
      </div>
      <div className="mosaic-piece"><PriceLine id={PRODUCT} /></div>
    </section>
  )
}
