import { useState } from 'react'
import { useT } from '~/lib/look'
import { PriceLine } from './price-line'

const PRODUCT = 4
const DRESSES = [
  { colour: '#17906a', name: ['زمردي', 'Emerald'] },
  { colour: '#b0213b', name: ['خمري', 'Wine'] },
  { colour: '#3c55a8', name: ['كحلي', 'Navy'] },
  { colour: '#d99aa2', name: ['وردي', 'Rose'] },
  { colour: '#efe2c8', name: ['عاجي', 'Ivory'] },
  { colour: '#3b3538', name: ['أسود', 'Black'] },
] as const
const FIRST = DRESSES[0].colour

/** "With which dress?" The velvet of the photograph, and the wall around it, take the colour of the visitor's dress. */
export function ClutchScene() {
  const t = useT()
  const [dress, setDress] = useState<string>(FIRST)
  const own = !DRESSES.some(({ colour }) => colour === dress)

  return (
    <section className="clutch-scene" aria-labelledby="clutch-title" style={{ '--dress': dress }}>
      <div className="clutch-photo">
        <img src="/clutch/evening.webp" width={1120} height={1400} loading="lazy"
          alt={t('شنتة الخشب بأربع نجوم على رخام داكن أمام ستارة من المخمل', 'The wooden clutch with four stars on dark marble, in front of a velvet drape')} />
        <div className="clutch-velvet" />
      </div>
      <div className="clutch-words">
        <h2 id="clutch-title" className="scene-title">{t('مع أي فستان؟', 'With which dress?')}</h2>
        <p>{t('اختاري لون فستانك، فيلبسه المخمل خلف الشنتة. الشنتة نفسها تبقى كما صُوّرت.', 'Choose the colour of your dress and the velvet behind the clutch wears it. The clutch stays as photographed.')}</p>
        <fieldset className="dresses">
          <legend className="sr-only">{t('لون الفستان', 'Colour of the dress')}</legend>
          {DRESSES.map(({ colour, name }) => (
            <label key={colour} className="dress" style={{ '--swatch': colour }}>
              <input type="radio" name="dress" checked={dress === colour} onChange={() => setDress(colour)} />
              <span>{t(name[0], name[1])}</span>
            </label>
          ))}
          <label className="dress dress-own" style={{ '--swatch': own ? dress : undefined }} data-on={own || undefined}>
            <input type="color" value={dress} onChange={(event) => setDress(event.target.value)} />
            <span>{t('لون فستاني', 'My own')}</span>
          </label>
        </fieldset>
        <PriceLine id={PRODUCT} />
      </div>
    </section>
  )
}
