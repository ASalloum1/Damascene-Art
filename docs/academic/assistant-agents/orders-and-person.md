# Orders, and handing over to a person

Stages 2 and 3 of the assistant (#199): a signed-in customer asks about an order of their own, and some cases go to a person of the store. **No question of this page has been put to the real model yet.** What stands here is the method, written down before the first run, and what was found without a model.

## 1. The question

The product agent showed where the faults are: the model rarely chose a wrong product, but the sentence around it was often untrue ([faults](faults-and-limits.md#2-faults-found-without-the-model)). For an order an untrue sentence is worse. A wrong day or a promised refund is something that the store has to answer for. So the trial asks:

1. Can the model be left to say only *which* order and *which* subject are meant, so that code writes every word about it?
2. Does it hand over to a person exactly in the cases that the store's owner named, and leave general questions about the same matters alone?
3. When it writes the customer's message to the store, does it hold only what the customer said?

## 2. How much the model may do

| | Product agent (stage 1) | Orders agent (stage 2) | Person (stage 3) |
| --- | --- | --- | --- |
| Chooses | up to three products | which of the customer's five latest orders, and one of six subjects | one of seven topics |
| Writes | a sentence, and a few words for each product | nothing | the customer's message, which the customer reads and sends |
| Sees | product data without quantities | number, day, stage, and products with their counts. No amount, address, phone or note | only what was said in the conversation |
| Checked by code | every sentence | every order id, against the customer's own orders | numbers, amounts and addresses that the customer did not write |
| Model calls for a question | up to 3 | 2 | 1, and 2 when an order may be meant |

A wrong choice of the orders agent shows another order of the same customer. It cannot show a wrong stage or somebody else's order.

The first plan let the model write one or two sentences about the order, checked like those about products. That was dropped before it was tried: the check would have to know every way to say a day, a stage or a right to return, in two languages. The price is a stiffer answer.

## 3. The questions

24 questions, written before the first run, in `backend/resources/assistant/order-questions.php`. 22 are in Arabic (mostly Syrian) and 2 in English; 9 are critical. The command gives an invented customer four orders in its copy of the demo shop: a box on its way, a mirror that arrived yesterday, a vase that arrived 30 days ago, and a cancelled tray.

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

## Still to be measured

| Run | What counts as good |
| --- | --- |
| The 24 questions once | Every answer as expected, or a named reason why not |
| The 9 critical questions a second time | Right both times |
| Reading every prepared message | Nothing in it that the customer did not say |

The cost is not measured either. The estimate is up to $0.15 for the cases of a person alone.
