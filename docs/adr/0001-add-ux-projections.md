# ADR-0001: Add role-aware UX projections

## Status

Accepted

## Context

Relay's event-sourced domain model represents Flow, Task, Assignment, Flight, Message, Evidence,
and approval gates separately. The original Web Console exposed most of those concepts as top-level
pages and reconstructed permissions and available actions in React. That caused three problems:

- a single demand required navigation across several pages;
- ordinary members could see links backed by manager-only dashboard APIs;
- stale client-side state could display actions that the command endpoint would reject.

The Flow Ledger remains the source of truth and its append-only audit, replay, and authorization
properties must not be weakened. The new UI also needs to remain usable when a projection is briefly
stale or a Worker is offline.

## Decision

Keep the existing Core, application commands, and Flow Ledger. Add role-aware, read-only UX
projections in the application layer:

- `IdentityContext` returns the principal, active roles, and coarse UI capabilities;
- `WorkbenchSnapshot` aggregates only the current user's actionable work;
- `visible_flows` returns all flows for dashboard roles and participant flows for other users;
- command endpoints remain authoritative and revalidate every action.

The Web Console uses three primary destinations: Workbench, Demands, and role-gated Administration.
Legacy URLs redirect to the new destinations. Projection responses are currently rebuilt from replayed
organization state and refreshed by polling, so no second datastore or consistency protocol is added.

```mermaid
flowchart LR
    Ledger["Flow Ledger"] --> State["Replayed organization state"]
    State --> Projection["Identity / Workbench / Visible Flows"]
    Projection --> API["HTTP read API"]
    API --> Web["Role-aware Web Console"]
    Web --> Commands["Existing command endpoints"]
    Commands --> Ledger
```

## Consequences

### Positive

- UI navigation and action lists match the authenticated user's role.
- Domain commands and audit events are unchanged.
- A stale projection cannot grant authority because commands check permissions again.
- No operational dependency or migration is introduced.

### Negative

- Projection assembly scans in-memory organization state and will need indexing if tenant data grows
  substantially.
- Action labels now exist in an application-facing projection as well as domain transition errors.
- Polling can show changes with a short delay until an event stream is introduced.

### Neutral

- Existing dashboard and low-level APIs remain available for CLI, TUI, and integrations.
- Frontend route guards improve usability but are not treated as security controls.

## Failure Modes And Mitigations

- **Projection is stale:** the command rejects an invalid transition; the client reloads the workbench.
- **Worker is offline:** planning remains visible as queued instead of disappearing from navigation.
- **Unauthorized direct URL:** the client redirects, while API authorization independently protects data
  and mutations.
- **Projection cost grows:** measure response latency and split the projection by ledger sequence before
  introducing another datastore.

## Alternatives Considered

**Rewrite the domain around UI pages**

Rejected because it would weaken the existing audit and replay model while coupling business state to
the current Web design.

**Let React derive permissions and next actions**

Rejected because every client would duplicate the state machine and could drift from server policy.

**Create a separately persisted read database immediately**

Deferred because current state is already held in memory and the added operational consistency cost is
not justified at v0 scale.

## References

- `src/application/workbench.rs`
- `src/application/app/workbench.rs`
- `frontend/src/pages/Workbench.jsx`
