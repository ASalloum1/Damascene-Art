# The shop assistant with agents: research documentation (#199)

This folder holds the English write-up of the trials behind the assistant's agents (#199): a customer asks for a product in their own words, and the assistant answers with products that the shop has. It is written to be lifted into the AIU graduation report, like the [review emotion write-up](../review-emotion/README.md). The decision itself is [ADR 0067](../../../decisions/0067-the-assistant-finds-products-with-an-agent-of-its-own.md). The code is in `ai-services/damascene-chatbot/app/agents/` (instructions and tools of the agents) and `backend/app/Services/assistant/` (search, facts and checks).

| File | Contents |
| --- | --- |
| [questions-and-method.md](questions-and-method.md) | What is asked, the shop it is asked in, the two sets of questions, how an answer is judged, how time and cost are counted |
| [trials.md](trials.md) | The ways that were compared, with time, cost, right and wrong, and the decision after each: whole catalogue or search, less or more thinking, the first full run, the film question, the last run with all four agents |
| [faults-and-limits.md](faults-and-limits.md) | Every fault that was found and what changed after it, what the checks and the rules cost, what so few questions cannot show, what is still to be measured |
| [orders-and-person.md](orders-and-person.md) | Questions about the customer's own orders, the cases that go to a person, and the wish for a picture: how little the model may do there, the questions, and the results |

State on 2026-12-28: all four agents are built and answer in the window. The [last run with the real model](trials.md#6-the-last-run) asked 26 questions: all came out as expected, with a median of 4.6 s. **These are few questions, most of them asked once, written and judged by the agent that built the assistant.** They show that the ways through it work, not [how often it is wrong](faults-and-limits.md#4-limits). Reading the answers found five weak points that the command had passed; the repair of one was tried again with the real model. Three reviews of the code and a last check of the repairs then found [more](faults-and-limits.md#6-faults-that-a-review-of-the-code-found), which are repaired and tested without the model. One of them changed how it works: the message to the team is no longer written by the model. Last, facts of the store's owner turned out to [contradict the knowledge base](faults-and-limits.md#7-when-the-knowledge-base-itself-is-wrong).

## Change of model on 2026-12-29

The owner found the assistant’s choices too limited. After reviewing the options and their prices, the owner chose `gemini-helium` for all agents and plain answers. Every step now uses `low` thinking by default, including the first product search and the choice of orders. [Google’s standard rates](https://ai.google.dev/gemini-api/docs/pricing#gemini-helium) were USD 1.50 per million input tokens and USD 7.50 per million output tokens, including thinking.

Every earlier trial used `gemini-3.5-flash`. No comparison run was made. [One run with Helium](trials.md#9-the-new-model-and-the-new-instructions-once) asked 47 questions: 45 came out as expected, with a median of 4.6 s, for at most $0.654.

## Reading the results

Rules that hold throughout:

- **Only measured numbers.** A number stands here only when a run gave it. What was estimated or not run says so.
- **Test questions only.** Every quoted question was written for these trials. No customer's text was used, sent to a model or stored.
- **Quoted text is kept as written.** Arabic and Syrian questions and answers stay untranslated, faults included.
