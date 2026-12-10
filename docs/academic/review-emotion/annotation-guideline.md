# Annotation guideline for review emotions (v0, draft)

- **Status:** v0, a draft for the owner's review. It is frozen, with the six questions, once the dev set is labelled; see the [labelling protocol](labelling-protocol.md). From then on every change is logged in [`guideline-changelog.md`](../../../ai-services/review-emotion/benchmark/guideline-changelog.md) with its date and reason, and is never used to re-tune Jev.
- **Scope:** the evaluation benchmark of spec #134 (plan #94 §5): 300 test reviews and about 50 dev reviews in Modern Standard Arabic (MSA), Syrian Arabic and English, each a **product review** or a **store rating** from the Damascene Art store.
- **Questions:** the six yes/no questions below are quoted from [`questions.json`](../../../ai-services/review-emotion/benchmark/questions.json), the single source for the labelling tool, this guideline and Jev's six Noul questions. A test fails if this file stops quoting them word for word.

Every example in this guideline is marked `G-nn`. They are **guideline examples written for this document, never benchmark items**. Arabic and Syrian text is kept as written, without translation.

## 1. The task

For each review, answer six independent yes/no questions: does the **writer** express or clearly imply joy, sadness, anger, fear, disgust or surprise? This is the emotion of the writer as a reader perceives it from the text, the framing used by SemEval-2018 E-c, GoEmotions and BRIGHTER. It is not your own reaction to the review.

You see **the text only**. Stars, whether the text is a product review or a store rating, the product, the language stratum, the writer of the draft and any intended answer are hidden. Do not try to guess them. A review with five stars and an angry text is labelled from the text: angry.

## 2. The six emotions

The Arabic glosses are those of plan #94. The "includes" column follows the definitions of the training corpora, so the benchmark asks the same thing the models learned.

