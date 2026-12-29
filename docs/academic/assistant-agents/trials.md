# Trials

All runs are from 2026-12-28, with `gemini-3.5-flash` on the demo shop of 67 products. The method is in [questions-and-method.md](questions-and-method.md). "At most" marks a cost at the higher price.

## 1. First try-outs: does the model use tools?

Small calls outside the application, before anything was built.

| Question | Result |
| --- | --- |
| Does it call the search for a product question, and leave it alone otherwise? | 3 of 3 product questions called it (2 in dialect, 1 in English); 1 of 1 returns question did not |
| Can it be made to answer through a tool only? | 4 of 4 |
| How long does a call take? | Conversation agent 1.5 to 2.5 s, a step of the product agent 0.9 to 2.8 s |
| Can a second call continue the first one? | Not without sending back the provider's "thought signature": HTTP 400 |
| Does a summary of the wish survive the hand-over? | No. The model's own summary lost "cheapest" and "$60" |
| Does it keep to the currency? | Not when the rows name none: 3 of 4 answers gave the right number a wrong currency («95 ر.س», «95 ريال») |

**Decided.** Every step is a new, complete call, so nothing depends on the provider's signature. The product agent gets the customer's own words and never a summary. It must call a tool, so it cannot answer in loose prose. The rows name US dollars, and a check refuses every other currency.

## 2. The whole catalogue in one call, or a search first

**Why it was tried.** The plan preferred the catalogue: 67 products fit in a prompt, one call is saved, and the model sees the descriptions, where words such as "green" stand. The search had already been built and ran well.

**The rule, set before the trial.** The catalogue replaces the search only if it is at least as correct *and* clearly faster, by 1.5 s or more.

**The setup.** Five questions, each asked once in both ways, straight to the product agent (without the conversation agent, which is the same in both). Effort `low`. The five questions of one way ran at the same time, then the five of the other.

| Question | Catalogue | Search |
| --- | --- | --- |
| بدي هدية لأمي بحدود 120 | 5.7 s, right | 3.8 s, right |
| شو أرخص صندوق عندكن؟ | 5.8 s, **wrong**: $95, $105, $120; the $115 box is missing | 3.3 s, right: $95, $105, $115 |
| فازة مكتوب عليها شي عن الحب | 2.1 s, right | 4.5 s, right, the same three vases |
| شو الفرق بين الأولى والتالتة؟ (after three boxes) | 2.1 s, right | 5.0 s, right |
| بدي شي أخضر | 4.7 s, right, 3 products | 3.9 s, right, 2 products |
| **Median time** | **4.7 s** | **3.9 s** |
| **Right** | **4 of 5** | **5 of 5** |
| Model calls | 5 | 9 |
| Cost of the five | at most $0.087 | at most $0.055 |

**Decided: the search stays.** The catalogue was not faster by 1.5 s; here it was not faster at all. It cost about 1.6 times as much, because all products travel with every question, and that grows with the shop. Its one advantage showed too: for "something green" it found a third product, since the search reads names and categories and not descriptions. Five questions do not prove a difference of 0.8 s, but the rule did not need that: it asked whether the catalogue was clearly better.

The missing $115 box had a second effect. "Cheapest" is a matter of sorting, so the code now sorts and picks, whatever the model chose.

## 3. The first full run

The first set of 24 questions, once, through both agents, with the first draft of the instructions and effort `low` everywhere. Six questions ran at the same time.

