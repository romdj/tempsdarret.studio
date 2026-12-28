import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sessionEventHandlers, SESSION_TOPIC } from '@tempsdarret/shared/auth';
import { createKafka, KafkaEventPublisher, OutboxPublisher, KafkaConsumer } from '@tempsdarret/shared/messaging';
import { appConfig } from './config/app.config';
import { dbConnection } from './config/database';
import { GalleryService, fileProcessedEventSchema } from './services/gallery.service';
import { guestEventHandlers } from './persistence/guests';
import { PhotoRepository } from './persistence/photo.repository';
import { createServer } from './server';

interface RuntimeConfig {
  mongoUri: string;
  kafkaBrokers: string[];
  port: number;
}

class ShootServiceApp {
  private fastify: FastifyInstance | undefined;
  private eventPublisher: OutboxPublisher | undefined;
  private consumer: KafkaConsumer | undefined;

  async start(): Promise<void> {
    const config = this.resolveConfig();
    try {
      await dbConnection.connect({ uri: config.mongoUri });

      const kafka = createKafka('shoot-service', config.kafkaBrokers);
      this.eventPublisher = new OutboxPublisher(new KafkaEventPublisher(kafka));
      await this.eventPublisher.connect();

      this.fastify = await createServer({ logger: true, eventPublisher: this.eventPublisher });

      // Learn about photos from file-service, for the gallery
      const galleryService = new GalleryService(new PhotoRepository());
      this.consumer = new KafkaConsumer(kafka, appConfig.serviceName, {
        ...sessionEventHandlers,
        ...guestEventHandlers,
        'file.processed': async (event) =>
          galleryService.handleFileProcessed(fileProcessedEventSchema.parse(event)),
        'file.deleted': async (event) =>
          galleryService.handleFileDeleted(z.object({ fileId: z.string() }).parse(event).fileId)
      });
      await this.consumer.start(['files', 'invitations', SESSION_TOPIC]);

      await this.fastify.listen({ port: config.port, host: '0.0.0.0' });
      // eslint-disable-next-line no-console
      console.log(`Shoot Service running on port ${config.port}`);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to start Shoot Service:', error);
      process.exit(1);
    }
  }

  async stop(): Promise<void> {
    await this.consumer?.stop();
    await this.fastify?.close();
    await this.eventPublisher?.disconnect();
    await dbConnection.disconnect();
  }

  getServer(): FastifyInstance {
    if (!this.fastify) {
      throw new Error('Server has not been started');
    }
    return this.fastify;
  }

  // Resolved at start time so runtime env overrides (used by component tests to
  // point at ephemeral containers) take effect after construction.
  private resolveConfig(): RuntimeConfig {
    return {
      mongoUri: process.env['MONGO_URI'] ?? appConfig.mongoUri,
      kafkaBrokers: process.env['KAFKA_BROKERS']?.split(',') ?? appConfig.kafkaBrokers,
      port: process.env['PORT'] ? Number(process.env['PORT']) : appConfig.port
    };
  }
}

// Start service when run as the entrypoint (not when imported by tests).
if (process.env['NODE_ENV'] !== 'test') {
  const app = new ShootServiceApp();

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      // eslint-disable-next-line no-console
      console.log('Shutting down Shoot Service...');
      void app.stop().then(() => process.exit(0));
    });
  }

  app.start().catch((error) => {
    // eslint-disable-next-line no-console
    console.error(error);
  });
}

export { ShootServiceApp };
