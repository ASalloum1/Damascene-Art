import { locationLabel, piecesOf, placesOf, stateOf } from './labels.js';

/**
 * Who has to act on an order now, and what they do, in one line (#404).
 *
 * @returns {{ mine: boolean, who: string, act: string, also: string[], parcel?: number } | null} null when nobody has to.
 *   `also` names the places that still prepare their pieces at the same time; `parcel` is the refused parcel to open.
 */
export function turnOf(t, row, role) {
  const online = role === 'online';
  const store = t('المتجر الإلكتروني', 'Online Store');
  const named = (names) => names.map((name) => locationLabel(t, name)).join(t(' و', ' and '));
  const turn = (mine, who, act, also = []) => ({ mine, who, act, also: also.map((name) => locationLabel(t, name)) });
  const preparing = placesOf(row, 'reserved');
  const coming = placesOf(row, 'in_transit');

  if (row.status === 'cancelled') {
    return coming.length
      ? turn(online, store, t(`استلام القطع القادمة من ${named(coming)} لتعود إلى الرصيد`, `receive the pieces coming from ${named(coming)} back into stock`))
      : null;
  }
  if (row.status === 'refused' && !row.refusal?.received_at) {
    const place = row.refusal?.destination;
    const here = place?.kind === 'online';
    const act = t('استلام الطرد المرفوض وفحصه', 'receive and check the refused parcel');
    return online && here ? { ...turn(true, store, act), parcel: row.refusal.id } : turn(false, here ? store : place?.name ?? '—', act);
  }
  if (row.status === 'shipped') {
    // A parcel abroad cannot be refused at the door, and the admin does not record a refusal (#297).
    const act = !row.can_deliver ? t('توصيل الطرد إلى العميل', 'deliver the parcel to the customer')
      : row.can_refuse ? t('توصيل الطرد. سجّل النتيجة هنا حين تصلك', 'deliver the parcel. Record the outcome here when you hear')
        : online || row.is_domestic === false ? t('توصيل الطرد. سجّل وصوله هنا', 'deliver the parcel. Record its arrival here')
          : t('توصيل الطرد. سجّل وصوله هنا، أما الرفض فيسجّله المتجر الإلكتروني', 'deliver the parcel. Record its arrival here; the online store records a refusal');
    return turn(false, t('شركة الشحن', 'the carrier'), act);
  }
  if (!['new', 'processing'].includes(row.status)) return null;

  const short = placesOf(row, 'shortage');
  if (short.length) {
    // Only the online manager's rows know whether another source has the pieces, so the admin reads both ways out.
    if (!online) return turn(false, store, t(`حلّ النقص في ${named(short)}: مصدر بديل، أو الاتفاق مع العميل`, `settle the shortage at ${named(short)}: another source, or an agreement with the customer`), preparing);
    const missing = piecesOf(row).filter((piece) => piece.status === 'shortage');
    const stuck = missing.some((piece) => !piece.alternatives?.length);
    // They were handed over and nobody counted them: they may still arrive. What never left its place will not.
    if (missing.every((piece) => piece.missing_transfer?.waiting && !piece.missing_transfer.never_left)) {
      return turn(true, store, stuck
        ? t(`انتظار ما لم يصل من ${named(short)}. لا مصدر آخر يملك الكمية، فإن لم يصل فاتفق مع العميل أو ألغِ الطلب`, `wait for what did not arrive from ${named(short)}. No other source has the pieces, so if it stays missing, agree with the customer or cancel the order`)
        : t(`انتظار ما لم يصل من ${named(short)}، أو اختيار مصدر بديل`, `wait for what did not arrive from ${named(short)}, or choose another source`), preparing);
    }
    return turn(true, store, stuck
      ? t('لا مصدر آخر يملك الكمية. اتفق مع العميل أو ألغِ الطلب', 'no other source has the pieces. Agree with the customer or cancel the order')
      : t(`اختيار مصدر بديل بعد نقص في ${named(short)}`, `choose another source, ${named(short)} is short`), preparing);
  }
  if (coming.length) {
    return turn(online, store, t(`عدّ القطع القادمة من ${named(coming)} وتأكيد استلامها`, `count and receive the pieces coming from ${named(coming)}`), preparing);
  }
  if (stateOf(row) === 'ready') {
    return turn(online, store, t('تسليم الطرد لشركة الشحن', 'hand the parcel to the carrier'));
  }
  if (!preparing.length) return null;
  // The admin hands over for the central warehouse, on the page of the preparation tasks.
  const warehouse = !online && piecesOf(row).filter((piece) => piece.status === 'reserved').every((piece) => piece.source?.kind === 'warehouse');
  return turn(warehouse, named(preparing), warehouse
    ? t('تجهيز قطع المستودع المركزي وتسليمها للنقل', "prepare the Central Warehouse's pieces and hand them over")
    : t('تجهيز القطع وتسليمها للنقل', 'prepare the pieces and hand them over'));
}
