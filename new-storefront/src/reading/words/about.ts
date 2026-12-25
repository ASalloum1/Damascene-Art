import type { Both, Part } from './part';
import { outsideSyria } from './policy';

/** What the page is called in the browser and by the links to it, its own title, and one line about it. */
export const ABOUT_NAMES: Record<'link' | 'title' | 'intro', Both<string>> = {
  link: { ar: 'من نحن', en: 'About Us' },
  title: { ar: 'رحلتنا', en: 'Our story' },
  intro: { ar: 'عبق دمشق وأصالة حِرَفها', en: 'The craft traditions of Damascus' },
};

/** What the store says about itself. A link can end in #beginning, #aims or #outside-syria. */
export const ABOUT: Part[] = [
  {
    id: 'beginning',
    title: { ar: 'بذور الإبداع', en: 'Where we began' },
    text: {
      ar: 'انطلقت حكايتنا من نبض دمشق العتيقة، من أزقة أسواقها العبقة وورش المبدعين الذين توارثوا الفن جيلاً بعد جيل. نؤمن بأن كل مقتنىً يحمل في طياته روح حضارةٍ ضاربة في عمق التاريخ.',
      en: 'Our story began in the market lanes of Old Damascus, in workshops where artisans have passed their skills from one generation to the next. We believe each work carries a part of that history.',
    },
  },
  {
    id: 'aims',
    title: { ar: 'تطلعاتنا', en: 'Our aims' },
    text: {
      ar: 'نسعى إلى تعريف محبّي الفن بمنتجات دمشق، وصون تقاليد الصنعة ودعم الحرفيين السوريين ومصادر رزقهم.',
      en: 'We share Damascene art with new audiences, preserve traditional techniques and support the livelihoods of Syrian artisans.',
    },
  },
  {
    id: 'outside-syria',
    title: { ar: 'الطلب من خارج سوريا', en: 'Ordering from outside Syria' },
    text: outsideSyria,
  },
];
