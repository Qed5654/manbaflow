# ADR-0002: Version draft plans in the existing Ledger

## Status

Accepted

## Context

A requester needs to revise a generated plan before approving execution. Creating a second Flow for
each revision would break stable links and split one demand's audit history. Mutating the current Flow
without an event would preserve the link but lose the previous proposal and make replay incomplete.

Planning already runs through leased `PlanningRequest` records, and a complete generated draft is
already represented by `PlanGenerated`.

## Decision

Treat `PlanGenerated` as a complete version of an unapproved Flow projection:

- a replan request keeps the original Flow and Demand IDs;
- the request contains the current draft plus the requester's feedback and uses the existing Worker
  claim and submit protocol;
- submitting the result appends another `PlanGenerated` event and replaces only the in-memory draft
  projection;
- `PlanGenerated` may never replace an approved, active, completed, or cancelled Flow;
- approval is rejected while a queued or claimed replan exists;
- the original `created_at` value is preserved across draft versions.

Delivery and setup screens remain read-only projections. Delivery combines task evidence, external
artifacts, Flight reports, and staged artifacts. Setup readiness reports only configuration visible to
the control plane: active repositories, registered Agents, valid issued credentials, and the current
user's model credential. It does not claim that a Worker is online.

```mermaid
sequenceDiagram
    participant U as Requester
    participant L as Flow Ledger
    participant W as Planning Worker
    U->>L: PlanningRequested (same Flow ID)
    Note over U,L: Draft approval is closed
    W->>L: PlanningClaimed
    W->>L: PlanGenerated (complete replacement draft)
    W->>L: PlanningSettled
    Note over U,L: Draft approval reopens
```

## Consequences

### Positive

- One demand retains one stable URL and one audit stream.
- Previous drafts remain inspectable in the append-only Ledger.
- Worker deployment, leases, credentials, and structured output validation are reused.
- Command authorization still protects every transition independently of the UI.

### Negative

- `PlanGenerated` now means both initial generation and a complete draft revision.
- A revision rematches and reschedules every task; retained task keys keep their IDs, while added
  tasks receive new IDs and removed tasks disappear from the current projection.
- Draft history is available in the Ledger but does not yet have a dedicated comparison UI.

## Failure Modes And Mitigations

- **Worker is unavailable:** the existing draft remains readable and the replan stays queued; approval
  remains closed to prevent approving stale content accidentally.
- **Worker submits after approval:** both application and replay guards reject replacement of a
  non-draft Flow.
- **Duplicate revision request:** a second queued or claimed request for the same Flow is rejected.
- **Setup status is mistaken for liveness:** labels say registered or credentialed, never online.

## Alternatives Considered

**Create a new Flow for every revision**

Rejected because it fragments the demand lifecycle and makes links, messages, and approvals ambiguous.

**Add a mutable draft table outside the Ledger**

Rejected because draft history and replay would diverge from the source of truth.

**Introduce a separate revision event immediately**

Deferred because `PlanGenerated` already carries the complete Flow snapshot and safely supports draft
replacement with a replay guard. A dedicated event becomes useful when version comparison metadata is
required.

## References

- `src/application/app/mod.rs`
- `src/application/app/workbench.rs`
- `src/core/state.rs`
- `frontend/src/pages/FlowDetail.jsx`
