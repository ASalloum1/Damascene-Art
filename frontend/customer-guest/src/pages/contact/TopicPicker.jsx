import { CircleHelp, Package, RotateCcw, Sparkles } from 'lucide-react';
import { LoadErrorCard } from '../../components/LoadErrorCard.jsx';
import { CONTACT_COPY, availableTopics, linkedPrefix, ltr, t } from './contactCopy.js';
import styles from './TopicPicker.module.css';

const TYPE_ICONS = { '': CircleHelp, order: Package, return_request: RotateCcw, special_order: Sparkles };

export function TopicPicker({ support, english, idPrefix }) {
  const { draft, updateDraft, linkables } = support;
  const topics = availableTopics(linkables);
  const current = topics.find((topic) => topic.type === draft.linkType) ?? topics[0];
  const groupId = `${idPrefix}-topic`;

  return (
    <div className={styles.picker} data-look="chips">
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend} id={groupId}>{t(CONTACT_COPY.topicLabel, english)}</legend>
        <div className={styles.options} role="radiogroup" aria-labelledby={groupId}>
          {topics.map((topic) => {
            const Icon = TYPE_ICONS[topic.type];
            const checked = topic.type === draft.linkType;
            return (
              <label key={topic.type || 'general'} className={styles.option} data-checked={checked ? 'true' : 'false'}>
                <input
                  type="radio"
                  name={groupId}
                  value={topic.type}
                  checked={checked}
                  onChange={() => updateDraft('linkType', topic.type)}
                  className={styles.radio}
                />
                <Icon size={16} aria-hidden="true" className={styles.icon} />
                <span>{t(topic.label, english)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {support.linkError ? (
        <LoadErrorCard compact title={support.linkError} retryLabel={t(CONTACT_COPY.retry, english)} onRetry={() => void support.loadLinkables()} />
      ) : null}
      {current.type ? (
        <label className={styles.recordField}>
          <span className={styles.recordLabel}>{t(CONTACT_COPY.recordLabel, english)}</span>
          <select
            className={styles.select}
            value={draft.linkId}
            onChange={(event) => updateDraft('linkId', event.target.value)}
            required
          >
            <option value="">{t(CONTACT_COPY.recordPlaceholder, english)}</option>
            {current.records.map((record) => (
              <option key={record.id} value={record.id}>
                {`${linkedPrefix(record, english)} ${ltr(record.reference)}`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
