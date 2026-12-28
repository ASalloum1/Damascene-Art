# A product in the customer's room: two trials of image models (#402)

A customer opens a product, adds a photo of a room, and may write where the product should stand. An image model then returns the same photo with the product in it. This page describes the two paid trials of 2026-12-28 that compared models and wordings for that picture. It is written to be lifted into the graduation report.

There are no pictures here: the product photos belong to the owner. Numbers and judgements only.

## The question

Can an image model put a given product into a given photo so that a customer can judge the product by it? That needs four things at once:

1. **Product:** its shape, colours, inlay and writing are those of the photo in the shop.
2. **Size:** it has its real size beside the furniture.
3. **Spot:** it stands upright on a surface that is already in the photo, where the customer asked for it.
4. **Room:** everything else in the photo is as the customer took it.

A picture that fails one of them can mislead a customer, so a picture counts as good only when all four hold.

## What was compared

**Pairs.** Four products of the shop and four photos of rooms under free licences (Wikimedia Commons).

| Pair | Product | Room | What the customer writes |
| --- | --- | --- | --- |
| Vase | ceramic vase with Arabic writing | living room, dining table with a patterned cloth and newspapers | «على الطاولة» (on the table) |
| Dark room | square box with white shell inlay | dark phone photo, television on a metal shelf | nothing |
| Coffee table | the same square box | bright living room, dark coffee table with a tray on it | nothing |
| Shelf | octagonal mosaic box | tall photo of a crowded wooden shelf | nothing |
| Table | kidney-shaped coffee table with three legs and a star pattern in shell | the living room of the first pair | «على الأرض أمام المكتبة» (on the floor in front of the bookshelves) |

The table is the last picture. It was made after the decision, through the finished page of the shop, because no large product had been tried.

**Models.** Prices are Google's, for a picture of about 1,000 pixels, on 2026-12-28.

