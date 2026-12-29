# 0067. The assistant finds products with an agent of its own, and the code decides every fact

- **Status:** Accepted
- **Date:** 2026-12-28
- **Decided by:** the owner approved the small version of [#199](https://github.com/ASalloum1/Damascene-Art/issues/199), the look of the product rows, the order of the next agents (orders, then handing over to a person), the cases that a person takes at once, the look of the order rows, of the prepared message and of signing in from the chat, and what stands there after signing in. His drawings are kept outside this repository, which is public. How it is built was chosen while building it.
- **Amends:** [ADR 0025](0025-chatbot-failure-and-limit-contract.md): when only an agent that the question was handed over to fails, the answer is `200` with the way to the shop or to the customer's orders, and the service has one more error code, `tool_call_unusable` 502.

## Context

The assistant answered questions about the store from its knowledge base. It did not know the products: asked for a gift up to $120, it could only point to the shop page. A customer describes a wish in their own words («بدي هدية لأمي»), and most of those words are in no product's name.

A model that knows the products can also be wrong about them. A price that is one digit off reads as well as the right one, and a customer who was promised it has a point.

## Decision

**Model (2026-12-29).** The owner wanted better choices from the assistant and chose `gemini-helium` for all agents and plain answers at [USD 1.50 per million input tokens and USD 7.50 per million output tokens, including thinking](https://ai.google.dev/gemini-api/docs/pricing#gemini-helium).

**Two roles, and a hand-over for one answer.** Every message goes to the *conversation agent*, which has the store's texts as before. When the customer wants a product, it calls a tool that hands the question to the *product agent*. That one answers this message; the next message starts at the conversation agent again. A second question in the same message («وكيف برجّعها؟») is answered by the conversation agent and stands under the products.

**The product agent has two tools and nothing else.** `search_products` fills in a wish (use, categories, words, price bounds, order), at most twice. `show_products` ends its turn with one sentence, up to three product ids and a few words for each. It must call a tool, so it can never answer in loose words.

When the customer describes a use without naming a kind, the model states the use first and ranks the shop's categories by how well they serve it. Code keeps that order in the search and on the cards, so a colour or pattern can guide the choice within a category while the customer's price limits and explicit price order still hold.

**Laravel runs the loop; the Python service keeps nothing.** `POST /chat` returns an answer or a hand-over, and `POST /agents/products` returns the tool that the model chose. Laravel carries it out with the shop's own query (`CustomerPortalService::searchProducts`), so a hidden product stays hidden, and calls again. Nothing about products is copied into the service or its index.

**The model chooses, the code decides.** The browser gets ids, and names, prices and photos come from the database in the same request. Facts are worked out and said by code, in fixed sentences (`lang/*/assistant.php`):

- the cheapest and the dearest: sorted and picked by price, whatever the model picked;
- the budget: with fewer than three products inside it, at most two of the nearest above come along, up to a quarter above, each marked «أعلى من ميزانيتك»;
- nothing near the budget: the lowest price in the whole category (of two, when the word names two kinds) and the way to a custom order. The model is not asked again;
- a word that most products of a category carry means that kind: «طاولة» finds the tables, and not the keychain «طاولة زهر»;
- what the shop has is shown, also when the model picks nothing;
- «في أرخص؟» about a product that is gone: the cheapest there is;
- whether a price that the customer believes is right («سعره 40 دولار، مو؟»). The model copies their number and puts the product first in its picks. Code finds the number in their message and compares it with that product's price wherever its card stands. If its card is missing, there is no verdict. When the model leaves the number out and one product is shown, the sentence names its price without a yes or a no;
- the product whose page is open beside the conversation counts as shown: «في أرخص؟» there means cheaper than that one;
- size, branch, wood and other currencies, which the shop's data does not hold.

The model's sentence stays only over exactly the products that it picked.

**What a model writes is checked before a customer reads it** (`AnswerCheck`). An amount of money has to be a price of a product shown, also when it is spelled («خمسة وتسعون دولاراً»): a number that only the customer named is not one, or «نعم، سعره 40» would confirm it. When the customer names a price that the shop's data does not give, no sentence of a model may say yes at all, because the yes can be wrong while the figure is right. To a measure it may say neither yes nor no: a 40 in the text can be the height, when the customer asks about the width. Only a budget that every product shown keeps may be answered with yes, and it excuses nothing else in the same question. Any other number has to stand in the product's own text. The product agent may not speak of delivery, guarantees or returns, say what is cheap or how many are left, name a discount that the product has not, call the products within the budget when one is not, give an address, or quote a name that no search found. A name that the model makes up without quotation marks is not noticed; the rows show the true ones. Every guard logs its kind, never the text. One wrong sentence takes its whole text with it, and a fixed sentence stands over the rows. In the conversation agent's answers only the wrong sentence goes: an amount that is not in the store's texts, also without a currency («التوصيل بـ 40», or any bare number for somebody who asks what something costs), the price of a product given for the delivery, a link that leads elsewhere, or a phone number or email that the customer did not write. Neither agent knows a stock count or can promise a day of delivery. The checks look for quantities and commitments in context, including numbers in words. Six or more digits after a contact phrase count as a phone number, and only the customer's complete number may be repeated. For the shop's number the model writes `{phone}`, and the window puts the line of `src/lib/contact.ts` there.

**Facts of the owner stand above the store's texts** (2026-12-28). They are in the instructions (`app/agents/facts.py`), after what the knowledge base says. Three of them would mislead a customer when a model gets them wrong, so code holds these three as well (`OwnerFacts`). 81 of the 2046 entries of the knowledge base called the shell natural or said that it comes from the sea or a river; the texts were corrected on the same day, with the new customer site ([ADR 0066](0066-the-new-customer-site.md)). A short follow-up such as «طبيعي؟» can refer to the material in the last exchange. Asked about one of these facts, the customer reads the shop's own sentence, even beside a temporary failure of a product search. When the provider refuses and the assistant cannot answer, the customer immediately sees the service-unavailable notice alone. What a model says of it is then taken out, even when it is right, and so is its yes or no. When nobody asked, a sentence that says it as the owner settled it stays, and a wrong claim goes:

- **Shell:** some products have natural shell and some artificial, and no data says which. «طبيعي» is taken off the shell where the sentence can stand without it («الصدف الطبيعي لا يحب العطور» is good advice), and a sentence that says what the shell is goes whole.
- **Wood:** beech, rosewood, lemon, walnut and olive, and no other. A product's text can establish only one of those woods. If it names only oak, for instance, the shop gives its own sentence and the assistant cannot confirm oak.
- **Lettering.** A name, writing or a logo goes on wood, copper and brass. Painted tile cannot be engraved, so the picture agent offers no writing there. On copper and brass only the team says how the writing is done, even in a sentence that also names wood. A choice for a picture could otherwise sound like a promise about what the team will make. The product page, custom order and assistant all use `App\Support\Lettering` to identify these products.

What the customer asks and what a model claims is found with patterns over words, in two languages. They were made with the knowledge base beside them and do not know every way to say it ([what they take out](../docs/academic/assistant-agents/faults-and-limits.md#8-what-the-rules-for-shell-wood-and-tile-take-out)). The way out of the patterns is data: a field on the product for its shell and its wood.

**Text of a product or a customer is data.** It reaches the model as JSON on one line, apart from the instructions. If a description still talks the model into something, all it can do is pick from the shop's products and write a text that has to pass the check.

**What the model gets of a product:** id, names, category, price, the price before a discount, whether it is available, and 300 letters of the description without addresses. Never a quantity, a branch, sales or anything about a customer.

**Limits.** 10 seconds for the conversation agent, 8 for each step, no second try, 20 for the whole question (`CHATBOT_TIMEOUT`). When the product agent fails, the customer gets a sentence with the way to the shop; when the service is down, the notice of [ADR 0025](0025-chatbot-failure-and-limit-contract.md). The limit of messages per minute counts a customer's question once, however many calls it takes.

**The orders agent only chooses, and writes nothing.** A signed-in customer's question about an order of their own goes to it. It gets their five latest orders (number, day, stage, and the products with their counts; never an amount, an address, a phone or a note) and says which of them are meant, and which of six subjects: where it is, when it arrives, what is in it, whether it can still be returned, what it cost, or something else. Laravel writes the answer from the records (`OrdersAgent`, `lang/*/assistant.php`). A wrong choice therefore shows another order of the same customer, and never a wrong stage, day or right to return.

- Orders are read through the signed-in customer. An id that the browser names as shown before counts only when it is one of theirs. Order positions and product names follow the cards in each earlier answer, so “the second one” keeps its meaning.
- Once orders came up in a conversation, the product agent hears only of the answers that showed products or asked back, each with its question. The conversation agent can repeat what it read about an order, and nothing marks such an answer.
- The shop sets no day of arrival, so the answer says so. For an amount it links to the order's page.
- A guest is asked to sign in, and a customer without an order hears that there is none, both without a call to a model.
- When the model fails, the latest orders are shown: they answer most questions all the same.
- `POST /api/customers/chat` is the same endpoint for a signed-in customer. `POST /api/chat` stays without a session and knows nobody.
- SQLite only: the new address takes no write lock, because it writes nothing and can wait 20 seconds for the models ([ADR 0054](0054-store-emails-through-gmail.md)).

**A person takes over at once where the owner said so:** something broken, wrong or missing, a late or lost order, cancelling or changing an order, money back for a concrete case, a complaint, or the wish to speak to somebody. The assistant does not try to solve it first. It says one sentence of regret, unless nothing went wrong (a change, or the wish to talk), and prepares the customer's message to the team, which the customer reads, changes and sends in the form of the contact page. The assistant sends nothing, and never says when somebody answers. How returning or cancelling works in general stays with the conversation agent.

- The conversation agent names the topic. The sentence and the subject come from code.
- The message goes out in the customer's name, so it is what they wrote, word for word. The approved drawing showed a tidier one that the model writes. Three rules that were to stop it from asking for more than the customer did all had gaps, and one strict enough to have none kept none of the five messages of the last run ([the reviews](../docs/academic/assistant-agents/faults-and-limits.md#6-faults-that-a-review-of-the-code-found)). The handover tool now asks only for the topic. The service discards any draft the model volunteers.
- **The customer chooses between purchases** (the owner, 2026-12-29). A customer said that a box came broken. Three boxes had come, and the model picked the latest without a word that told it which one. For something broken, wrong or missing, show the products of the latest received orders, newest delivery first, leaving out fully returned lines. A box bought twice stands twice, each with its day. The orders agent may suggest the kind named. Code checks the customer's words and the previous answer. Only a single possibility goes straight to the message. Its order is linked and its name goes in the subject.
- For a late order, cancellation or change, the rows are orders still on the way. For money back they are the latest orders at any stage. Show up to five rows and offer the phone and WhatsApp at once. A press prepares the message locally, and “None of these” leaves it unlinked. A typed choice is checked against the customer's own purchases and keeps the original complaint.
- With a message outside orders goes the product whose page is open, or, when no product page is open, the single one shown or chosen in the conversation. None goes when the last answer showed other products than the page. The contact form offers its photo when available, and the customer can remove the photo before sending. Between several products none is attached.
- Code offers a person too when the customer asks for one in plain words and the model missed it, and after two answers in a row that did not help.
- A guest keeps the message and the links to the store's phone and WhatsApp. The message offers sign-in unless a picture card in the same answer already does.

**A picture of a product as the customer wishes it is offered, never made** (the owner, 2026-12-28): with a name on it, changed, or in their own room. The conversation agent says which product, what kind of picture, and what the customer has told already. Everything else is code (`PictureAgent`), and the answer is one card with the questions as fields: no chain of questions, because each answer takes seconds. Only a press of the customer makes a picture.

- The words on the product stand letter for letter as the customer wrote them, or the field stays empty. The latest message takes precedence, with an exact spelling preferred within each message. Only the occurrence chosen for the inscription is removed from the wish, so a rose pattern can accompany the name Rose.
- The letters (Naskh, Ruqaa, Kufic) and, on wood, the method (shell, laser) count only when the customer names them. Each new wish is checked against the current message. If the model adds words, the current message takes its place. Wishes saved on the same card carry over separately.
- Code never picks one of several products for the customer. The one they named, chose or have open is taken, or the only one that fits. Between several they choose in the rows, where the ones just shown come first.
- «في أرخص؟» after a choice in the rows means cheaper than the product that was chosen.
- A change («خلي الاسم أكبر») keeps what was chosen, and all wishes so far go along: every new picture starts from the product's own photo, because "bigger" was ignored when the last picture was the source.
- What the picture will show is said by code, with the customer's words in quotation marks. A sentence of the model could promise something else than what is sent to the picture.
- The card is a part of the site (`src/picture/`), and the conversation keeps what stands on it, the finished picture too. The next question tells the assistant what was chosen, and never that or where a picture is.

**Each agent can be turned off** (`CHATBOT_AGENTS`), so one that goes wrong in front of customers is gone without a new version.

**The browser keeps ids, never prices.** The conversation stays in the browser for seven days. Each row reads its product from the shop again, so an old conversation shows today's price, or that the product is gone. The row of an order takes its product, its photo and its stage from the customer's own list of orders in the same way. Everything that was said while somebody was signed in, question and answer, is kept with whose it is, and so is what followed after their session ended. When somebody else signs in, or the customer signs out, in any tab, all of it is gone: the conversation, what was typed and not sent, and a question on its way. What a guest said before anybody signed in goes on with whoever signs in.

**After signing in from the chat, one press brings the answer** (the owner, 2026-12-28). The customer comes back to the page they were on, with the window open: the way back (`src/lib/places.ts`) carries that they came from the assistant, through a password, Google and an emailed link alike. Where «سجّل الدخول» stood there is «أجب عن سؤالي الآن». The new answer takes the place of the one before, so the question does not stand there twice. Nothing is asked without a press, because every question costs money and a reload or a second tab would ask again. The button belongs to the last answer only.

## How an agent is added

One file in `ai-services/damascene-chatbot/app/agents/` with a line in its `__init__.py`: its instructions, its tools, and when the conversation agent hands over to it (`hand_over_when` and `hand_over_rule`). One class in `backend/app/Services/assistant/` with a line in `Assistant::AGENTS`: what it may read, and what is checked, with its sentence in `failed` of `lang/*/assistant.php`. The hand-over tool, the route and the limits follow by themselves.

## Alternatives

- **The whole catalogue in the prompt, and one call.** Tried on 2026-12-28 with five questions each on the demo shop of 67 products. It took 4.7 s (median) and up to $0.087 for the five, and it left out the third-cheapest box when asked for the cheapest. Searching first took 3.9 s and up to $0.055, all right. The catalogue also grows with the shop. It has one advantage: it can find a word that stands only in descriptions, such as a colour, which the search does not look at.
- **One agent with all the tools.** One call less for a product question. But it could answer about products in loose words, every question about returns would carry the products too, and the store's rule «never name a price» would stand beside a tool that is all about prices. In the last run none of 26 questions reached the wrong agent ([the trials](../docs/academic/assistant-agents/trials.md#6-the-last-run)). If that turns out to happen often, this is the way back: the product agent's file becomes a part of the conversation agent's.
- **An agent framework** (Google ADK, OpenAI Agents SDK). Both let several agents work together, and [a handoff in OpenAI's SDK](https://openai.github.io/openai-agents-python/handoffs/) is a tool call too, the same mechanism as here. They run the loop and the tools in the Python process, while the shop's rules, its data and the checks are in Laravel. For two roles the loop is a few lines, and the present client already speaks to Gemini.
- **Claude Agent SDK.** It [runs the Claude Code program](https://code.claude.com/docs/en/agent-sdk/overview) with tools for files and commands. A shop's assistant needs neither, and it would be a second provider.
- **A sentence about an order in the model's own words.** The plan had one or two sentences, checked like those about products. The check would have to know every way to say a stage, a day or a right to return in two languages, while the subjects are few and the shop's data answers each of them. It would sound less stiff; if customers miss that, the tool gets a `reply` and the check a rule for days.
- **Buying in the chat.** One press on a row opens the product's page, which has the photos, the details and the button that customers know.

## Consequences

- A question about a product takes two model calls more than before, 3 to 11 seconds in all in the last run with a median of 6.4, and costs up to $0.025 at the model's list price of December 2026. With `gemini-helium` the median is 7.3 seconds, the slowest took 11.2, and the dearest cost $0.026 ([the run](../docs/academic/assistant-agents/trials.md#9-the-new-model-and-the-new-instructions-once)). A question about the store costs what it did.
- The checks prefer to remove a true sentence rather than let a wrong one stand. A fixed sentence then replaces it, and the log says that this happened, never the text.
- The tests play a model that invents a price, an id, a product, a promise and an address (`tests/Feature/Assistant`, `tests/Unit/AssistantAnswerCheckTest.php`). `php artisan assistant:questions` asks the real models and costs money: run it after a change to a prompt, a tool or the model.
- A chat request holds a PHP worker for as long as the models take. The local server has four ([ADR 0029](0029-one-command-dev-launcher.md)); a production server needs enough for the questions that are answered at the same time.
