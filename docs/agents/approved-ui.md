# Approved UI prototypes

Use this workflow when a ticket names an approved UI prototype.

1. **Pin the reference in the ticket.** Link the approval and the exact prototype artifact at its approved revision. Record the variant, role, and scenario, including the entry route or file and any setup needed to reach the approved state. Use the [approved design index](../design-references/approved/INDEX.md) for Spec #63. Apply later Wayfinder decisions only when the current ticket explicitly includes them. If the approval or variant is ambiguous, resolve it before implementation.
2. **Assert the approved flow.** Name the approved containing page, tab, or navigation group in the acceptance criteria, along with the entry point, controls, destinations, and resulting states. In the existing E2E suite, use deterministic actions and assertions scoped to the relevant page, tab, or navigation group. Record which tests cover the flow and their results in the PR.
3. **Compare the prototype and app in review.** Use the pinned role and scenario with equivalent data and state in both. At desktop and mobile widths, compare layout, navigation, available actions, and state transitions. Link paired evidence in the PR and record the application commit SHA and viewport widths. Sign off when the implementation matches the pinned approval, with explicit approval and recorded rationale for each deviation. Resolve any remaining mismatch before signing off.
4. **Recheck after integration changes.** If a merge, rebase, or conflict resolution changes the reviewed UI or its supporting flow, rerun the affected E2E checks and repeat the comparison on the integrated tree. The updated evidence supersedes the earlier evidence for that flow. Update the PR before sign-off.

## Language and appearance controls

When the app header offers language and appearance controls, keep them there only. Do not repeat them inside a page or add a refresh button alongside them. Keep retries in error states.

Login, auth and status screens without those header controls keep their own. On Contact, customer sign-in, registration and session status screens, both controls live in [store header B](https://github.com/ASalloum1/Damascene-Art/issues/250#issuecomment-7754207845), in the account menu or mobile drawer. Contact has no in-page controls for either preference, per the [#251 approval](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7666983069).

> «هدول ممنوع ينحطوا ضمن الصفحة لان صاروا بالهيدر»

> «اي شيلهن من الاتنين، شيلهن من اي صفحة بالتطبيق لان صاروا ضمن الهيدر»

## When a prototype is required

Matching an approved design or keeping the current look needs no new prototype. When the owner needs to choose a design, use the scope of the change to decide where to build the options.

### Whole pages

Designing or redesigning one or more complete pages requires a separate `/prototype` session and owner approval before implementation. If known at planning time, the prototype ticket blocks the implementation ticket. If discovered during implementation, continue independent work and write a `/handoff` identifying the pages, files, current commit, data and API.

The prototype session shows 2 to 3 structurally different options through `?variant=` and a switcher bar. An existing implementation counts as A. Commit the options on `prototype/<name>`, record the owner's pick and commit on the ticket, and hand the chosen components back to the implementation session.

### Small element changes

Stay in the running implementation session. You may use the `prototype` skill there. Keep the existing element as A and build 3 structurally different alternatives, B, C and D. Let the owner switch among them in the real page using a URL parameter and a development-only switcher. Keep the options in separate commits so the decision can reference the exact code.

The owner explained the distinction on 2026-12-14.

> «هدول تعديلات بسيطة مافي داعي لجلسة بروتوتايب كاملة هيك انت عم تصرف توكنز كتير عل فاضي — جلسة بروتوتايب منعملها لما بدنا نصمم صفحة او عدة صفحات بشكل كامل اما غير هيك بكون صرف توكنز»

> «طبعا بيقدروا يستخدموا المهارة تبع البروتوتايب بس مو شرط جلسة جديدة من الصفر»

### Finish the chosen design

For either scope, use the app's components and real API data, the [recorded frontend skill](../../decisions/frontend-skill.md), `vercel-react-best-practices` and `vercel-composition-patterns`. Keep mock data out of app source. Record the owner's choice, keep the chosen implementation and finish it for production. Remove the switcher, its URL parameter and all unpicked variants. Cover the relevant roles and states, review with `web-design-guidelines`, then follow the verification steps above.
