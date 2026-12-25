import type { Lang } from '../lib/lang';
import type { Repair } from './api';

const SAID: Record<Lang, Record<Repair['status'], string>> = {
  ar: { queued: 'صورتك في الدور', preparing: 'نحضّر صورتك', corners: 'تنتظر منك زوايا الغطاء', ready: 'جاهزة لتراها', refused: 'لم نستطع ترميمها بالصورة', failed: 'تعطّل تحضيرها عندنا', plain: 'أُرسلت إلى المتجر' },
  en: { queued: 'Your photo is in line', preparing: 'We are preparing it', corners: 'It waits for the corners of the lid', ready: 'Ready to see', refused: 'We could not restore it in the picture', failed: 'It failed on our side', plain: 'Sent to the store' },
};
/** Where one photo stands, in the words of a list. */
export const said = (one: Repair, lang: Lang) => (one.request_id ? SAID[lang].plain : SAID[lang][one.status]);

/** What a customer hears on another page when their photo has come as far as it could. */
export const NEWS: Record<Lang, Partial<Record<Repair['status'], string>>> = {
  ar: { ready: 'صورة صندوقك جاهزة. تجدها في صفحة «الترميم».', corners: 'لم نجد زوايا الغطاء في صورتك. افتح صفحة «الترميم» لتدلّنا عليها.', refused: 'لم نستطع ترميم صندوقك بالصورة. التفاصيل في صفحة «الترميم».', failed: 'تعطّل تحضير صورتك عندنا. صورتك محفوظة في صفحة «الترميم».' },
  en: { ready: 'The picture of your box is ready. You find it on the page “Repair”.', corners: 'We did not find the corners of the lid. Open the page “Repair” to show them to us.', refused: 'We could not restore your box in the picture. The page “Repair” says why.', failed: 'Your picture failed on our side. The photo is kept on the page “Repair”.' },
};
