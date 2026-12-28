import { useLang } from '../lib/lang';
import { Film } from '../parts/Film';

export function BoardFilm() {
  const { t } = useLang();
  return (
    <section className="film-band">
      <Film label={t('كاميرا تمرّ فوق رقعة الصدف، فيلمع مربع بعد آخر', 'A camera passes over the shell board, and one square after another lights up')} />
      <p>{t('الصدف لا يلمع كله معاً. حين تمرّ فوقه، تضيء كل صدفة وحدها.', 'Shell never shines all at once. As you pass over it, each bit of shell lights up on its own.')}</p>
    </section>
  );
}