| Emotion | Gloss (#94) | Includes | Training labels mapped to it |
| --- | --- | --- | --- |
| joy | السعادة/الرضا | happiness, satisfaction, approval, admiration, gratitude, delight, affection, relief, confident hope | E-c joy, love, optimism; GoEmotions joy, approval, admiration, gratitude, excitement, love, optimism, relief |
| sadness | الحزن/خيبة الأمل | disappointment, regret, sorrow, feeling let down, loss of confidence | E-c sadness, pessimism; GoEmotions sadness, disappointment, remorse |
| anger | الغضب | annoyance, irritation, frustration, rage, blame, hostile complaint | E-c anger; GoEmotions anger, annoyance, disapproval |
| fear | القلق/الخوف | worry, anxiety, nervousness, doubt about what may go wrong | E-c fear; GoEmotions fear, nervousness |
| disgust | النفور/الاستياء | revulsion, distaste, strong dislike, contempt | E-c disgust (also dislike, loathing); GoEmotions disgust |
| surprise | المفاجأة | astonishment, amazement, the unexpected (pleasant or unpleasant), puzzlement | E-c surprise; GoEmotions surprise, realization, confusion |

## 3. General rules

1. **Expressed or clearly implied.** Answer yes when the words show the emotion, or when a typical reader of that language would agree the writer feels it. Do not infer an emotion from facts alone: "one candle was cracked" reports a defect; it does not by itself say how the writer feels.
2. **Six independent questions (multi-label).** Answer every question on its own. A review can have several yeses, and mixed reviews are common: loving the piece and being angry at the courier is joy and anger. Do not pick a single "main" emotion.
3. **Neutral.** If all six answers are no, the review is neutral. There is no seventh question; neutral is what six noes mean. A factual review, a plain question or a calm request is neutral.
4. **Intensity does not matter.** Mild satisfaction is joy; mild annoyance is anger. You record presence only.
5. **The whole review counts.** An emotion about any part of the experience counts: the piece, its packaging, the delivery, the staff, the price, the store.
6. **The writer's state at the time of writing.** A worry the review says has passed ("I was worried, but it arrived intact") is relief, which counts as joy, not fear. A past emotion the writer still conveys ("I was so annoyed, and I still am") counts.
7. **Emoji, punctuation and dialect spelling are text.** 😡 is anger and 😍 is joy when they carry the writer's feeling. Exclamation marks alone do not create surprise.
8. **Unclear.** Tick **unclear** and write a short note when, after applying these rules, the text still allows two readings (for example, you cannot tell whether praise is sarcastic), or when you cannot understand a word or phrase. Still answer all six questions with your best reading: unclear marks the item for review; it does not replace the answers.

## 4. Boundary rules and worked examples

Each rule settles a boundary that annotators, and models, often split on. The examples show the answer the rule gives.

### 4.1 Anger or disgust (and «الاستياء»)

#94 glosses disgust as «النفور/الاستياء». «الاستياء» covers two different things in reviews, so this guideline splits it by its target:

- **Disgust:** aversion to **the thing itself**: it is ugly, tacky, cheap-looking, dirty, smelly or fake, the writer strongly dislikes it («ما عجبني أبداً»), or the writer shows contempt for how customers are treated.
- **Anger:** displeasure aimed at **someone held responsible**: blame, accusation, protest at a delay, rudeness or a broken promise, a hostile demand, insults, mockery of the store.
- Both apply when the review has both. A mild preference ("I would have liked a darker colour") is neither.

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-01 | MSA | تأخر الطلب ثلاثة أسابيع ولم يرد أحد على رسائلي. هذا غير مقبول إطلاقاً. | anger | Blames the store for the delay and the silence; nothing about the object. |
| G-02 | Syrian | الفازة شكلها رخيص كتير ولونها باهت، ما بحطها بالبيت. | disgust | Distaste for the piece itself; nobody is blamed. |
| G-03 | English | The tray smelled of mould and the engraving was full of dust. Gross. And nobody answered my calls. | disgust, anger | Revulsion at the object, then blame for the silence. |
| G-04 | Syrian | والله ما عجبني أبداً، بس مو مشكلتكم، ذوقي غير. | disgust | A strong dislike of the piece; the writer explicitly blames no one, so not anger. |

### 4.2 Sadness includes disappointment

Being let down is sadness: the piece or service fell short of what the writer hoped, they regret the purchase, they say it is a pity, or they lost confidence in the store. It is the most frequent negative emotion in reviews. Disappointment with blame is sadness and anger.

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-05 | MSA | كنت أتمنى أن تكون المرآة بحجم أكبر كما بدت في الصور، للأسف. | sadness | Hoped for more; «للأسف» signals being let down. |
| G-06 | English | Honestly a bit let down. I expected more detail for the price. | sadness | Disappointment without blame or distaste. |
| G-07 | Syrian | يا خسارة المصاري، كنت متأمّل فيها كتير. | sadness | Regret about the money and dashed hopes. |
| G-08 | English | One of the candles was cracked. | neutral | A defect reported as a fact; no feeling is stated or clearly implied. |

### 4.3 Joy or neutral for a plain positive review

A review that only states that things happened as they should is **neutral**. It becomes **joy** as soon as the writer adds approval in their own words: praise, thanks, a recommendation, an intensifier, a happy emoji or "happy with it".

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-09 | MSA | وصل الطلب في الموعد ومطابق للوصف. | neutral | Facts only. |
| G-10 | MSA | وصل الطلب في الموعد ومطابق للوصف، شكراً لكم. | joy | Thanks expresses satisfaction. |
| G-11 | Syrian | وصلت العلبة، الحجم متل ما مكتوب. | neutral | Facts only. |
| G-12 | Syrian | تسلم إيديكن، الصينية بتجنن! | joy | Thanks and praise. |
| G-13 | English | Arrived on Tuesday, exactly as described. Happy with it. | joy | "Happy with it" is approval; without that sentence it would be neutral. |

### 4.4 Fear is worry about what may happen

Fear in reviews is mostly worry: that a fragile piece will break, a colour will fade, the item is not genuine, a refund will not come, or a next order will go wrong. A worry that the review says has passed is relief (joy).

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-14 | Syrian | حلوة كتير بس خايفة تنكسر، الزجاج رقيق كتير. | joy, fear | Praise, and a present worry about breakage. |
| G-15 | English | I was nervous it would arrive in pieces, but it was wrapped perfectly. Relieved! | joy | The worry has passed; relief and praise are joy. |
| G-16 | MSA | لست متأكداً أن هذه القطعة من النحاس الأصلي، وأخشى أن يتغير لونها مع الوقت. | fear | Doubt about authenticity and worry about the future. |

### 4.5 Surprise needs something unexpected

Surprise is a signal that something was not expected: "I did not expect", "I cannot believe", «ما توقعت», shock at what arrived, or puzzlement at something unexpected. It is usually paired with joy (a pleasant surprise) or a negative emotion. An exclamation that only strengthens praise or a complaint is not surprise.

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-17 | English | Wow, I didn't expect it to be this big. Love it! | joy, surprise | Unexpected size, and delight. |
| G-18 | Syrian | انصدمت لما فتحت الكرتونة، الفانوس مكسور نصين! يا حرام، كان هدية. | surprise, sadness | Shock at the opening, then sorrow for the gift. |
| G-19 | MSA | جميلة جداً جداً!! | joy | The exclamation intensifies praise; nothing is unexpected. |

### 4.6 Sarcasm: label what the writer means

When praise or thanks is sarcastic, label the emotion the writer conveys, not the literal words. Sarcastic praise of the store or its service is mockery, which is anger; add sadness or disgust only when the review also shows them. If you cannot tell whether praise is sarcastic, give your best reading and tick unclear.

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-20 | English | Great service, only took three weeks and two broken plates. Thanks a lot. | anger | "Great" and "thanks" are sarcastic; the writer is angry at the store. |
| G-21 | Syrian | يسلمو كتير عالتغليف، الصينية وصلت ملفوفة بكيس نايلون وبس 👏 | anger | Sarcastic thanks (and a sarcastic clap) for careless packing. |
| G-22 | MSA | يا لها من جودة رائعة، انكسر المقبض في اليوم الأول! | anger | Mocking praise of the quality; not joy. |

### 4.7 Negation, including Syrian negation

Read negation for what the sentence means, not word by word. Syrian negation (مو، ما، مش، ولا) often reverses praise, but it also builds strong praise («ما في أحلى من هيك») and understatement («ما قصّرتوا»).

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-23 | Syrian | مو حلوة أبداً، ما بنصح فيها. | disgust | Negated praise and a warning: strong dislike of the piece. |
| G-24 | Syrian | ما في أحلى من هيك شغل! | joy | Negation forms a superlative: "nothing is nicer than this". |
| G-25 | Syrian | ما قصّرتوا، وصلت قبل الموعد. | joy | Understatement: "you did not fall short" is praise. |
| G-26 | Syrian | ما رح عيد الطلب منكن بحياتي. | anger | A hostile refusal to order again; the negation carries the anger. |
| G-27 | English | Not bad at all, actually. | joy | Understatement is approval. |
| G-28 | Syrian | ما زعلت، بس كنت متوقع اللون أفتح شوي. | neutral, tick unclear | The writer denies being upset; the mismatch is mild. Note: "denies upset; mild colour mismatch". |

### 4.8 Mixed Arabic and English (code-mixing)

Label code-mixed text like any other. English words inside Arabic (الـ packaging) and Arabic words inside English (mashallah, shukran, yalla) carry the same emotions they carry in their own language.

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-29 | Syrian | الـ packaging كان top بس الـ delivery أخدت أسبوعين، شي بيعصّب. | joy, anger | Praise for the packing; «بيعصّب» is irritation at the delay. |
| G-30 | English | Ordered the copper tray for Eid, mashallah it's stunning. Shukran! | joy | Praise and thanks, in both languages. |
| G-31 | MSA | الجودة excellent والسعر مناسب جداً. | joy | Approval in both languages. |

### 4.9 Mixed reviews

Answer every emotion the review shows, even when they pull in opposite directions.

| Id | Language | Text | Answer | Why |
| --- | --- | --- | --- | --- |
| G-32 | MSA | لم يعجبني التغليف أبداً، كان ممزقاً ومتسخاً، لكن القطعة نفسها جميلة. | disgust, joy | Distaste for the dirty packing, praise for the piece. |
| G-33 | English | Love the lantern, but the courier was rude and threw the box at my door. | joy, anger | Delight with the piece, anger at the courier. |

### 4.10 Stars are never shown

You never see the stars, and you should not guess them. A review whose text praises the piece is joy even if, unknown to you, it came with one star. Text and stars that disagree are an edge case the benchmark measures separately.

## 5. The six questions

These are quoted word for word from [`questions.json`](../../../ai-services/review-emotion/benchmark/questions.json). The labelling tool shows the Arabic rendering; the English text is what Jev receives as each Noul's `instructions` and `criteria`. Each question asks about one emotion, and a yes always means the emotion is present.

### Q1. joy (الفرح / الرضا)

- **Question (Noul `instructions`):** Does the writer of this review express or clearly imply joy (happiness, satisfaction, approval, gratitude or delight)?
- **Yes (`criteria.true`):** Yes when the writer shows pleasure or satisfaction in their own words: praise (beautiful, excellent, well made), thanks, a recommendation, delight, affection for the piece, relief that something turned out well, or confident hope about the store or a next order. Mild satisfaction counts, and joy can sit beside negative emotions in a mixed review.
- **No (`criteria.false`):** No when the review only states facts without approval (it arrived, it matches the photo, the size is 30 cm), when the praise is sarcastic and the writer is really unhappy, or when the praise is negated (not nice, not worth it).
- **Arabic, as the labelling tool shows it:** هل يعبّر كاتب المراجعة عن الفرح أو الرضا (السعادة، الاستحسان، الامتنان، البهجة) أو يلمّح إليه بوضوح؟

### Q2. sadness (الحزن / خيبة الأمل)

- **Question (Noul `instructions`):** Does the writer of this review express or clearly imply sadness (disappointment, regret, sorrow or feeling let down)?
- **Yes (`criteria.true`):** Yes when the writer feels let down or sorry: the piece or the service fell short of what they hoped, they regret the purchase, they call it a shame or a pity, or they have lost confidence in the store. Disappointment is the most common case in reviews.
- **No (`criteria.false`):** No for blame, irritation or demands with no sign of being let down (that is anger), for distaste at the object itself (that is disgust), and for a defect reported only as a fact.
- **Arabic, as the labelling tool shows it:** هل يعبّر الكاتب عن الحزن أو خيبة الأمل (الأسف، الندم، الإحساس بالخذلان) أو يلمّح إليه بوضوح؟

### Q3. anger (الغضب)

- **Question (Noul `instructions`):** Does the writer of this review express or clearly imply anger (annoyance, irritation, frustration or rage at someone or something they hold responsible)?
- **Yes (`criteria.true`):** Yes when the writer complains with blame or irritation: calls the service unacceptable, accuses the store or the courier, protests a delay, rudeness or a broken promise, demands a refund in a hostile tone, insults, or mocks the store sarcastically. Mild annoyance counts.
- **No (`criteria.false`):** No when the writer is only let down (sadness) or only finds the object distasteful (disgust) without blaming anyone, and for a calm request (could you send a replacement?).
- **Arabic, as the labelling tool shows it:** هل يعبّر الكاتب عن الغضب (الانزعاج، الضيق، الإحباط، السخط تجاه جهة يحمّلها المسؤولية) أو يلمّح إليه بوضوح؟

### Q4. fear (الخوف / القلق)

- **Question (Noul `instructions`):** Does the writer of this review express or clearly imply fear (worry, anxiety, nervousness or doubt about something that may go wrong)?
- **Yes (`criteria.true`):** Yes when the writer is worried now or about what comes next: that a fragile piece will break, a colour will fade, the item is not genuine, a payment or refund will not come through, or a next order will go wrong. Hesitating to order again because of such a risk counts.
- **No (`criteria.false`):** No for a worry the review says has passed (I was worried, but it arrived intact: that is relief, which counts as joy), for anger or disappointment about what already happened, and for a plain instruction (please pack it well) that states no worry.
- **Arabic, as the labelling tool shows it:** هل يعبّر الكاتب عن الخوف أو القلق (التوتر، الشك، الخشية من أمر قد يحدث) أو يلمّح إليه بوضوح؟

### Q5. disgust (النفور / الاستياء)

- **Question (Noul `instructions`):** Does the writer of this review express or clearly imply disgust (revulsion, distaste, strong dislike or contempt for the product, its condition or the way they were treated)?
- **Yes (`criteria.true`):** Yes when the writer finds the thing itself repellent or contemptible: ugly, tacky, cheap-looking, dirty, smelly, fake, worthless, a strong dislike of the piece (I did not like it at all), or contempt for how customers are treated (a disgraceful way to deal with people).
- **No (`criteria.false`):** No for irritation or blame without distaste (that is anger), for disappointment that the piece is less good than hoped (that is sadness), and for a mild preference (I would have liked a darker colour).
- **Arabic, as the labelling tool shows it:** هل يعبّر الكاتب عن النفور أو الاستياء (الاشمئزاز، الكره الشديد، الاحتقار) من المنتج أو حالته أو من طريقة المعاملة، أو يلمّح إليه بوضوح؟

### Q6. surprise (المفاجأة)

- **Question (Noul `instructions`):** Does the writer of this review express or clearly imply surprise (astonishment, amazement or something unexpected, pleasant or unpleasant)?
- **Yes (`criteria.true`):** Yes when the writer signals that something was unexpected: I did not expect, I cannot believe, it was much bigger or smaller than I thought, wow used as amazement, shock at what arrived, or puzzlement at something unexpected (why is the colour different?). Add joy or a negative emotion when one is also present.
- **No (`criteria.false`):** No when things went as the writer expected, for an exclamation that only strengthens praise or a complaint (very very nice!!), and for a rhetorical question that voices anger rather than astonishment.
- **Arabic, as the labelling tool shows it:** هل يعبّر الكاتب عن المفاجأة (الدهشة، الذهول، أمر غير متوقَّع، سارّاً كان أم مزعجاً) أو يلمّح إليه بوضوح؟

## 6. Decisions for the owner's review

v0 settles these boundaries one way. Each is open until the owner approves the guideline on the dev set:

1. «الاستياء» is split by target: aversion to the thing is disgust, displeasure at a responsible party is anger (4.1).
2. A plain factual positive review is neutral; any approval in the writer's own words makes it joy (4.3).
3. A defect reported only as a fact is neutral, not sadness (4.2, G-08).
4. A worry the review says has passed is relief, which is joy, not fear (3.6, 4.4).
5. Sarcastic praise of the store is anger (4.6).
6. Confident hope counts as joy and lost confidence as sadness, matching how the training labels optimism and pessimism were mapped (section 2).

## 7. Sources

The task framing and definitions follow SemEval-2018 Task 1 E-c (Mohammad and Kiritchenko 2018; Mohammad et al. 2018), GoEmotions (Demszky et al. 2020, Appendix A) and BRIGHTER (Muhammad et al. 2025, Appendix C). The boundary points come from the #120 research note on annotation and agreement, and the rule that a yes always means "present" comes from TypeSafe's Noul writing guidance.
