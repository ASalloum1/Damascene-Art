import { useState, useMemo } from 'react';
import { Star, Check, X, Reply, Send, FileText } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import InputField from '../components/ui/InputField.jsx';
import TextArea from '../components/ui/TextArea.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { apiBaseUrl } from '../config/index.js';
import { toArabicNum } from '../utils/formatters.js';
import styles from './ReviewsPage.module.css';

const reviews = [
  {
    id: 1,
    customer: 'أحمد الشامي',
    email: 'ahmad@example.com',
    product: 'طاولة موزاييك',
    rating: 5,
    text: 'قطعة فنية رائعة! التفاصيل مذهلة والجودة عالية جداً.',
    status: 'منشور',
    date: '٠٢/٠٤/٢٠٢٦',
  },
  {
    id: 2,
    customer: 'سارة مولر',
    email: 'sara.muller@example.com',
    product: 'صندوق صدف',
    rating: 4,
    text: 'جميل جداً لكن التوصيل تأخر قليلاً.',
    status: 'بانتظار',
    date: '٠١/٠٤/٢٠٢٦',
  },
  {
    id: 3,
    customer: 'جون سميث',
    email: 'john.smith@example.com',
    product: 'مزهرية زجاج',
    rating: 5,
    text: 'Absolutely stunning! A true piece of art.',
    status: 'منشور',
    date: '٣٠/٠٣/٢٠٢٦',
  },
];

// B.8 — Surface unanswered low-rating reviews first
const needsAttention = (r) => r.rating <= 3 && r.status === 'بانتظار';

export function ReviewsPage() {
  const { showToast } = useToast();
  const { token } = useAuth();
  const [replyTarget, setReplyTarget] = useState(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState('');
  const [sending, setSending] = useState(false);

  const sortedReviews = useMemo(() => {
    return [...reviews].sort((a, b) => {
      const aPriority = needsAttention(a) ? 1 : 0;
      const bPriority = needsAttention(b) ? 1 : 0;
      return bPriority - aPriority;
    });
  }, []);

  const attentionCount = useMemo(
    () => reviews.filter(needsAttention).length,
    []
  );

  function openReply(review) {
    setReplyTarget(review);
    setSubject(`رد من الفن الدمشقي على تقييمك للمنتج: ${review.product}`);
    setMessage('');
    setMessageError('');
  }

  function closeReply() {
    if (sending) return;
    setReplyTarget(null);
    setSubject('');
    setMessage('');
    setMessageError('');
  }

  async function sendReply() {
    if (!replyTarget) return;
    const subj = subject.trim();
    const msg = message.trim();
    if (!subj) {
      setMessageError('');
      showToast({ message: 'يرجى إدخال موضوع الرسالة', type: 'warning' });
      return;
    }
    if (msg.length < 10) {
      setMessageError(
        msg.length === 0
          ? 'يرجى كتابة نص الرد'
          : 'يجب أن يحتوي الرد على ١٠ أحرف على الأقل'
      );
      return;
    }
    setMessageError('');
    setSending(true);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/store-manager/reviews/${replyTarget.id}/reply`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ subject: subj, message: msg }),
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast({ message: 'تم إرسال الرد بنجاح', type: 'success' });
      setReplyTarget(null);
      setSubject('');
      setMessage('');
    } catch {
      showToast({
        message: 'فشل إرسال الرد، يرجى المحاولة لاحقاً',
        type: 'error',
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <Star size={32} strokeWidth={2} />
        </div>
        <h1 className={styles.pageTitle}>التقييمات والمراجعات</h1>
        {attentionCount > 0 ? (
          <Badge
            variant="danger"
            text={`${toArabicNum(attentionCount)} بحاجة إلى رد`}
          />
        ) : null}
      </header>

      <div className={styles.statRow}>
        <div className="stagger-1">
          <StatCard
            icon={Star}
            label="متوسط التقييم"
            value="٤.٧ / ٥"
            color="gold"
            subtitle="إجمالي"
          />
        </div>
        <div className="stagger-2">
          <StatCard
            icon={FileText}
            label="تقييمات جديدة"
            value="٨"
            color="blue"
            subtitle="بانتظار المراجعة"
          />
        </div>
      </div>

      <div className={`${styles.reviewsCard} stagger-2`}>
        {sortedReviews.map((r) => (
          <div key={r.id} className={styles.reviewCard}>
            <div className={styles.reviewHeader}>
              <div>
                <span className={styles.reviewAuthor}>{r.customer}</span>
                <span className={styles.reviewProduct}> — {r.product}</span>
              </div>
              <div className={styles.reviewMeta}>
                <span
                  className={styles.stars}
                  aria-label={`تقييم ${r.rating} من ٥`}
                >
                  {[...Array(5)].map((_, si) => (
                    <Star
                      key={si}
                      size={14}
                      className={si < r.rating ? styles.starFilled : styles.starEmpty}
                    />
                  ))}
                </span>
                <Badge
                  text={r.status}
                  variant={r.status === 'منشور' ? 'success' : 'warning'}
                />
              </div>
            </div>
            <p className={styles.reviewText}>{r.text}</p>
            <div className={styles.reviewFooter}>
              <span className={styles.reviewDate}>{r.date}</span>
              <div className={styles.reviewActions}>
                {r.status === 'بانتظار' ? (
                  <>
                    <Button
                      variant="success"
                      icon={Check}
                      size="sm"
                      onClick={() => {}}
                    >
                      موافقة
                    </Button>
                    <Button
                      variant="danger"
                      icon={X}
                      size="sm"
                      onClick={() => {}}
                    >
                      رفض
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="outline"
                  icon={Reply}
                  size="sm"
                  onClick={() => openReply(r)}
                >
                  رد
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal
        isOpen={!!replyTarget}
        onClose={closeReply}
        title="الرد على التقييم"
        size="md"
        closeOnBackdrop={!sending}
        footer={
          <>
            <Button variant="ghost" onClick={closeReply} disabled={sending}>إلغاء</Button>
            <Button variant="primary" icon={Send} loading={sending} onClick={sendReply}>إرسال الرد</Button>
          </>
        }
      >
        {replyTarget ? (
          <div className={styles.replyForm}>
            <div className={styles.replyInfoBlock}>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>العميل</span>
                <span className={styles.replyInfoValue}>{replyTarget.customer}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>البريد الإلكتروني</span>
                <span className={styles.replyInfoValue}>{replyTarget.email}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>المنتج</span>
                <span className={styles.replyInfoValue}>{replyTarget.product}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>نص التقييم</span>
                <p className={styles.replyInfoText}>{replyTarget.text}</p>
              </div>
            </div>

            <InputField
              label="الموضوع"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              disabled={sending}
            />

            <TextArea
              label="نص الرد"
              required
              rows={6}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (messageError) setMessageError('');
              }}
              disabled={sending}
              error={messageError || undefined}
              placeholder="اكتب رسالتك للعميل (١٠ أحرف على الأقل)"
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default ReviewsPage;