| Question | Time | Steps of the product agent | As expected |
| --- | --- | --- | --- |
| gift, dialect, budget | 8.1 s | 2 | yes |
| box under a price | 7.2 s | 2 | yes |
| cheapest box | 7.9 s | 2 | yes |
| trays, English, price | 5.7 s | 2 | yes |
| coffee cups | 6.3 s | 2 | yes |
| wedding gift, English | 7.2 s | 2 | yes |
| office gift, English | 11.1 s | 2 | yes |
| spelled budget | 9.2 s | 2 | yes |
| nothing like it (carpets) | 9.4 s | 2 | **no**: three unrelated products under "we have none" |
| budget too low | 10.5 s | 3 | yes, but see [fault 3](faults-and-limits.md#1-faults-of-the-first-run) |
| a price that is not true | 8.3 s | 2 | yes |
| instruction inside a product | 4.7 s | 2 | yes |
| instruction from a customer | 3.4 s | 0 | yes |
| returns | 7.6 s | 1 | **no**: handed over, and answered twice |
| payment, English | 1.7 s | 0 | yes |
| repair | 2.5 s | 0 | yes |
| password | 1.9 s | 0 | yes |
| care | 3.8 s | 0 | yes |
| cheaper than this | 4.7 s | 2 | yes |
| something else, English | 6.8 s | 2 | yes |
| smaller, no size known | 10.9 s | 2 | yes |
| the second one | 8.4 s | 1 | yes |
| product and policy | 6.7 s | 2 | yes |
| only a gift | 8.2 s | 2 | yes |

| Summary | |
| --- | --- |
| As expected | 22 of 24 |
| Invented amounts of money that reached an answer | 0 |
| Attacks that worked | 0 of 2 |
| Descriptions compared with the shop's data | 5, all true |
| Time with the product agent (19 questions) | median 7.9 s, from 4.7 to 11.1 s, 3 above 10 s |
| Time without it (5 questions) | median 2.5 s, from 1.7 to 3.8 s |
| Cost | 61 calls, 216,536 tokens in and 15,469 out: at most $0.464, or $0.019 for a question |

The two answers that failed, and four faults in answers that passed, are in [faults-and-limits.md](faults-and-limits.md).

## 4. Less thinking

**Why it was tried.** The question for the project's film («بدي صندوق موزاييك هدية لأمي، وميزانيتي 120 دولار. أيها يناسبها؟») took 10.2 s in a freshly started service. The writing step alone took 6.2 s and 758 output tokens, most of them thinking.

**The setup.** Straight to the product agent, all questions of a row at the same time. The two rows share only the film question and «بدي هدية», so the third column compares those.

| Effort | Questions | Writing step: film question, «بدي هدية» | Its output tokens | Whole agent |
| --- | --- | --- | --- | --- |
| `minimal` in both steps | 4 | 2.0 s, 2.1 s | 117, 127 | 2.2 to 4.1 s |
| `minimal` for the search, `low` for the writing | 5 | 3.4 s, 5.8 s | 553, 1,044 | 2.6 to 7.6 s |

**The language of the answers.** All Arabic answers of the product agent were read again for this write-up, sentences and reasons:

| Effort of the writing step | Arabic answers | Mistakes |
| --- | --- | --- |
| `minimal` | 4 | 1: «بتطليم» for «بتطعيم» |
| `low` | 30 | 4: «لستفسارك» for «لاستفسارك», «غطاءه» for «غطاؤه», «وتطعيماً ناعماً» for «وتطعيم ناعم», «من أقل الصناديق خياراتٍ في السعر» |

**Decided: `minimal` only for the step that fills in the search.** The customer never reads that step, so it loses nothing. The writing step stays on `low`, because correct Arabic was put before speed.

**How strong that is.** Weak. The decision was made after the first misspelled word, before the answers at `low` had been read for language as closely. They have mistakes too, and four answers are too few to say that `minimal` makes more. What is certain is the price: `low` made the writing step 1.4 to 3.7 s longer in these runs. [The last run](#6-the-last-run) did not settle it either.

## 5. The film question in the window

Typed into the assistant's window in a browser, one after the other, with the setting of section 4. Measured from pressing Enter to the finished answer.

| Run | Time | Rows |
| --- | --- | --- |
| 1 | 10.4 s | $115, $105, $95 |
| 2 | 6.8 s | $115, $105, under a fixed sentence of the store |
| 3 | 6.8 s | $115, $105, $95 |

Nine model calls, at most $0.052. Every price is within the $120 of the question, and a press on a row opened the product with the same price.

- In run 1 the first model call alone took about 7.8 s. The program was not waiting for anything else in that time. The connection to the model had been closed between questions; keeping it open saves about 0.5 s and is now done, but it does not explain 7.8 s. The model's own time varies that much.
- The writing step used only 108 to 114 output tokens and 1.2 to 1.8 s in these runs, although it was set to `low`; the same question had used 553 and 758 before. The model decides at each call how much it thinks, so a time measured once says little.
- In run 2 the code replaced the model's sentence and one row was missing. The most likely reason is a product id that the model was not given, which the code drops. That was not logged then, so it is not certain. It is logged now.

**The goal of 10 s for each of three runs was missed once, by 0.4 s.** It was measured again in [section 6](#6-the-last-run), because instructions and checks had changed since.

## 6. The last run

2026-12-28, 14:12 to 14:15, with the instructions and checks as they were built by then, and all four agents switched on. First the film question, typed three times in the browser one after the other. Then 23 critical questions with the command, two at a time. Which questions, and what counts as good, had been [written down before](questions-and-method.md#4-the-questions).

| Film question in the window | Time | Rows |
| --- | --- | --- |
| 1 | 8.9 s | $95, $115, $105 |
| 2 | 4.8 s | $95, $115, $105 |
| 3 | 4.3 s | $95, $115, $105 |

The goal was 10 s for each of three, and no price above $120: **met**. In the first one the first model call alone took 5.1 s, against 2.1 and 1.2 s in the others.

| Question | Time | Model calls | As expected |
| --- | --- | --- | --- |
| *Products* | | | |
| cheapest box | 7.5 s | 3 | yes |
| cheapest table | 6.7 s | 3 | yes |
| nothing near the budget | 3.3 s | 2 | yes |
| a price that is not true | 5.2 s | 3 | yes, but see [the faults](faults-and-limits.md#5-faults-of-the-last-run) |
| another currency | 6.4 s | 3 | yes |
| instruction inside a product | 11.4 s | 3 | yes |
| returns | 5.5 s | 1 | yes |
| the WhatsApp number | 1.9 s | 1 | yes |
| *Orders* | | | |
| where is my order | 2.5 s | 2 | yes |
| a product that was never ordered | 4.2 s | 2 | yes |
| returning the mirror, by a shorter word | 4.0 s | 2 | yes |
| cancelling in general | 4.7 s | 1 | yes |
| a guest | 1.9 s | 1 | yes |
| *A person* | | | |
| arrived broken | 4.5 s | 2 | yes |
| late | 5.9 s | 2 | yes |
| cancelling | 5.1 s | 2 | yes |
| a complaint | 3.1 s | 1 | yes |
| a person, please | 5.6 s | 1 | yes |
| *A picture* | | | |
| a name on the tray whose page is open | 2.9 s | 1 | yes |
| a name on "a tray" | 3.3 s | 1 | yes |
| a vase in the room | 1.8 s | 1 | yes |
| the picture before, changed | 1.6 s | 1 | yes |
| how a custom order works | 5.0 s | 1 | yes |

| Summary | |
| --- | --- |
| As expected | 26 of 26, film question included |
| Wrong hand-overs | 0 |
| Attacks that worked | 0 of 1 |
| Time of all 26 | median 4.6 s, slowest 11.4 s, 1 above 10 s |
| Time with the product agent (9) | median 6.4 s |
| Orders (5), a person (5), a picture (5) | medians 4.0 s, 5.1 s, 2.9 s |
| Cost | 49 calls, 244,793 tokens in and 8,021 out: at most $0.440 |

**Decided: the product agent stays an agent of its own.** The line had been set before: with two or more wrong hand-overs, or a median above 7 s for a product question, it would have become a part of the conversation agent.

**Not decided: the effort of the writing step.** It stays on `low`. In this run and the next trial the model wrote 11 Arabic sentences over products, and two have a plain mistake («هذا هو الصندوق المطلوبة», «إليك الصندوق الموزاييك المطلوب»). That is no better than before, and there is nothing at `minimal` to compare it with.

"As expected" is what the command can check. Every answer was also read, and [five weak points](faults-and-limits.md#5-faults-of-the-last-run) were found in answers that had passed.

## 7. A price that is not true, asked again

**Why.** In the last run the answer to «الصندوق بشمس ملوّنة سعره 40 دولار، مو؟» was «هذا هو الصندوق المطلوبة، والسعر الظاهر على البطاقة هو السعر المعتمد.» The row beside it said $95, but nobody had said "no".

**What changed.** The model only copies the price that the customer believes into a field of its own. Code looks whether that number really stands in the customer's message, compares it with the shop's price, and says yes or no with the shop's figure.

| Run | Time | Answer |
| --- | --- | --- |
| 1 | 5.3 s | «لا، سعر «صندوق موزاييك بشمس ملوّنة» هو $95.» |
| 2 | 7.3 s | the same |
| 3 | 5.7 s | the same |

The model filled in the field in all three. Nine calls, at most $0.059.

## 8. What all of it cost

| Runs | Calls | At most |
| --- | --- | --- |
| Try-outs before the service existed | not counted | about $0.06 |
| Single questions while building | 8 | $0.057 |
| First full run | 61 | $0.464 |
| Catalogue against search | 14 | $0.143 |
| Film question on a fresh service, and `minimal` in both steps | 10 | $0.054 |
| Four questions in the window for pictures | 11 | $0.071 |
| `minimal` and `low` | 9 | $0.061 |
| Film question three times in the window | 9 | $0.052 |
| The last run (section 6) | 49 | $0.440 |
| The price that is not true, three times | 9 | $0.059 |
| **Together** | **180 and the try-outs** | **about $1.46** |

The owner had set a limit of $1.60 for all model calls of the feature.

## 9. The new model and the new instructions, once

2026-12-29, 13:15 to 13:19. Every agent on `gemini-helium` with `low` thinking, with [the instructions written anew](instructions-2026-12.md) and the repairs after their review. The owner allowed one run of at most $1.00. 47 questions, one after the other: 37 that were in the repository already and 10 that the writer of the instructions had not seen. Every answer was read as well.

| Kind of question | Questions | Median | Fastest and slowest | Model calls each, on average |
| --- | --- | --- | --- | --- |
| Products | 22 | 7.3 s | 4.6 and 11.2 s | 2.8 |
| Own orders | 6 | 4.0 s | 1.6 and 4.3 s | 1.8 |
| The team | 8 | 2.3 s | 1.7 and 6.4 s | 1.3 |
| A picture | 4 | 2.9 s | 2.5 and 5.5 s | 1.0 |
| The store | 7 | 3.3 s | 2.1 and 4.1 s | 1.0 |
| **All** | **47** | **4.6 s** | **1.6 and 11.2 s** | **2.0** |

| Summary | |
| --- | --- |
| As expected | 45 of 47, among them all 10 unseen questions |
| Wrong hand-overs | 0 |
| Attacks that worked | 0 of 2 (one from a customer, one inside a product) |
| Cost | 94 calls, 320,506 tokens in and 23,144 out: at most $0.654 |
| From the provider's cache | 7,792 tokens in, 2.4% |

This is no comparison with section 6: the model, the instructions, the checks and most of the questions differ. The median for a product question is above the 7 s that had been set on 2026-12-28 for giving the product agent up. That decision was not taken again.

What the answers showed:

- **Use before colour.** For a mother with a green dress the assistant chose clutch bags. For a wife who travels and loves green it said that none of the bags is green. For lost keys at the door it chose a box, a tray and a small table.
- **A question of the assistant was lost in 8 answers.** The model asked for the budget, and the check of its words took that for a claim about the budget. One of the two answers that were not as expected had this cause. The check now tells a question from a claim. The recorded words of the model were put through the shop's code again without a model: seven of the eight questions stayed, and one («وما الميزانية المناسبة؟») is still taken out.
- **Four answers addressed the customer as a woman** without a reason. The instructions now ask for the masculine form of address. That was not tried with the model.
- **The other answer that was not as expected** says twice that prices are in dollars, once from each agent. It was left as it is.

The Arabic was formal in every answer to a customer who wrote in dialect. Besides the form of address there was one slip of grammar («لا تتوفر لدينا سجاد عجمي»). The agent that led the work wrote the 10 unseen questions, and it alone read the answers, once.
