import { MoveHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { openRoom, type Room as Made } from './room';

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] };

/** Who we are, said by the page itself: the words make room for a vase, wherever the visitor puts it. */
export function Room() {
  const { t, lang } = useLang();
  const room = useRef<HTMLDivElement>(null), vase = useRef<HTMLButtonElement>(null), made = useRef<Made>(null);
  const held = useRef<{ x: number; y: number; far: boolean } | null>(null);
  const [holding, setHolding] = useState(false), [ready, setReady] = useState(false);

  useEffect(() => {
    const open = openRoom(room.current!, vase.current!);
    made.current = open;
    const watch = new ResizeObserver(() => { open.resize(); });
    let live = true;
    void document.fonts.ready.then(() => { if (!live) return; open.fit(); setReady(true); watch.observe(room.current!.parentElement!); });
    return () => { live = false; watch.disconnect(); open.stop(); };
  }, [lang]);

  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button) return;
    held.current = { x: event.clientX, y: event.clientY, far: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    made.current?.grab();
  };
  const move = (event: PointerEvent) => {
    const start = held.current;
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.far && Math.hypot(dx, dy) < 6) return;
    if (!start.far) { start.far = true; setHolding(true); }
    made.current?.drag(dx, dy);
  };
  const up = () => { if (held.current?.far) made.current?.drop(); setHolding(false); };
  const press = () => { const far = held.current?.far; held.current = null; if (!far) made.current?.next(); }; // the click that ends a drag is not a press
  const keys = (event: KeyboardEvent) => { const by = KEYS[event.key]; if (!by) return; event.preventDefault(); made.current?.step(...by); };

  return (
    <section className="ab-room" data-ready={ready || undefined}>
      <div className="ab-room-in" ref={room}>
        <i data-gap className="ab-gap ab-gap-one" />
        <h1><span data-half>{t('نفسح المكان', 'We make room')}</span> <span data-half>{t('لشغل اليد', 'for handwork')}</span></h1>
        <div className="ab-text" data-columns>
          <div data-words>
            <i data-gap className="ab-gap" />
            <p>{t('Damascene Art متجر سوري لحِرف دمشق: خشب مطعّم بالصدف، وموزاييك، وقيشاني مرسوم باليد.', 'Damascene Art is a Syrian shop for the crafts of Damascus: wood inlaid with shell, mosaic, and glazed ceramic painted by hand.')}</p>
            <p className="ab-go"><Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link></p>
            <p>{t('قلّ من يطلب هذه الحِرف في السنوات الأخيرة، وصار بعضها مهدّداً بأن يُنسى. فتحنا المتجر ليصل شغل الحرفي إلى من يقدّره، في سوريا وخارجها.', 'Fewer people have asked for these crafts in recent years, and some of them may be forgotten. We opened the shop so that the work reaches people who value it, in Syria and beyond.')}</p>
          </div>
          <div data-words>
            <i data-gap className="ab-gap" />
            <p>{t('منتجاتنا من صنع حرفيين سوريين مهرة: الحفر والتطعيم والرسم كلها شغل اليد، والمواد طبيعية.', 'Skilled Syrian craftspeople make our products: the carving, the inlay and the painting are all done by hand, in natural materials.')}</p>
            <p>{t('لذلك لا يتطابق منتجان: زهرة أعرض من أختها، وخط يميل قليلاً.', 'So no two products match: one flower is wider than the next, and a line leans a little.')}</p>
            <p className="ab-try" id="ab-try">{t('حرّك الفازة، ويفسح لها الكلام مكاناً أينما وقفت.', 'Move the vase, and the words make room for it wherever it stands.')}</p>
            <p className="ab-go"><button className="outline" onClick={() => made.current?.next()}><MoveHorizontal aria-hidden /> {t('حرّك الفازة', 'Move the vase')}</button></p>
          </div>
        </div>
        <button ref={vase} className="ab-vase" data-held={holding || undefined} aria-label={t('حرّك الفازة', 'Move the vase')} aria-describedby="ab-try"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { up(); held.current = null; }} onClick={press} onKeyDown={keys} onDragStart={(event) => event.preventDefault()}>
          <img src="/vase/vase.webp" width={548} height={782} draggable={false} fetchPriority="high" alt={t('فازة قيشاني بحافة مسننة، عليها أزهار زرقاء مرسومة باليد', 'A glazed vase with a serrated rim and blue flowers painted by hand')} />
        </button>
      </div>
    </section>
  );
}