| | First trial | Second trial |
| --- | --- | --- |
| Model | `gemini-3.1-flash-lite-image`, the one the shop used before | `gemini-nano-banana-3` |
| Thinking level | `minimal` | `medium` (the model's default), and `minimal` for two pictures |
| Price of one picture alone | $0.0336 | $0.0336 |
| A million tokens of input / of thinking | $0.25 / $1.50 | $1.50 / $7.50 |

**Wordings.** Each request sends the product's photo, the photo of the room and an English text. The text changed after each kind of failure:

| | What it added |
| --- | --- |
| A | Keep the product and the room, give the product its real size, set it on a real surface |
| B | Asks for an edit of the photo of the room. Usual sizes in centimetres, and things to measure them by. Never a cloth, a stand or a shelf made for the product |
| C | The product is the only new thing: no furniture longer, copied or moved to make room for it. Measures only by furniture that is in the photo |
| D | The camera stays: no zoom, crop or turn. The product is seen a little from above, never from straight above, and never hangs on a wall or in the air |

D is the text in the scene service today (`PLACE_PRODUCT_TEMPLATE` in `ai-services/scene-generation/app/prompts.py`). The first trial used A to C. All pictures of the second trial used D.

**Judging.** Each picture was laid beside the photo of the room and judged by eye on the four points, by the same agent that ran the trial. No customer and no second judge took part.

## Results

Seconds are measured on the laptop, from sending the request to the finished picture. The cost of a call is worked out from the numbers of tokens in Google's answer.

### First trial: `gemini-3.1-flash-lite-image`

| No. | Pair | Wording | Seconds | Cost | Product | Size | Spot | Room |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Coffee table | A | 9.7 | $0.035 | yes | no, about twice too large | yes | no, the tray is gone |
| 2 | Shelf | A | 5.6 | $0.035 | yes | no, too large | no, tilted | no, a carpet was added |
| 3 | Vase | A | 6.0 | $0.035 | yes | no, giant | no, on a cloth in the air | no, that cloth was added |
| 4 | Vase | B | 7.1 | $0.035 | yes | nearly | yes | no, longer table, a laptop and books were added |
| 5 | Shelf | B | 13.4 | $0.035 | yes | nearly | yes | nearly, a small object made way |
| 6 | Vase | C | 10.3 | $0.035 | yes | yes | yes | no, the camera moved closer |
| 7 | Dark room | C | 9.2 | $0.035 | yes | yes | no, hanging in the air, seen from above | yes |
| 8 | Coffee table | D | 20 | $0 | no picture: no connection to Google | | | |

One of 7 pictures (number 5) was good as a whole. The trial cost $0.24.

### Second trial: `gemini-nano-banana-3`

| No. | Pair | Thinking | Seconds | Cost | Product | Size | Spot | Room |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Vase | `medium` | 34.4 | $0.056 | yes, but not the writing | yes | yes | yes |
| 2 | Dark room | `medium` | 29.4 | $0.068 | yes | yes | yes | yes |
| 3 | Coffee table | `medium` | 20.9 | $0.056 | yes | yes | yes | yes |
| 4 | Shelf | `medium` | 23.7 | $0.062 | yes | yes | yes | yes |
| 5 | Vase | `minimal` | 23.7 | $0.043 | yes, but not the writing | a little large | yes | yes |
| 6 | Dark room | `minimal` | 13.6 | $0.043 | yes | yes | yes, with little shadow | yes |
| 7 | Vase, repeated | `medium` | 30.5 | $0.058 | yes, but not the writing | yes | yes | yes |
| 8 | Table, through the page | `medium` | 30.6 | about $0.06 | yes | yes | yes, with little shadow | yes |

With `medium`, size, spot and room were right in 6 of 6 pictures, and the repeated vase came to the same spot. With `minimal` the spot was right too, but the product looks a little pasted on. The trial cost about $0.45. The cost of picture 8 is an estimate: the shop's service does not keep the number of thinking tokens. Its seconds are those the customer waited, from the press to the answer.

### What the averages say

| | Pictures | Seconds, mean | Cost, mean | Size, spot and room all right or nearly |
| --- | --- | --- | --- | --- |
| Flash Lite, `minimal`, wordings A to C | 7 | 8.8 | $0.035 | 1 of 7 |
| Nano Banana 3, `minimal`, wording D | 2 | 18.7 | $0.043 | 2 of 2 |
| Nano Banana 3, `medium`, wording D | 6 | 28.3 | $0.060 | 6 of 6 |

## What failed, and why it matters

- **Size was the usual failure of the first model.** The product's photo is a close-up, and the model carried that size into the room. Naming real sizes and furniture to measure by (wording B) helped, but the model then changed the room to make space.
- **The first model repaired its own mistakes by inventing things:** a cloth under a vase that stands nowhere, a longer table, a carpet. Google's page says of this model that it is not optimised for several input pictures, and this request always has two.
- **Small writing is the weak point of the second model.** The vase is about 60 pixels wide in the finished picture. Its writing looks like writing, but from close by it is no longer the same words. In picture 6 of the first trial, where the camera had moved closer and the vase was about twice as large, the words were right.
- **A connection can fail.** The page then says that no picture can be made now.

## Limits of these trials

- **Model and wording changed together.** Wording D never got a picture from the first model, because that call had no connection. So a part of the gain can come from the words.
- **Few pictures:** 7 and 8, five pairs, one pair repeated with the same settings. That shows a clear difference, not a rate of success.
- **One judge,** who knew which model had made each picture.
- **Not tried:** more than one large product, a wish that is hard to fulfil, a larger picture of 2,000 pixels ($0.0504 before thinking and input), which may keep small writing better.
- **Seconds are of one day** on one connection.

## The decision

On 2026-12-28 the owner of the shop chose `gemini-nano-banana-3` with `medium` thinking for the room picture alone: right far more often, for about three times the wait and $0.025 more a picture. It has a setting of its own ([ADR 0026](../../../decisions/0026-scene-generation-model-limits-and-sizes.md)). The edit of a photo in a custom order and the marketing pictures stay on the first model: they have one input picture, and their trial of 2026-12-07 chose it.

Three things in the shop follow from the choice:

- **The wait is told.** The page says that a picture takes about half a minute and runs a clock.
- **No picture is paid for twice.** A second press for the same picture is refused while the first is drawn, and a customer who leaves the page, or whose phone loses its connection, finds the picture when they come back.
- **Five pictures a day for a customer,** instead of 30. That is $0.30 a day at most. Attempts for which Google bills nothing do not count.
