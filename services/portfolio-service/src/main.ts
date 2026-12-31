import Fastify from 'fastify';
import { fileURLToPath } from 'node:url';
import { enforceAccess, sessionEventHandlers, SESSION_TOPIC } from '@tempsdarret/shared/auth';
import { appConfig } from './config/app.config.js';
import { dbConnection } from './config/database.js';
import { createKafka, KafkaConsumer, KafkaEventPublisher, OutboxPublisher } from '@tempsdarret/shared/messaging';
import { PortfolioService } from './services/portfolio.service.js';
import { GalleryService } from './services/gallery.service.js';
import { PortfolioHandlers } from './handlers/portfolio.handlers.js';
import { GalleryHandlers } from './handlers/gallery.handlers.js';
import { PortfolioRepository } from './persistence/portfolio.repository.js';
import { GalleryRepository } from './persistence/gallery.repository.js';
import { registerPortfolioRoutes } from './handlers/portfolio.routes.js';
import { StoryService } from './services/story.service.js';
import { registerStoryRoutes } from './handlers/story.routes.js';
import { registerGalleryRoutes } from './handlers/gallery.routes.js';

class PortfolioServiceApp {
  private readonly fastify: ReturnType<typeof Fastify>;
  private readonly eventPublisher: OutboxPublisher;
  private readonly consumer: KafkaConsumer;
  private readonly stories: StoryService;

  constructor() {
    this.fastify = Fastify({ logger: true });
    enforceAccess(this.fastify);

    const kafka = createKafka('portfolio-service', appConfig.kafkaBrokers);
    this.eventPublisher = new OutboxPublisher(new KafkaEventPublisher(kafka));
    this.stories = new StoryService(this.eventPublisher);
    this.consumer = new KafkaConsumer(kafka, 'portfolio-service', {
      ...sessionEventHandlers,
      ...this.stories.eventHandlers
    });
  }

  async start(): Promise<void> {
    try {
      // Connect to MongoDB
      await dbConnection.connect({
        uri: appConfig.mongoUri
      });

      await this.eventPublisher.connect();
      await this.stories.announceAll();
      await this.consumer.start(['files', 'shoots', SESSION_TOPIC]);

      // Setup dependencies following functional structure
      const portfolioRepository = new PortfolioRepository();
      const galleryRepository = new GalleryRepository();

      const portfolioService = new PortfolioService(portfolioRepository, this.eventPublisher);
      const galleryService = new GalleryService(galleryRepository, this.eventPublisher);

      const portfolioHandlers = new PortfolioHandlers(portfolioService, this.stories);
      const galleryHandlers = new GalleryHandlers(galleryService, this.stories);

      // Register routes
      registerPortfolioRoutes(this.fastify, portfolioHandlers);
      registerGalleryRoutes(this.fastify, galleryHandlers);
      registerStoryRoutes(this.fastify, this.stories);

      // Health check
      this.fastify.get('/health', { config: { access: 'public' } }, async () => {
        return { status: 'ok', service: 'portfolio-service' };
      });

      // Start server
      await this.fastify.listen({ port: appConfig.port, host: '0.0.0.0' });
      // eslint-disable-next-line no-console
      console.log(`Portfolio Service running on port ${appConfig.port}`);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to start Portfolio Service:', error);
      process.exit(1);
    }
  }

  async stop(): Promise<void> {
    await this.consumer.stop();
    await this.fastify.close();
    await this.eventPublisher.disconnect();
    await dbConnection.disconnect();
  }

  getStories(): StoryService {
    return this.stories;
  }

  getServer(): ReturnType<typeof Fastify> {
    return this.fastify;
  }
}

// Start service if this file is run directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = new PortfolioServiceApp();

  // Graceful shutdown
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      // eslint-disable-next-line no-console
      console.log('Shutting down Portfolio Service...');
      void app.stop().then(() => process.exit(0));
    });
  }

  // eslint-disable-next-line no-console
  app.start().catch(console.error);
}

export { PortfolioServiceApp };
