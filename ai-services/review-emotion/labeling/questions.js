// Generated from ai-services/review-emotion/benchmark/questions.json; do not edit.
// Regenerate: python -m review_emotion.benchmark.questions --write-js
window.BENCHMARK_QUESTIONS = {
  "version": "v1",
  "status": "Approved by the owner on 2026-12-15. Frozen with the guideline on the dev set; see docs/academic/review-emotion/labelling-protocol.md.",
  "emotions": [
    "joy",
    "sadness",
    "anger",
    "fear",
    "disgust",
    "surprise"
  ],
  "questions": [
    {
      "emotion": "joy",
      "instructions": "Does the writer of this review express or clearly imply joy (happiness, satisfaction, approval, gratitude or delight)?",
      "criteria": {
        "true": "Yes when the writer shows pleasure or satisfaction in their own words: praise (beautiful, excellent, well made), thanks, a recommendation, delight, affection for the piece, relief that something turned out well, or confident hope about the store or a next order. Mild satisfaction counts, and joy can sit beside negative emotions in a mixed review.",
        "false": "No when the review only states facts without approval (it arrived, it matches the photo, the size is 30 cm), when the praise is sarcastic and the writer is really unhappy, or when the praise is negated (not nice, not worth it)."
      },
      "ar": {
        "label": "الفرح / الرضا",
        "question": "هل يعبّر كاتب المراجعة عن الفرح أو الرضا (السعادة، الاستحسان، الامتنان، البهجة) أو يلمّح إليه بوضوح؟",
        "yes": "نعم عند المديح بكلمات الكاتب، أو الشكر، أو التوصية، أو البهجة، أو الارتياح لأن الأمر انتهى على خير، أو الثقة المتفائلة بالمتجر. الرضا الخفيف يُحسب، ويجتمع الفرح مع مشاعر سلبية في المراجعة المختلطة.",
        "no": "لا عند سرد الوقائع دون استحسان (وصلت، مطابقة للصورة)، أو عند المديح الساخر، أو المديح المنفي (مو حلوة، ما بتستاهل)."
      }
    },
    {
      "emotion": "sadness",
      "instructions": "Does the writer of this review express or clearly imply sadness (disappointment, regret, sorrow or feeling let down)?",
      "criteria": {
        "true": "Yes when the writer feels let down or sorry: the piece or the service fell short of what they hoped, they regret the purchase, they call it a shame or a pity, or they have lost confidence in the store. Disappointment is the most common case in reviews.",
        "false": "No for blame, irritation or demands with no sign of being let down (that is anger), for distaste at the object itself (that is disgust), and for a defect reported only as a fact."
      },
      "ar": {
        "label": "الحزن / خيبة الأمل",
        "question": "هل يعبّر الكاتب عن الحزن أو خيبة الأمل (الأسف، الندم، الإحساس بالخذلان) أو يلمّح إليه بوضوح؟",
        "yes": "نعم عندما يشعر الكاتب بالخذلان: القطعة أو الخدمة أقل مما أمِل، أو يندم على الشراء، أو يقول «حرام» و«يا خسارة»، أو فقد ثقته بالمتجر.",
        "no": "لا عند اللوم والانزعاج دون خيبة (هذا غضب)، أو عند النفور من الشيء نفسه (هذا نفور)، أو عند ذكر عيب كواقعة فقط."
      }
    },
    {
      "emotion": "anger",
      "instructions": "Does the writer of this review express or clearly imply anger (annoyance, irritation, frustration or rage at someone or something they hold responsible)?",
      "criteria": {
        "true": "Yes when the writer complains with blame or irritation: calls the service unacceptable, accuses the store or the courier, protests a delay, rudeness or a broken promise, demands a refund in a hostile tone, insults, or mocks the store sarcastically. Mild annoyance counts.",
        "false": "No when the writer is only let down (sadness) or only finds the object distasteful (disgust) without blaming anyone, and for a calm request (could you send a replacement?)."
      },
      "ar": {
        "label": "الغضب",
        "question": "هل يعبّر الكاتب عن الغضب (الانزعاج، الضيق، الإحباط، السخط تجاه جهة يحمّلها المسؤولية) أو يلمّح إليه بوضوح؟",
        "yes": "نعم عند الشكوى مع اللوم أو الضيق: «غير مقبول»، اتهام المتجر أو المندوب، الاحتجاج على تأخير أو سوء معاملة أو وعد لم يُنفَّذ، المطالبة بالاسترداد بنبرة عدائية، الشتم، أو السخرية من المتجر. الانزعاج الخفيف يُحسب.",
        "no": "لا عندما يكون الكاتب مخذولاً فقط (حزن) أو نافراً من الشيء دون لوم أحد (نفور)، ولا عند الطلب الهادئ (ممكن تبعتولي بديل؟)."
      }
    },
    {
      "emotion": "fear",
      "instructions": "Does the writer of this review express or clearly imply fear (worry, anxiety, nervousness or doubt about something that may go wrong)?",
      "criteria": {
        "true": "Yes when the writer is worried now or about what comes next: that a fragile piece will break, a colour will fade, the item is not genuine, a payment or refund will not come through, or a next order will go wrong. Hesitating to order again because of such a risk counts.",
        "false": "No for a worry the review says has passed (I was worried, but it arrived intact: that is relief, which counts as joy), for anger or disappointment about what already happened, and for a plain instruction (please pack it well) that states no worry."
      },
      "ar": {
        "label": "الخوف / القلق",
        "question": "هل يعبّر الكاتب عن الخوف أو القلق (التوتر، الشك، الخشية من أمر قد يحدث) أو يلمّح إليه بوضوح؟",
        "yes": "نعم عندما يقلق الكاتب الآن أو مما سيأتي: أن تنكسر قطعة هشة، أو يبهت اللون، أو تكون القطعة غير أصلية، أو لا يصل المبلغ المسترد، أو يتكرر الخطأ في الطلب القادم. التردد في الطلب مجدداً بسبب هذا الخطر يُحسب.",
        "no": "لا عن قلق تقول المراجعة إنه زال (كنت خايف بس وصلت سليمة: هذا ارتياح يُحسب فرحاً)، ولا عن غضب أو خيبة مما حدث، ولا عن طلب عادي (الرجاء التغليف جيداً) لا يذكر قلقاً."
      }
    },
    {
      "emotion": "disgust",
      "instructions": "Does the writer of this review express or clearly imply disgust (revulsion, distaste, strong dislike or contempt for the product, its condition or the way they were treated)?",
      "criteria": {
        "true": "Yes when the writer finds the thing itself repellent or contemptible: ugly, tacky, cheap-looking, dirty, smelly, fake, worthless, a strong dislike of the piece (I did not like it at all), or contempt for how customers are treated (a disgraceful way to deal with people).",
        "false": "No for irritation or blame without distaste (that is anger), for disappointment that the piece is less good than hoped (that is sadness), and for a mild preference (I would have liked a darker colour)."
      },
      "ar": {
        "label": "النفور / الاستياء",
        "question": "هل يعبّر الكاتب عن النفور أو الاستياء (الاشمئزاز، الكره الشديد، الاحتقار) من المنتج أو حالته أو من طريقة المعاملة، أو يلمّح إليه بوضوح؟",
        "yes": "نعم عندما يجد الكاتب الشيء نفسه منفّراً أو تافهاً: بشع، رخيص المنظر، وسخ، ريحته كريهة، مزيّف، «مقرف»، «زبالة»، أو كره شديد للقطعة (ما عجبتني أبداً)، أو احتقار لطريقة التعامل مع الزبائن.",
        "no": "لا عند الانزعاج أو اللوم دون نفور (هذا غضب)، أو عند خيبة لأن القطعة أقل مما أمِل (هذا حزن)، أو عند تفضيل بسيط (كنت بحب لون أغمق)."
      }
    },
    {
      "emotion": "surprise",
      "instructions": "Does the writer of this review express or clearly imply surprise (astonishment, amazement or something unexpected, pleasant or unpleasant)?",
      "criteria": {
        "true": "Yes when the writer signals that something was unexpected: I did not expect, I cannot believe, it was much bigger or smaller than I thought, wow used as amazement, shock at what arrived, or puzzlement at something unexpected (why is the colour different?). Add joy or a negative emotion when one is also present.",
        "false": "No when things went as the writer expected, for an exclamation that only strengthens praise or a complaint (very very nice!!), and for a rhetorical question that voices anger rather than astonishment."
      },
      "ar": {
        "label": "المفاجأة",
        "question": "هل يعبّر الكاتب عن المفاجأة (الدهشة، الذهول، أمر غير متوقَّع، سارّاً كان أم مزعجاً) أو يلمّح إليه بوضوح؟",
        "yes": "نعم عندما يشير الكاتب إلى أمر لم يتوقعه: «ما توقعت»، «مو مصدّق»، أكبر أو أصغر بكثير مما ظن، «يا سلام» للدهشة، الصدمة مما وصل، أو الحيرة من أمر غير متوقع (ليش اللون مختلف؟). أضف الفرح أو الشعور السلبي إن وُجد معها.",
        "no": "لا عندما جرت الأمور كما توقّع الكاتب، ولا عند تعجّب يقوّي المديح أو الشكوى فقط (كتير كتير حلوة!!)، ولا عند سؤال استنكاري يعبّر عن غضب لا عن دهشة."
      }
    }
  ]
};
