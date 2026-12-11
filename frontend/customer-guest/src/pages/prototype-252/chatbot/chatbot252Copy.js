// PROTOTYPE ONLY (#252): the extra customer copy of assistant variants B and C. The shared
// strings stay in components/chatbot/chatbotCopy.js. «المنتجات», digits 0-9, no em dashes.

const ar = {
  online: 'متاح الآن',
  offlineStatus: 'غير متصل',
  downStatus: 'متوقف مؤقتاً',
  greeting: 'أهلاً بك في الفن الدمشقي',
  intro: 'أساعدك على اختيار المنتج المناسب، وأجيب عن أسئلتك حول الطلب والدفع والعناية بالمنتجات، وأشرح الحرف الدمشقية.',
  suggestionsLabel: 'ابدأ بسؤال',
  suggestions: [
    'اقترح لي منتجاً هادئاً لغرفة الجلوس',
    'كيف يتم الدفع والتوصيل؟',
    'كيف أعتني بصندوق مطعّم بالصدف؟',
  ],
  topicsLabel: 'مواضيع شائعة',
  topics: [
    ['gift', 'اختيار منتج', 'ساعدني في اختيار منتج مناسب لهدية'],
    ['truck', 'الدفع والتوصيل', 'كيف يتم الدفع والتوصيل؟'],
    ['sparkles', 'العناية بالمنتجات', 'كيف أعتني بالمنتجات المطعّمة بالصدف؟'],
    ['ruler', 'الطلب المخصص', 'كيف أقدّم طلباً مخصصاً؟'],
    ['rotate', 'الإرجاع والاستبدال', 'ما سياسة الإرجاع والاستبدال؟'],
  ],
  note: 'يجيب المساعد آلياً وقد يخطئ. لأسئلة طلبك أو حسابك تواصل مع فريق الدعم.',
  contact: 'تواصل معنا',
  slow: 'الرد يستغرق وقتاً أطول من المعتاد. ما زال المساعد يكتب، ويمكنك الإيقاف متى شئت.',
  limitTitle: 'وصلت إلى حد الرسائل لهذه الدقيقة',
  limitBody: 'يمكنك إرسال رسالتك بعد قليل.',
  downTitle: 'المساعد غير متاح حالياً',
  downBody: 'تعذّر الوصول إليه عدة مرات. حاول لاحقاً، أو تواصل مع فريق الدعم.',
  newChat: 'محادثة جديدة',
  conversation: 'المحادثة',
  pickTopic: 'اختر موضوعاً شائعاً أو اكتب سؤالك.',
  sampleQuestion: 'كيف يتم الدفع والتوصيل؟',
};

const en = {
  online: 'Available now',
  offlineStatus: 'Offline',
  downStatus: 'Paused',
  greeting: 'Welcome to Damascene Art',
  intro: 'I can help you choose the right product, answer questions about ordering, payment and caring for your products, and explain Damascene crafts.',
  suggestionsLabel: 'Start with a question',
  suggestions: [
    'Suggest a calm product for a living room',
    'How do payment and delivery work?',
    'How do I care for a mother-of-pearl inlaid box?',
  ],
  topicsLabel: 'Popular topics',
  topics: [
    ['gift', 'Choosing a product', 'Help me choose a product as a gift'],
    ['truck', 'Payment and delivery', 'How do payment and delivery work?'],
    ['sparkles', 'Product care', 'How do I care for mother-of-pearl inlay?'],
    ['ruler', 'Custom orders', 'How do I place a custom order?'],
    ['rotate', 'Returns and exchanges', 'What is your returns and exchange policy?'],
  ],
  note: 'The assistant answers automatically and can make mistakes. For questions about your order or account, contact our support team.',
  contact: 'Contact us',
  slow: 'The reply is taking longer than usual. The assistant is still writing, and you can stop it at any time.',
  limitTitle: 'You reached the message limit for this minute',
  limitBody: 'You can send your message again shortly.',
  downTitle: 'The assistant is unavailable right now',
  downBody: 'It could not be reached several times. Try later, or contact our support team.',
  newChat: 'New conversation',
  conversation: 'Conversation',
  pickTopic: 'Pick a popular topic or write your question.',
  sampleQuestion: 'How do payment and delivery work?',
};

export function getChatbot252Copy(english) {
  return english ? en : ar;
}
