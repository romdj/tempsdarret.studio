# ADR-032: Keep outgoing events in MongoDB until Kafka accepts them

## Status

Accepted

Date: 2026-12-26

## Context

A photographer must be able to deliver a shoot while Kafka is down. Losing the delivery event could leave the client waiting for an invitation.

## Decision

Each service saves outgoing events in its own MongoDB `outbox` collection. A successful publish means MongoDB has stored the event. One relay per service reads the oldest row first, retries failures with delays from one second to one minute, and deletes the row only after Kafka acknowledges it. The relay resumes on startup. New consumer groups read from the beginning of the retained history.

## Alternatives Considered

Retrying in memory would lose pending events when a service restarts. A MongoDB transaction could save the business change and event together, but requires a replica set. We defer that infrastructure change.

## Consequences

Kafka outages delay delivery and grow the queue. One failing event holds up later events. A crash after acknowledgement but before deletion can cause duplicate delivery, so consumers must tolerate repeats.

The business change and the outbox insert are two writes. A crash in the milliseconds between them can still lose the event.

The magic-link record stores only a hash. We accept that the queued event contains the plain-text link until Kafka accepts it and the relay deletes the row. An outage extends that exposure.
