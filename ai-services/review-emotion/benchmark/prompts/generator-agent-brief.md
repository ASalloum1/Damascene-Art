# Brief for a generator agent (#120)

The orchestrator sends this brief, with the placeholders filled, to each generator agent: one agent per generator and split. The routes are fixed by the owner: Claude Opus 5.5 (`claude-opus-5-5`) as a T3 `delegate_task` child on the `claudeAgent` provider, and Gemini 4 Neon (`gemini-4-neon`) as a T3 `delegate_task` child on the `antigravity` provider. The thinking level set at the pilot is used for every later run. If the Gemini route fails, the orchestrator stops and tells the owner; it never switches routes.

Before sending it, the orchestrator runs, from `ai-services/review-emotion`:

```sh
.venv/bin/python -m review_emotion.benchmark.quota --split <SPLIT>
.venv/bin/python -m review_emotion.benchmark.prompt build --split <SPLIT>
```

After the agent replies, the orchestrator records the run with `prompt record` (see the [labelling protocol](../../../../docs/academic/review-emotion/labelling-protocol.md)).

---

You are the **<GENERATOR>** draft writer for the **<SPLIT>** split of a review-emotion benchmark.

**Read exactly two files:**

1. The prompt: `<DATA>/benchmark/<SPLIT>/prompt.md`. Follow it.
2. Your slots: `<DATA>/benchmark/<SPLIT>/slots.<GENERATOR>.jsonl`. Write one text per slot.

Open nothing else under `<DATA>`: not the other writer's slots or drafts, not `slots.jsonl`, `items.jsonl`, `edited.jsonl`, labels or gold files, and no other split's folder.

**Write** your texts straight to `<DATA>/benchmark/<SPLIT>/drafts.<GENERATOR>.jsonl` with a file-writing tool: one line per slot, `{"id": "...", "text": "..."}`, UTF-8. Do not print the texts first, and do not paste them into a shell command.

**Check** the file from `<REPO>/ai-services/review-emotion`:

```sh
.venv/bin/python -m review_emotion.benchmark.drafts validate --split <SPLIT> --generator <GENERATOR>
```

It prints counts, the names of broken rules with their slot ids, and the file's sha256. Rewrite the listed slots and run it again until it prints `ok`.

**Reply** with these lines and nothing else:

- slots: the number of slots;
- lines: the number of lines written;
- validator: `ok`;
- sha256: the value the validator printed;
- model and version: as you know them, plus your thinking or effort setting.

**Never** print, quote, summarise, paraphrase or describe any text you wrote, in your reply or in any tool output: no `cat`, `head` or `grep` on the drafts file. The texts are benchmark items and must stay unseen by every agent. Do not commit anything; the data folder is outside the repository.
