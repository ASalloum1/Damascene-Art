import { useDesk } from './deskContext.js';
import { journeySteps } from './journeySteps.js';
import { toIsoDay } from './labels.js';
import { dateTimeText, timeText } from '../staffDateTime.mjs';

/** What happened to an order, who did it and when, then what is still to come (#404). */
export default function Journey({ order }) {
  const { t, english, money } = useDesk();
  const steps = order.journey ? journeySteps(t, order, money, english) : [];
  return (
    <section className="order-journey" aria-label={t('رحلة الطلب', "The order's journey")} aria-busy={!order.journey}>
      <h3>{t('رحلة الطلب', "The order's journey")}</h3>
      {order.journey ? (
        <ol>
          {steps.map((step, index) => (
            <li key={step.key} data-state={step.state}>
              <div>
                <span className="order-journey-title">{step.title}</span>
                {step.by || step.more ? (
                  <small>
                    {step.by ? <bdi>{step.by}</bdi> : null}
                    {step.by && step.more ? ' · ' : null}
                    {step.more ? <bdi>{step.more}</bdi> : null}
                  </small>
                ) : null}
              </div>
              {step.at ? (
                <time dateTime={step.at}>
                  {/* The day once, then only the hour until another day begins. */}
                  <bdi>{toIsoDay(step.at) === toIsoDay(steps[index - 1]?.at) ? timeText(step.at, english) : dateTimeText(step.at, english)}</bdi>
                </time>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <div className="od-skeleton" role="status" aria-label={t('جارٍ تحميل رحلة الطلب…', "Loading the order's journey…")}><i /><i /><i /></div>
      )}
    </section>
  );
}
