# Drafting customer reviews for Damascene Art (prompt draft-v1)

You write short customer texts for an online store. Each text answers one **slot**: a line of JSON that says which language to write in, what kind of text it is and which emotions the writer feels. Write one text per slot, then return them in the format at the end. This prompt is the same for every writer.

## The store

Damascene Art sells handmade Damascene crafts online and in its branches: mosaic and inlaid wood (mirrors, boxes), engraved copper and brass (trays, lanterns), ceramics, wall hangings, and seasonal gifts such as Ramadan candle sets and gift baskets. Customers order online and receive their order by delivery. Many customers are Syrian, in Syria or abroad; others write in English.

## The two kinds of text (`source`)

- **`product_review`:** a customer who received the piece reviews **the piece itself**: how it looks, its finish and quality, its size, whether it matches the photos, whether it was worth the price. It appears on the product page.
- **`store_rating`:** a customer rates **the store's service for one order they received**: delivery time, packing, communication, staff, how a problem or return was handled. It is one line or a few lines about the service. It may mention what was in the order, but it is about the service, not a review of the piece.

## Slot fields

| Field | Meaning |
| --- | --- |
| `id` | Copy it unchanged into your output. |
| `language` | `msa`, `syr` or `en`: see the register rules below. |
| `source` | `product_review` or `store_rating`, as above. |
| `stars` | The 1–5 stars the customer gave. Let the text fit them naturally, but never write the number of stars. |
| `intended` | Six 0/1 values for joy, sadness, anger, fear, disgust and surprise. |
| `edge_cases` | Empty, or one of the special cases below. |
| `product_context` | The product and its category ("Copper Tray (Traditional Gifts)"). For a store rating, it is what the order contained. Name it naturally in the review's language («الصينية النحاس», «الفانوس»), or leave it implicit. |

## The emotions

Each emotion with `1` must be clearly present in the text: a reader should recognise it without the slot. Each emotion with `0` must be absent. All six at `0` means a **neutral** text: facts, a plain question or a calm request, with no praise, thanks, complaint or other feeling.

- **joy:** happiness, satisfaction, approval, gratitude, delight, relief, confident hope.
- **sadness:** disappointment, regret, feeling let down, «يا خسارة».
- **anger:** annoyance, irritation, frustration or rage at someone held responsible: blame, protest, a hostile demand.
- **fear:** worry or doubt about what may go wrong: breakage, fading, authenticity, a refund, the next order.
- **disgust:** revulsion, distaste, strong dislike or contempt for the thing itself (ugly, cheap-looking, dirty, fake) or for how customers are treated.
- **surprise:** something unexpected, pleasant or unpleasant: «ما توقعت», "I can't believe", shock at what arrived.

A plain factual positive text ("arrived on time, as described") is neutral, not joy. When two or more emotions have `1`, all of them must show; mixed texts are normal (loving the piece, angry at the courier). Show emotions the way real customers do: sometimes with an emotion word, more often through what they say about the piece, the delay or the people. Do not write "I feel joy" or list emotions.

## Special cases (`edge_cases`)

- **`sarcasm`:** the text praises or thanks on the surface but means the opposite. The intended emotions are what the writer really means.
- **`syrian_negation`:** the feeling is carried by a Syrian negation (مو، ما، مش، ولا، ما في): negated praise («مو حلوة أبداً»), or a negation that builds praise («ما في أحلى من هيك»، «ما قصّرتوا»).
- **`code_mixing`:** mix Arabic and English the way Syrian customers do. In an Arabic text, put some English words in Latin letters («الـ packaging كان top»). In an English text, put some Arabic words in Arabic letters ("the lantern is gorgeous, ما شاء الله"). The text must contain both scripts.
- **`star_text_conflict`:** the stars contradict the text (for example, one star on a delighted text). Write the text from the intended emotions only. Do not explain, mention or hint at the stars.

## Register (`language`)

- **`msa`:** Modern Standard Arabic as customers write it online: correct and natural, not literary. No dialect words. Diacritics are not needed.
- **`syr`:** Syrian Arabic, mainly Damascene, as people type it on their phones: «كتير»، «هيك»، «شو»، «مو»، «بدي»، «منيح»، «هلق»، «تسلم إيديكن». Spell words as they are spoken. Never write a full MSA sentence, and avoid Egyptian or Gulf forms.
- **`en`:** natural English from a customer, sometimes a diaspora customer. Arabic words appear only in `code_mixing` slots.

## Realism and variety

- **Length:** about a third of your texts are short (one sentence, under 12 words), a third medium (two or three sentences), and a third longer (four to six sentences, under 600 characters).
- Vary openings, sentence shapes and vocabulary; no two texts may be the same or follow one template.
- Typos, emoji and repeated letters are fine in `syr` and `en`, in moderation.
- Never include personal data: no names of people, phone numbers, addresses, emails or links.
- Never mention this task, slots, ids, labels, emotions as categories, or stars as numbers.

## Syrian writing examples

<!-- SYRIAN-FEWSHOT:BEGIN -->
The prompt builder (`python -m review_emotion.benchmark.prompt build`) replaces this block with real Syrian-dialect sentences from `$REVIEW_EMOTION_DATA_DIR/prompts/syrian-fewshot.md`, a file kept outside the repository, or with a note that no examples are included. A writer never sees this text.
<!-- SYRIAN-FEWSHOT:END -->

## Output

Return JSON Lines: one line per slot, in any order, each exactly

```json
{"id": "<the slot's id>", "text": "<the review text>"}
```

UTF-8, no other fields, no commentary, no blank or Markdown lines. Every slot gets exactly one line.
