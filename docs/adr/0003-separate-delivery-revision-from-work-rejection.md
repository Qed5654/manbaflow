# ADR-0003: Separate delivery revision from work rejection

## Status

Accepted

## Context

Relay already has `TaskRejected`, but that event records an assignee declining an unstarted work
request. A requester reviewing submitted evidence needs a different outcome: return the same task to
its owner with actionable feedback, then review a new delivery. Reusing `TaskRejected` would make the
task terminal, confuse assignment reporting, and erase whether rejection happened before work or
during acceptance.

Draft plans also need a manual correction path. Calling a model for spelling, estimates, dependency,
or acceptance-criteria changes is slow and unnecessary. Manual edits must still pass the same
validation, matching, scheduling, audit, and authorization boundaries as generated plans.

Functional requirements:

- the demand requester can edit an unapproved PRD and task graph;
- the requester can return a submitted task with feedback;
- the assignee can revise and resubmit the same task;
- old evidence cannot satisfy a review that explicitly requested new work.

Non-functional requirements:

- every state change remains replayable from the append-only Ledger;
- existing Flow and retained task links remain stable;
- authorization is enforced by commands rather than client state;
- no new datastore or Worker protocol is introduced.

## Decision

Manual draft editing appends another complete `PlanGenerated` version after server-side `PlanDraft`
validation, matching, and scheduling. Tasks with a retained key keep their existing ID; new keys get
new IDs. Editing is closed once the Flow is approved or while model regeneration is active.

Add `TaskRevisionRequested` for acceptance feedback. It transitions `submitted` to `in_progress`,
records the feedback and request time on the Task projection, and preserves assignment and historical
evidence. A later submission must include evidence created after that request time, or a verified
external artifact synced after it. `TaskRejected` keeps its original pre-work meaning.

```mermaid
stateDiagram-v2
    [*] --> Assigned
    Assigned --> Rejected: assignee declines work
    Assigned --> Accepted
    Accepted --> InProgress
    InProgress --> Submitted: fresh evidence
    Submitted --> Completed: requester accepts
    Submitted --> InProgress: requester requests revision
```

## Consequences

### Positive

- Assignment rejection and acceptance feedback have unambiguous audit semantics.
- A task keeps its owner, URL, messages, and evidence history across review rounds.
- Stale evidence cannot be resubmitted unchanged after a revision request.
- Small plan corrections no longer consume model capacity or wait for a Worker.

### Negative

- Task projections gain feedback and revision-time fields.
- Clients that expose task actions must understand the new event and action.
- A full draft save rematches all tasks and can change proposed owners before approval.

### Neutral

- Historical evidence stays attached to the task; the current evidence gate is determined by time.
- Draft edits continue to use `PlanGenerated` as decided in ADR-0002.

## Failure Modes And Mitigations

- **Concurrent model regeneration:** manual save is rejected until the active planning request settles.
- **Invalid dependency graph or duplicate key:** shared plan validation and scheduling reject the whole
  save before any event is appended.
- **Stale resubmission:** submission rejects evidence that predates the latest revision request.
- **Unauthorized reviewer:** only the registered Human demand requester can request revisions.
- **Clock ordering:** revision and evidence timestamps are created by the control plane, not clients.

## Alternatives Considered

**Reuse `TaskRejected`**

Rejected because it is terminal and currently means the assignee declined the work request.

**Represent feedback as a Flow message only**

Rejected because messages do not enforce a state transition or require fresh evidence.

**Store editable drafts outside the Ledger**

Rejected because audit and replay would diverge from the source of truth.

**Create child tasks for every review round**

Deferred because it fragments one deliverable and complicates dependencies; a dedicated review-round
entity may be warranted later if per-round analytics become necessary.

## References

- `docs/adr/0002-version-draft-plans-in-the-ledger.md`
- `src/core/event.rs`
- `src/application/app/mod.rs`
- `frontend/src/pages/FlowDetail.jsx`
