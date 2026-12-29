# Faults, checks and limits

The trials are in [trials.md](trials.md), the way of judging in [questions-and-method.md](questions-and-method.md).

## 1. Faults of the first run

Found by the command (1 and 2) or by reading answers that the command had passed (3 to 6). The right column is what was built after it. [The last run](trials.md#6-the-last-run) held similar questions about 1 and 3, and none about 2.

| | What the assistant did | What changed |
| --- | --- | --- |
| 1 | «كيف برجّع منتج ما عجبني؟» was handed to the product agent and also answered by the conversation agent, so the customer would have read two answers | The hand-over tool names what it is *not* for (returns, delivery, payment, repairs, care), also when a product is mentioned |
| 2 | «عندكم سجاد عجمي؟»: a right "we have none", over three unrelated products | With nothing of that kind, the agent is told to choose none. The question of the second set accepts products only if the answer says that there are no carpets |
| 3 | «بدي طاولة خشب بـ 100 دولار»: tables of $360 to $390 called "a little above" the budget | The code decides what is near: at most two products, at most a quarter above, each marked «أعلى من ميزانيتك». Beyond that no product is shown, but the lowest price of the category and the way to a custom order. The model is not asked again, which also saves the third step |
| 4 | The field for the second half of a message held filler («فسأتحقق لكم الآن من الخيارات المتوفرة») | The field is only for a second, different question, and the command fails an answer that fills it without one |
| 5 | Most reasons beside a product repeated its name | A reason names a colour, a wood, a pattern or a use, in at most six words |
| 6 | Products were called «قطعة», which the store's texts do not do | Written into the instructions |

**A finding that was withdrawn.** The first report also counted an invented discount: the answer to the false price spoke of the product's «تخفيضه الحالي». The shop does have that product at $215 instead of $240. The model was right, and the reading was wrong. It was noticed while this page was written.

## 2. Faults found without the model

These came from the code review, from an outside reading of the plan, and from running the searches of the first run again without a model. Each has an automatic test that was seen to fail before the change.

| What could happen | What changed |
| --- | --- |
| A customer who names a wrong price could be told «نعم، هو بـ40 دولاراً» above a row of $95, because numbers of the customer were allowed | Only the price of a product shown may stand as money |
| "The lowest price in this category" was the lowest among the *matching* products | It is read from the whole category |
| «شو أرخص طاولة؟» would have shown a $16 keychain named «بورتيكليه طاولة زهر» | A word that most products of a category carry means that kind of product |
| The model could choose nothing and say that the shop has no boxes, while the search had found them | What was found is shown, under a sentence of the store |
| «في أرخص؟» about a product that has been sold out since showed dearer ones | It shows the cheapest there is now |
| The model could call something the cheapest, within the budget, delivered, or "only 3 left" | These statements belong to the code; in the model's words they are refused |
| A phone number or address that the model made up could reach the customer | Both are taken out. The model writes a mark, and the window puts the store's own line there |

The pattern is the same in most of them. The model was not wrong about the products; the sentence around them was. So the final version lets the model choose products and describe them, and leaves price, order, budget, stock and every number to code.

## 3. What the checks cost

The checks refuse a sentence rather than let a wrong one through, so some true sentences go. To see how many, the real answers of the first run and of one film question were put through the final checks again, without a model:

| | Answers of the product agent | Reasons beside products |
| --- | --- | --- |
| Checked | 20 | 49 |
| Refused | 5 | 6 |

Of the five sentences, two should not have reached a customer (faults 1 and 3). Three were true, but spoke of a price, the cheapest or the delivery in the model's own words. In their place stands a fixed sentence of the store, and the products stay. All of these answers were written under the first instructions. The final ones tell the model not to write such things, so the share should fall; how far is not measured.

## 4. Limits

- **Few questions, few runs.** 24 questions were asked once in the first run and 23 once in the last. A language model answers differently each time, so 22 of 24 and 26 of 26 describe those runs and are no success rates. With 23 questions asked once, "all right" still allows a real error rate of about one in eight: at that rate, 23 right answers in a row happen in 1 of 20 runs. Five questions of a kind say even less about that kind. The last run could show that something does not work; it cannot show how often it works.
- **The two runs do not compare.** They had different questions, instructions and checks, and ran six and two questions at once. That the median of the product agent fell from 7.9 to 6.4 s has no single cause.
- **No independent judge.** The AI coding agent that built the assistant also wrote most of the questions and read the answers, and it misread one (section 1). It also wrote the checks that the last run passed. Real customers will ask in ways that nobody here thought of.
- **One model.** Everything was measured with `gemini-3.5-flash`. The provider says that a successor serves requests for it, so the same name may not mean the same model later.
- **One small shop.** 67 products. The result for the whole catalogue in one call would only get worse with more, but the search has not been tried on a large shop either.
- **Times include the network** between a laptop and the provider, on one day. In the first full run six questions ran at once, which no single customer does. Four more questions were timed in the browser with two windows sharing a server that answers one request at a time. Those times (7.4 to 12.9 s) are left out of the results for that reason.
- **Costs are upper bounds** at list prices of December 2026, not a bill.
- **A name that the model makes up without quotation marks is not noticed** by the checks. The rows show the true names, photos and prices.
- **The search does not read descriptions,** so a wish such as "something green" finds what the first rows happen to hold.

## 5. Faults of the last run

All 26 answers had passed the command. These were found by reading them.

| | What the assistant did | What changed | Tried again |
| --- | --- | --- | --- |
| 1 | A price of $40 for a box of $95 got no plain "no", and a word of the wrong gender («الصندوق المطلوبة») | Code compares the two prices and says yes or no with the shop's figure | With the real model, [3 of 3](trials.md#7-a-price-that-is-not-true-asked-again) |
| 2 | «بالصالون» came back as «في الصالون». Code took that for a word that the customer had not said, and kept the whole question as their wish | «في» may stand for their «بـ» | Without the model |
| 3 | The message about a late order asked for the day of arrival, too. The customer had only asked where it is | The message is now what the customer wrote, whatever the model writes. Rules that were to keep its message had gaps ([section 6](#6-faults-that-a-review-of-the-code-found)) | Without the model |
| 4 | The vases were called «المبتكرة», which no product data says | One line in the instructions. Code does not check praise | No |
| 5 | Two answers from the store's texts were long and called a product «القطعة» | Nothing yet: these texts are not a part of this work | No |

The first two have the pattern of [section 2](#2-faults-found-without-the-model): the choice was right, and the words around it were not. The third is a new kind, because this text goes out in the customer's name. It is also the reason why the customer always reads the message and sends it.

## 6. Faults that a review of the code found

After the last run AI agents reviewed the code three times, with the plan beside it, and a last check looked only at the repairs of the third review. They found what no question had shown. Each fault has a test that failed before the repair and passes after it. None of the repairs was tried with the real model.

The first review:

| | What could happen | What changed |
| --- | --- | --- |
| 1 | The model leaves out the number that the customer believes, and its own sentence says yes to a wrong price | No sentence of a model may say yes when the customer named a price. Code names the shop's price without a yes or a no |
| 2 | «في أرخص؟» on the page of a product: the product agent did not know which page was open | It is told, and "cheaper" is measured against that product |
| 3 | Something missing from an order, and a wish to change one, had no topic of their own. A customer who only wanted a change heard a sentence of regret | Two topics more, nine in all, and no regret where nothing went wrong |
| 4 | The list of wishes had four entries. A message could still ask for a repair, a discount or a call that the customer never wanted | Eight entries, matched as whole words (the second review found that this was not enough) |
| 5 | After a part of an order was returned, the answer spoke as if all of it could still go back | It speaks of the rest |
| 6 | An agent that is turned off could still be used by another one | It is asked by nobody |
| 7 | Only answers about orders were kept with whose they are. The customer's question before, and what was said after their session had ended, were shown to the next person who signed in | All of it is kept with whose it is |

The first three show the same limit as before: 26 questions that come out right say little about the cases that nobody thought of asking.

The second review was done by a model of another provider, so that it would not share the blind spots of the first. It read the repaired code and named 17 faults, four of them serious. These changed how the assistant works:

| | What could happen | What changed |
| --- | --- | --- |
| 1 | A yes that does not stand at the beginning of a sentence, or a yes to a wrong length, still passed | A yes anywhere in a sentence counts, and measures count like prices |
| 2 | A list of wishes only refuses the words that somebody thought of. After «وصلت العلبة مكسورة» the message could still say «وأرجو رد المبلغ», and after «ما بدي استبدله» a wish that the customer had just refused counted as theirs | The rule was turned round. After a word that asks, every word has to be the customer's own or one that any message has. What is not known counts as not asked for (the third review found gaps in this one too) |
| 3 | When somebody else signed in, the conversation was hidden, but what had been typed and not sent stayed, and a question on its way still arrived | All of it is gone, in every tab |
| 4 | A name on tile was refused by the picture agent only. The conversation agent could still offer one, or call the shell natural | [Code says these things itself](#7-when-the-knowledge-base-itself-is-wrong), whichever agent answers |
| 5 | What a customer had asked about an order earlier went along to the agent that reads the texts of products | It is left out |
| 6 | "Cheaper" was measured against what was shown last, also after the customer had gone on to the page of another product | The page counts when it was opened later |

The third review, again by a model of the other provider and with a fresh start, looked at the repairs of the second. It named 13 points, seven of them serious:

| | What could happen | What changed |
| --- | --- | --- |
| 1 | The message to the team could still ask for more than the customer did: without a word that asks («أرسلوا لي علبة أخرى»), with one that stood in another of their sentences, or for something that they had taken back since | The message is what the customer wrote. The model only names the topic |
| 2 | A yes to a wrong size in an answer about the store, or beside a budget that was right («عرضه 40 سم وميزانيتي 120 دولار؟») | A size counts in every answer, and a budget excuses only the part of the question that names it |
| 3 | A price without a currency: «التوصيل بـ 40 فقط» | A number after «بـ» is money, and so is a bare one for somebody who asks what something costs |
| 4 | "Is it oak?" about a box whose text says walnut could be answered with yes | A yes stays only for a wood that the text names |
| 5 | «هل يمكن حفر القيشاني؟», «شو نوع الصدف؟» and "Do you use artificial shell?" were not recognised as questions on the owner's facts, and "No, we use only shell" stayed | The patterns know these forms, and a no counts like a yes |
| 6 | What was half typed stayed when the customer signed out in another tab | It is gone, and so is a question on its way |
| 7 | A question about an order that brought no order («وين طلبي رقم 31؟» of a guest) went along to the agent that reads the texts of products | The answer says that it was about orders, and both are left out |
| 8 | "Cheaper" after choosing one of three products for a picture was measured against all three | Against the chosen one |
| 9 | «في موظف؟» and "Can I speak to your team?" were not recognised when the model missed them | They are |
| 10 | A guest offered both a picture and a message to the team saw two buttons leading to the same sign-in page | The answer now shows one sign-in link. It stays with the message until the picture card offers its own |

The last check found eight of these repairs complete and four with a gap, which were then closed. A later review is described below.

| | What was still possible | What changed |
| --- | --- | --- |
| 2 | A yes to "Is the box 40 cm wide?" when the 40 in its text is the height, and a bare no to a size | A model says neither yes nor no to a size. The size itself may stand |
| 3 | «التوصيل بـ 40 فقط» after a product of $40 was shown | Beside the delivery only the amounts in the store's texts count |
| 6 | The typed words stayed while the other tab could not reach the server | They go as soon as the first tab signs out, without asking the server |
| 7 | The conversation agent repeats what it read («نعم، طلبك في الطريق»), and that answer is not marked | Once orders came up, the agent that reads the texts of products hears only of the answers that showed products or asked back |

These four rules also take out what is right. The customer then reads less, and nothing false. Each case was tried on the code, and how often it happens with a real model is not measured:

- «قديش سعره وكم الشحن؟» answered with «سعره $40.» loses the true price, because the question names the delivery.
- «لا، ما عنا بهذا القياس» to a wish for a size goes, and so does a yes to a size that the text gives. In an answer about products the whole text goes, and a fixed sentence stands over the rows. «لا توجد صوانٍ كبيرة الآن.» and «طوله 40 سم.» stay.
- After a question about an order, or a case for the team, the agent that reads the texts of products no longer hears of an answer that found nothing, or of what the customer said to another agent in between.

One gap is left on purpose: a question with two parts gets one answer from two agents, and the browser keeps both as one text. When the second part repeats something about an order, the agent that finds products hears it. It can do nothing with it but choose products.

**The first row of the third review is the clearest lesson of this work.** Three rules were written to keep a model from putting words into a customer's mouth: a list of four wishes, a list of eight, and a list of what is allowed. Each had gaps, and each time a reader found them and no test. A rule strict enough to have none was then tried on the five real messages of the last run, without a new call: it kept none of them. So the message is no longer written by a model. The customer loses a tidier text and reads their own.

The other patterns of this section are of the same kind. Each review, and the last check too, found forms of a question or of a claim that they did not know, and another would find more. They lower the number of wrong sentences; they do not bring it to zero.

## 7. When the knowledge base itself is wrong

After the first review the store's owner named facts that the assistant must not contradict: some products have natural shell and some artificial, and painted tile cannot be engraved. A search over the 2046 entries of the knowledge base with patterns found at least 42 that call the shell natural (one says "we exclusively use natural river and sea shells") and 11 that name a wood which the store does not use. Reading every candidate by hand found more: 53 entries claim something of the store's shell that is not true of all products, 28 call shell natural in passing, and 17 name such a wood. No recorded answer repeated them, but no question had asked about it either. An answer can agree with its source and still be untrue, and a check against the source does not notice.

The facts stand after the store's texts in the instructions. Code checks claims about shell, wood and names on tile. When a customer asks, the shop supplies its own sentence and removes the model's claim. If a provider refusal prevents an answer, the customer sees only the notice that the service is unavailable. When nobody asked, only a wrong claim goes. All of this is tested without the model.

The entries were corrected on the same day, in the work on the customer site: 915 of the 2046 changed, for these facts and for others. The rules then turned out to be made for the wrong texts. A sentence that was right now, «في منتجاتنا صدف طبيعي وآخر صناعي», lost its «طبيعي» and read as if the shop had shell and an artificial one, and «لا يمكن نقش القيشاني» was taken for an offer to write on tile. **A check that is fitted to the faults of a source has to be measured again when the source changes.** What says a fact as the owner settled it now stays, unless the customer asked about it. The first version of that repair excused the whole sentence, and ten wrong claims beside a right half passed («لا يمكن حفر القيشاني، ونكتب الاسم عليه بالريشة»). A second reader asked for such sentences, and no test had them. Now only the right part is set aside, and the rest is judged as before.

## 8. What the rules for shell, wood and tile take out

Every answer of the knowledge base, in both languages, was put through the check as if the model had given it to the entry's own question. This costs nothing and shows what is lost when the model repeats its source word for word. Both columns record the same check at the time of the study, once with the old entries and once with the corrected entries.

| Of 4092 answers | Old entries | Corrected entries |
| --- | --- | --- |
| «طبيعي» or "natural" taken off the shell, the rest of the answer kept | 94 | 9 |
| Sentences taken out for saying what the shell is | 40 | 22 |
| Sentences taken out for naming a wood that the store does not use, or any wood when the question is about it | 39 | 15 |
| Sentences taken out for a yes to a number, or beside a question on shell, wood or tile | 3 | 1 |
| Sentences taken out for a no beside a question on shell, wood or tile | 1 | 5 |
| Sentences taken out for a number that looks like a price and is none | 0 | 0 |
| Questions that the shop's own sentence answers | 34 (21 on shell, 13 on wood) | 34 (the same) |
| Answers that change at all, though nobody asked about the three | 128 | 5 |

Before the rules let a right sentence stand, the last figure was 62 with the corrected entries. The change leaves all 157 answers that the check altered in the old entries exactly as they were, so no wrong claim of theirs passes that was caught before.

The first version of these rules looked for the words alone and took out 222 sentences on shell and 75 on wood, most of them good advice on cleaning. The first version of the rule for prices without a currency took out 31 good sentences, most of them for «طريقة شحن واحدة» or "one shipping option". Both were narrowed with these texts beside them, so the figures say how the rules do on texts that they were made with. **How they do on a real customer's words and a real model's sentences is not measured.** Two errors are left, and reading a part of what is taken out showed the first:

- *Too much.* «الصدف يكون بارداً عند اللمس، بينما البدائل الصناعية تكون دافئة» tells how to know shell from plastic, and a sentence on cypress in the lining of a box can be right. Both go.
- *Too little.* "Our shell is natural rather than synthetic" once passed, and taking «الطبيعي» out of «نستخدم الصدف الطبيعي بدلاً من الصناعي» still left a claim. The check now removes both claims in full. Other ways of saying the same thing can still pass.

The later repairs also leave the method of writing on copper and brass to the team. A choice of laser made before the customer picked copper used to appear in the caption. The card now leaves out the method, and a recognised question about it gets the shop's own answer. The texts about custom lettering and cigar storage were revised. For a cigar box the customer can send a custom request and the team checks whether it can be made.

When a message to the team concerns one product, the contact form can show its photo. The customer can remove it and send the same words alone. The browser checks used stand-ins. **None of these repairs was tried with the real model.** Repeating the check on the current knowledge base before and after the repairs found no change in which answers it shortened or what it removed.

A pattern over words is a stopgap for a missing field. If the shop stored which shell and which wood a product has, the assistant could answer for that product instead of sending the customer to the team.

## 9. A broken product and three boxes

On 2026-12-29 the owner reported that a box bought some time ago had arrived broken. The assistant prepared a message about the most recent of three boxes. All three orders belonged to the customer, yet nothing in the complaint identified one of them. The orders model had applied its usual preference for a recent order, and the code had accepted a single answer as evidence of a single possibility. The assistant now shows the matching products with their delivery days and asks the customer to choose. The same rule applies to competing orders. The phone and WhatsApp remain available before the choice. Tests with stand-ins cover this case. How often a real model identifies the right kind of product remains unmeasured.

## 10. A gift to go with a dress

On 2026-12-29 the owner asked for a birthday gift to go with a green dress. The assistant suggested painted cups because their leaves were green. The owner expected a bag, something the recipient could carry with the dress.

The question named no kind of product. With no categories chosen, the search offered a mix from across the shop. The model could then favour a colour in a description over what the gift was for. Even when it chose categories, the search lost their order.

The model now states the use before choosing categories. Code keeps their order in the search and on the cards, and the model can use colour to choose within a category. The check for this question requires a bag first and allows a hand or pocket mirror after it. Stand-ins verified the ordering and the check. Whether the real model chooses the right categories or describes the colours accurately remains unmeasured.

## 11. What the customer meant

A later review found that the assistant could deny a correct price of $95 by quoting a different box at $60. Sorting by price had put the cheaper box first. Code now follows the model's first pick through sorting and gives no verdict if that product loses its place among the cards. Tests with stand-ins reproduced both cases before the repair.

The same review found that “the second one” could mean a different order or product. The assistant had followed the order of the records or of a later answer. It now reads each answer's cards in their original order, keeping only the orders of this customer and the products still visible to them.

A customer who had just asked about shell could follow up with “Is it genuine?” and get an unsupported yes. The check now considers the last exchange for short questions. It also checks a claim about lettering on brass or copper even when the sentence mentions wood. The knowledge base helped distinguish a method offered for wood alone from one promised for both.

A product description that named oak once counted as proof for an answer and the words under a card. Now a wood must occur both in the product text and in the owner's list of five. When the description names only oak, the shop gives its own answer about wood.

The conversation agent could promise delivery tomorrow or give a made-up local phone number. Both agents could disclose an invented stock count in words. The checks now recognise these forms in both languages. The first broader count check also removed the shop's advice about combining products in one cart within available stock. Tests against the knowledge base caught this in both languages, and the check was narrowed. A price, a dimension or the number of cups in a set can still stand beside availability. Different wording can still fool these patterns.

In “Lina is my daughter. Write LINA.” the picture card used to keep the first spelling even when the model picked the second. It now prefers the exact match within the latest message that contains the name. Removing the inscription from a wish leaves a second occurrence alone. A new wish must come from this message, though the card can keep earlier choices. The tests in this section used stand-ins and made no pictures.

## Still to be measured

- **What was repaired after [the run of 2026-12-29](trials.md#9-the-new-model-and-the-new-instructions-once)** with the real model: the masculine form of address. That run asked again about most of the repairs of sections 5 to 11, once each.
- **How often the assistant is wrong.** That needs many questions from people who did not build it, each asked several times. Nobody has done that.
- **How much its answers vary.** Only the film question and the false price were asked three times each.
- **The rest of the two sets of questions:** 14 about products and 13 about orders are written and were not asked in that run.
- **The effort of the writing step,** `low` or `minimal`, with the same questions for both.
- **The line against praise.**
- **A picture asked for in the conversation, from the question to the picture, with the real models.** The five questions tried the choice of the agent on the server. The card is in the window and was tried with stand-ins only. What the picture model makes of such wishes is measured in [its own study](../product-wish/README.md).
