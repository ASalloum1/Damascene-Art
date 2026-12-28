# A product as a customer wishes it: two trials of one image model (#402)

A customer opens a product and writes what they want changed: a name in mother-of-pearl, a dedication burnt by laser, black wood. An image model then returns the shop's own photo with that change in it. The picture goes with a custom order, and the workshop answers whether it can be made and for how much. This page describes the two paid trials of 2026-12-28 before the feature was built. It is written to be lifted into the graduation report.

There are no pictures here: the product photos belong to the owner. Numbers, prompts and judgements only.

## The questions

1. Can the model write a customer's name on a product, right to the letter, and leave the rest of the product as it is?
2. If so, can **one** prompt take what customers write in their own words, in spoken Arabic or in English, without anybody choosing the place on the product by hand?

A wrong letter in a name is worse than no picture, so the text is judged letter by letter, dots, hamza and madda included.

## How both were done

- Model `gemini-nano-banana-3`, thinking level `medium`, a picture of about 1,000 pixels: the settings that had just been chosen for the picture of a product in the customer's room ([its trials](../room-picture/README.md)).
- One input picture: the shop's own photo of the product, as JPEG, at most 1,400 pixels long. The answer is asked for in the nearest format.
- One call for each picture. Nothing was made twice to pick the better one.
- The pictures were judged by eye on enlarged cuts of every text, by the same agent that ran the trials. No customer and no second judge took part.
- Prices are Google's on 2026-12-28, worked out from the numbers of tokens in its answer: input $1.50, text and thinking $7.50, pictures $30 for a million tokens.

## First trial: a name in mother-of-pearl

The place of the name and its letters, one by one, were written by hand for each product.

| No. | Name | Product | Seconds | Cost | Letters and dots | The rest of the product |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | سارة | round pocket mirror | 20.7 | $0.057 | right | The tulip gave way as asked. A small yellow dot under it went too, and the name nearly touches a flower |
| 2 | ليان | box with a star medallion | 34.0 | $0.071 | right | Only the medallion gave way |
| 3 | محمد وسارة | smooth octagonal tray | 30.1 | $0.057 | right | No change seen |
| 4 | عبد الرحمن | wooden bag with a handle | 31.1 | $0.069 | right | Some small shell pieces at the lower end of the pattern went or moved to make room |

4 of 4 names right, $0.254 in all, 29 s and $0.063 a picture on average.

**The prompt**

```text
Image 1 is a catalogue photograph of a handmade Damascene piece of wood with inlay of mother-of-pearl.
Edit it: add one name to the piece, as if the workshop had made it to order. Everything else in the photograph stays exactly as it is.

THE NAME
- Write exactly this Arabic text and nothing else: {name}
- Its letters in order, from right to left: {letters}. Join them as Arabic is written, with every dot in its right place and number. Add no letter, no dot, no vowel mark and no ornament that is not in the text. Do not translate it and do not write it in Latin letters.
- A bold, clear Naskh hand that is easy to read, large enough to read at first sight.

THE CRAFT
- The letters are cut out of flat white mother-of-pearl and laid flush into the wood, like the shell that is already on the piece: the same soft shine, the same colour, fine joints. They are not painted, not engraved, not raised, not glowing.
- They lie in the surface and follow its perspective, light and shadow.

THE PLACE
- Put the name {where}.

THE REST
- Keep the camera, the background, the light, the shape, the wood and every other part of the inlay as they are. Add no frame, no logo, no watermark and no other text.
```

What it left open: a customer will not write the place on the product, nor spell a name letter by letter.

## Second trial: any wish, in the customer's own words

Eight wishes, one prompt. Six are free text only, as in the form of a custom order. Two also bring the choices of the card in the assistant: the words, the hand (Naskh, Ruqaa, Kufic) and the way (shell or laser).

| No. | The wish as typed | Product | Seconds | Cost | Text right? | Wish done? |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | بدي اسم ليان محفور ليزر على الصينية | smooth octagonal tray | 43.2 | $0.059 | yes | Yes. The model chose the plain wood above the middle |
| 2 | Please write Sarah on it in mother of pearl | wooden bag with a handle | 29.2 | $0.049 | yes | Yes, on the plain front, the pattern untouched |
| 3 | اكتبوا رؤى وآية بالصدف على الغطاء | carved box with a flower | 26.5 | $0.053 | yes, hamza and madda too | Yes. Only the middle of the medallion gave way |
| 4 | اكتبوا بيت الحلبي بخط الرقعة حفر ليزر على الطاولة الكبيرة | set of three tables | 25.6 | $0.052 | yes | Yes, on the large table, in Ruqaa |
| 5 | اسم على مرآة هدية, with the choices نور, Kufic, shell | pocket mirror | 19.0 | $0.059 | yes | Yes. The flower in the middle gave way |
| 6 | خلي الاسم أكبر، وحفر ليزر بدل الصدف, with the choices محمد وسارة, laser | picture 3 of the first trial | 13.7 | $0.044 | yes | **Half.** Laser yes, larger no: as wide as before |
| 7 | بدي نفس الطاولة بس خشبها أسود | table with stars | 12.9 | $0.045 | no text | Yes. Shape and stars look kept; they were not counted |
| 8 | حفر ليزر: إلى أمي الغالية، كل عام وأنت بخير | smooth octagonal tray | 27.0 | $0.061 | yes, seven words | Yes, but small |

The text was right in 7 of 7, the whole wish was done in 7 of 8. $0.422 in all, $0.053 a picture. 13 to 43 s, half of them within 26 s. Two calls failed in our own script before they were sent, and were repeated.

**The prompt** is `PRODUCT_WISH_TEMPLATE` in [`prompts.py`](../../../ai-services/scene-generation/app/prompts.py), word for word. It holds the wish between `<<<` and `>>>` and tells the model to read only a change of the product in it. It then says what to do with words (copy them letter for letter, choose the calmest plain wood unless a place is named), how shell and laser look, and that everything else stays.

## What the shop does with it

- **Free words are enough.** The model tells the name from the sentence around it, in spoken Arabic too, and finds a sensible place. So the form of a custom order asks for no more than it did before, and has one button.
- **Every new picture starts from the product's own photo,** with all the wishes so far. Number 6 started from the picture made before, and "larger" was ignored. Starting anew was decided from this one case and has not been tried itself.
- **The name is text all the way.** It is typed by the customer, shown again beside the picture and sent with the order as text. Nobody ever reads it off the picture.
- **The picture promises nothing.** It says that it is approximate and made by AI, and that the shop confirms whether the product can be made, and its price, before anybody pays. No price and no cart stand beside it.
- **Paid once, five a day,** together with the pictures of a product in a room.

## Limits of these trials

- **Few pictures:** 12, by one model on one day. They show that it can work, not how often it fails. A model that wrote 11 texts right can still misspell the twelfth.
- **One judge,** who knew the wishes.
- **The workshop was not asked.** Some letters are thinner than a craftsman may be able to cut from shell. The picture shows a wish, not what can be made.
- **Not tried:** names with shadda, two lines, a wish that the workshop cannot make or that has nothing to do with the product, the same wish twice, products without wood (vases, brass, cups), Naskh and Ruqaa as choices of the card, and a name without any sentence around it. For the last one the service writes "Please write … on it", the wording of number 2.
