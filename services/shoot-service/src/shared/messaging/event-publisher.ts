export interface DomainEvent {
  eventId: string;
  timestamp: string;
  eventType: string;
}

/**
 * The publishing capability the domain depends on. Keeping it an abstraction
 * lets the transport (Kafka) be swapped for a no-op in tests without touching
 * callers (Dependency Inversion).
 */
export interface EventPublisherPort {
  publish(topic: string, event: DomainEvent, key?: string): Promise<void>;
}
