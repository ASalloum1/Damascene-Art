# The shop assistant with agents: research documentation (#199)

This folder holds the English write-up of the trials behind the assistant's agents (#199): a customer asks for a product in their own words, and the assistant answers with products that the shop has. It is written to be lifted into the AIU graduation report, like the [review emotion write-up](../review-emotion/README.md). The decision itself is [ADR 0067](../../../decisions/0067-the-assistant-finds-products-with-an-agent-of-its-own.md). The code is in `ai-services/damascene-chatbot/app/agents/` (instructions and tools of the agents) and `backend/app/Services/assistant/` (search, facts and checks).

| File | Contents |
| --- | --- |
| [questions-and-method.md](questions-and-method.md) | What is asked, the shop it is asked in, the two sets of questions, how an answer is judged, how time and cost are counted |
| [trials.md](trials.md) | The ways that were compared, with time, cost, right and wrong, and the decision after each: whole catalogue or search, less or more thinking, the first full run, the film question |
| [faults-and-limits.md](faults-and-limits.md) | Every fault that was found and what changed after it, what the checks cost, the limits of these numbers, what is still to be measured |
| [orders-and-person.md](orders-and-person.md) | Questions about the customer's own orders, the cases that go to a person, and the wish for a picture: how little the model may do there, the questions, and what is still to be measured |

State on 2026-12-28: the product agent (stage 1) is built. Its instructions and checks changed after the runs described here, so **the final version is not measured yet**; [what is still to be measured](faults-and-limits.md#still-to-be-measured) lists the open runs. The orders agent (stage 2) and the hand-over to a person (stage 3) are built, and the agent for pictures is built on the server. These three are **not tried with the real model yet**; their method is written down.

Rules that hold throughout:

- **Only measured numbers.** A number stands here only when a run gave it. What was estimated or not run says so.
- **Test questions only.** Every quoted question was written for these trials. No customer's text was used, sent to a model or stored.
- **Quoted text is kept as written.** Arabic and Syrian questions and answers stay untranslated, faults included.
