import { useState } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import StopSellingQuestion from './StopSellingQuestion.jsx';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import catalog from './productCatalog.module.css';

function StoreSource({ source, index, english, publication, onToggle }) {
  const name = english ? source.nameEn : source.name;
  const busy = Boolean(publication.busyKey);
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: source.store_id,
    disabled: busy,
  });
  const hint = english ? 'Drag or use arrow keys to reorder' : 'اسحب أو استخدم مفاتيح الأسهم لتغيير الترتيب';
  function move(event) {
    const offsets = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: english ? -1 : 1, ArrowRight: english ? 1 : -1 };
    const delta = offsets[event.key];
    if (!delta) return;
    event.preventDefault();
    if (!busy && !event.repeat) publication.onMoveStore(index, delta);
  }

  return (
    <li ref={setNodeRef} className={catalog.storeSwitchRow} data-dragging={isDragging}
      style={{ transform: CSS.Translate.toString(transform), transition }}>
      <button type="button" ref={setActivatorNodeRef} {...listeners} onKeyDown={move}
        className={catalog.storeOrder} title={hint} aria-disabled={busy}
        aria-label={english ? `Priority ${index + 1} for ${name}. ${hint}` : `أولوية ${name}، ${index + 1}. ${hint}`}>
        <GripVertical size={18} aria-hidden="true" />
        <span className="centred-digits">{index + 1}</span>
      </button>
      <VisibilitySwitch
        english={english}
        label={<bdi>{name}</bdi>}
        states="sells"
        name={english ? `Online visibility for all ${name} products` : `ظهور كل منتجات ${name} أونلاين`}
        checked={source.enabled}
        busy={publication.busyKey === `source-${source.store_id}`}
        onChange={() => onToggle(source)}
      />
    </li>
  );
}

export default function SalesSourceOrder({ english, publication }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const ids = publication.sources.map((source) => source.store_id);
  const [stopping, setStopping] = useState(null);
  async function stop() {
    await publication.onToggleStore(stopping);
    setStopping(null);
  }
  function drop({ active, over }) {
    if (!over || publication.busyKey || active.id === over.id) return;
    const from = ids.indexOf(active.id);
    const to = ids.indexOf(over.id);
    if (from >= 0 && to >= 0) publication.onMoveStore(from, to - from);
  }
  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <ol className={catalog.storeSwitches} aria-label={english ? 'Sales source priority' : 'أولوية مصادر البيع'}>
            {publication.sources.map((source, index) => (
              <StoreSource key={source.store_id} source={source} index={index} english={english} publication={publication} onToggle={source.enabled ? setStopping : publication.onToggleStore} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <StopSellingQuestion name={stopping && (english ? stopping.nameEn : stopping.name)} english={english} loading={Boolean(publication.busyKey)} onClose={() => setStopping(null)} onConfirm={stop} />
    </>
  );
}
