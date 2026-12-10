# Approved UI prototypes

Use this workflow when a ticket names an approved UI prototype.

1. **Pin the reference in the ticket.** Link the approval and the exact prototype artifact at its approved revision. Record the variant, role, and scenario, including the entry route or file and any setup needed to reach the approved state. Use the [approved design index](../design-references/approved/INDEX.md) for Spec #63. Apply later Wayfinder decisions only when the current ticket explicitly includes them. If the approval or variant is ambiguous, resolve it before implementation.
2. **Assert the approved flow.** Name the approved containing page, tab, or navigation group in the acceptance criteria, along with the entry point, controls, destinations, and resulting states. In the existing E2E suite, use deterministic actions and assertions scoped to the relevant page, tab, or navigation group. Record which tests cover the flow and their results in the PR.
3. **Compare the prototype and app in review.** Use the pinned role and scenario with equivalent data and state in both. At desktop and mobile widths, compare layout, navigation, available actions, and state transitions. Link paired evidence in the PR and record the application commit SHA and viewport widths. Sign off when the implementation matches the pinned approval, with explicit approval and recorded rationale for each deviation. Resolve any remaining mismatch before signing off.
4. **Recheck after integration changes.** If a merge, rebase, or conflict resolution changes the reviewed UI or its supporting flow, rerun the affected E2E checks and repeat the comparison on the integrated tree. The updated evidence supersedes the earlier evidence for that flow. Update the PR before sign-off.

## When a prototype is required

A ticket that designs a new page, or changes the design of an existing one, needs an approved prototype before implementation. A ticket that only matches an approved design, or keeps the current look, needs none.

- **Separate session.** The prototype runs in its own `/prototype` session, never inside the implementation session. When the need is known while writing tickets, a prototype ticket blocks the implementation ticket. When an implementation run finds it, the run keeps the element's current code as variant A, continues its other work, and writes a `/handoff` for the prototype session: the element, its pages and files, the commit holding variant A, and the data and API it will use.
- **Production standard.** Build with the frontend skill recorded in [`decisions/frontend-skill.md`](../../decisions/frontend-skill.md) and apply `vercel-react-best-practices`. Build each variant's components to production standard in the app's own stack. This overrides the prototype skill's throwaway default: the approved variant becomes the implementation's code. Only the variant switcher, stand-in data, and throwaway route are discarded.
- **Hand back.** After the owner picks a variant, the prototype session commits it to a `prototype/<name>` branch, records the approval (variant and commit) on the ticket, and writes a `/handoff` back to the implementation session.
- **Port.** The implementation session ports the approved variant's components from that commit, wires them to the real API, and then follows the steps above.
