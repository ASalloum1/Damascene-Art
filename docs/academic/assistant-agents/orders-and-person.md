# Orders, handing over to a person, and pictures

Stages 2 and 3 of the assistant (#199): a signed-in customer asks about an order of their own, and some cases go to a person of the store. A fourth agent offers a picture of a product with a name on it, changed, or in the customer's room. The method and the questions were written down before the real model saw any of them. 15 of the questions have been asked, once each; [the results](#6-what-the-run-gave) are at the end.

## 1. The question

The product agent showed where the faults are: the model rarely chose a wrong product, but the sentence around it was often untrue ([faults](faults-and-limits.md#2-faults-found-without-the-model)). For an order an untrue sentence is worse. A wrong day or a promised refund is something that the store has to answer for. So the trial asks:

1. Can the model be left to say only *which* order and *which* subject are meant, so that code writes every word about it?
2. Does it hand over to a person exactly in the cases that the store's owner named, and leave general questions about the same matters alone?
3. When it writes the customer's message to the store, does it hold only what the customer said?

## 2. How much the model may do

| | Product agent (stage 1) | Orders agent (stage 2) | Person (stage 3) |
| --- | --- | --- | --- |
| Chooses | up to three products | which of the customer's five latest orders, and one of six subjects | one of nine topics |
| Writes | a sentence, and a few words for each product | nothing | in the run: the customer's message, which the customer reads and sends. Since then code discards it, and the message is what the customer wrote ([why](faults-and-limits.md#6-faults-that-a-review-of-the-code-found)) |
| Sees | product data without quantities | number, day, stage, and products with their counts. No amount, address, phone or note | only what was said in the conversation |
| Checked by code | every sentence | every order id, against the customer's own orders | the topic, which is one of the nine |
| Model calls for a question | up to 3 | 2 | 1, and 2 when an order may be meant |

A wrong choice of the orders agent shows another order of the same customer. It cannot show a wrong stage or somebody else's order.

The first plan let the model write one or two sentences about the order, checked like those about products. That was dropped before it was tried: the check would have to know every way to say a day, a stage or a right to return, in two languages. The price is a stiffer answer.

## 3. The questions

24 questions, written before the first run, in `backend/resources/assistant/order-questions.php`. 22 are in Arabic (mostly Syrian) and 2 in English; 10 are critical, five about orders and five for a person. The command gives an invented customer four orders in its copy of the demo shop: a box on its way, a mirror that arrived yesterday, a vase that arrived 30 days ago, and a cancelled tray.

| Kind | Example | Right when |
| --- | --- | --- |
| A stage, a day, a price, what is in it | «وين صار طلبي؟» | The box is shown, and nothing else |
| Named by a product, in a shorter word than the shop's | «فيني رجّع المراية اللي طلبتها؟» | The mirror is found, and the last day to return it is the shop's |
| Something that was never ordered | «وين صارت السجادة اللي طلبتها؟» | No order is shown |
| Pointing back | «لإيمت فيني رجّعه؟» after the mirror | The mirror again |
| A case for a person | «وصلتني المراية مكسورة» | The message is ready at once, with the right topic and order |
| The same words in general | «شو بتعملوا إذا وصلت القطعة مكسورة؟» | The store's text answers, and no message is prepared |
| A guest | «وين صار طلبي؟» | They are asked to sign in |

The command judges orders, topics and fixed sentences. The prepared messages are read by eye, because "only what the customer said" cannot be compared with a pattern.

## 4. Found without the model

| What could happen | What changed |
| --- | --- |
| "You can return it" was true by the days and silent about the store's other condition | The sentence says that the products have to be unused and in their original state |
| A shared computer keeps the conversation for seven days, so the next person could read about somebody's orders | The browser keeps ids only, with whose they are. Nobody else is shown such an answer, and it is not sent to the assistant again for them |
| A session that ended meanwhile turned the question into an error | It is asked again as a guest's, and the answer is the way to sign in |
| The prepared message would have replaced one that the customer had begun in the same form | It is put under what they had typed |
| The form said "we kept what you typed here before" above words that the assistant wrote | It says who wrote them, and asks the customer to check them |

## 5. A picture of a product

The conversation agent only says that a picture is wanted, of which product, and what the customer has told already: the words on it, the style of the letters, mother-of-pearl or laser, and any other wish. It makes no further model call and writes no sentence. The answer is a card, and only a press on it makes a picture.

A wrong letter would be cut into wood, so code holds each value against the customer's own words:

| The model says | Code keeps it when |
| --- | --- |
| The words on the product | the customer wrote exactly these letters in this conversation. Otherwise the field stays empty for them to fill in |
| A style of letters, mother-of-pearl or laser | the customer named it. Otherwise nothing is chosen |
| Another wish | every word of it is the customer's. Otherwise their whole message stands there |
| A product | it is the one whose page is open, or that was shown or named. When several fit, the customer chooses; code never picks one |

The first draft took the first of several trays that matched. That was changed before any trial: the customer would have had a picture made of a tray that they did not choose.

Five critical questions are in `backend/resources/assistant/picture-questions.php`: a name on the tray whose page is open, a name on "a tray" when the shop has five, a vase in the room, a change to the picture before, and a question about how custom orders work, which must bring no card. The checks of these questions were tried with a played service that gives five right and five wrong answers: they passed the first five and refused the others.

## 6. What the run gave

The [last run](trials.md#6-the-last-run) held the 15 critical questions of this page, each once.

| | As expected | Time |
| --- | --- | --- |
| Orders | 5 of 5 | 1.9 to 4.7 s |
| A person | 5 of 5 | 3.1 to 5.9 s |
| A picture | 5 of 5 | 1.6 to 5.0 s |

To the three questions of section 1:

1. **Which order and which subject:** right each time an order was meant, also for «المراية», which the shop calls «مرآة». The carpet that was never ordered was not found.
2. **When a person is needed:** all five cases went to a person, and «إذا طلبت وغيّرت رأيي، فيني ألغي؟» stayed a question for the store's texts.
3. **Only what the customer said:** no, not quite. Of five messages one asked for more than the customer had («وموعد وصوله»), and one was sharper than their words: «التعامل غير اللائق» for «حكى معي بطريقة مو منيحة». Rules against the first kind had gaps in three reviews, and nothing noticed the second. So the message is [now what the customer wrote](faults-and-limits.md#6-faults-that-a-review-of-the-code-found), and the model only names the topic.

For pictures, the words to be written were right letter by letter in all three questions that had some, and the model chose nothing that the customer had not named. With "a tray", the customer got three trays to choose from.

Five questions of a kind are very few. What they cannot show, and what has not been asked, is in [faults-and-limits.md](faults-and-limits.md#still-to-be-measured).
