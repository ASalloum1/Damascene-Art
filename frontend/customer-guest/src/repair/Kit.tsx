import { Brush, Circle, Eraser, Lasso, RectangleHorizontal, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { useLang } from '../lib/lang';
import type { Tool } from '../parts/shapes';

type Words = [ar: string, en: string];
const KIT: { tool: Tool; Icon: LucideIcon; name: Words; does: Words }[] = [
  { tool: 'brush', Icon: Brush, name: ['فرشاة', 'Brush'], does: ['اسحب فوق المكان المكسور أو الناقص حتى يغطيه اللون.', 'Drag over the place that is broken or missing, until the paint covers it.'] },
  { tool: 'rect', Icon: RectangleHorizontal, name: ['مستطيل', 'Rectangle'], does: ['اسحب من زاوية إلى زاوية فوق المكان المكسور، ثم حرّك أي زاوية حتى ينطبق المستطيل عليه.', 'Drag from corner to corner over the broken place, then move any corner until the rectangle fits it.'] },
  { tool: 'circle', Icon: Circle, name: ['دائرة', 'Circle'], does: ['اسحب فوق المكان المكسور حتى تغطيه الدائرة، ثم حرّكها أو كبّرها من نقاطها.', 'Drag over the broken place until the circle covers it, then move it, or make it larger by its points.'] },
  { tool: 'around', Icon: Lasso, name: ['ارسم حوله', 'Outline'], does: ['ارسم خطاً حول المكان المكسور، فيمتلئ وحده.', 'Draw a line around the broken place, and it fills by itself.'] },
  { tool: 'eraser', Icon: Eraser, name: ['ممحاة', 'Eraser'], does: ['اسحب فوق اللون الزائد فيختفي، وتبقى صورتك كما هي.', 'Drag over the paint that is too much, and it goes. Your photo stays as it is.'] },
];

/** The five tools that mark the broken place. */
export function Kit({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  const { t } = useLang(), group = useId();
  return (
    <div className="rp-kit" role="radiogroup" aria-label={t('بماذا تلوّن؟', 'What do you paint with?')}>
      {KIT.map(({ tool: one, Icon, name }) => <label key={one}><input type="radio" className="sr" name={group} checked={one === tool} onChange={() => onTool(one)} /><Icon aria-hidden="true" />{t(...name)}</label>)}
    </div>
  );
}

/** What the chosen tool does. It takes the room of the longest sentence: the photo never moves under the finger. */
export function Does({ tool }: { tool: Tool }) {
  const { t } = useLang();
  return <p className="rp-does"><span role="status">{t(...KIT.find((one) => one.tool === tool)!.does)}</span>{KIT.map((one) => <span key={one.tool} aria-hidden="true">{t(...one.does)}</span>)}</p>;
}
