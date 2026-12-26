/**
 * File Service HTTP Server Factory
 *
 * Builds the Fastify instance (no DB/Kafka/listen side effects) so it can be
 * imported and injected by tests, mirroring the sibling services' `createServer`.
 */

import Fastify, { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { enforceAccess } from '@tempsdarret/shared/auth';

export async function createServer(): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: true,
    bodyLimit: 1024 * 1024 * 1024, // 1GB for large file uploads
  });

  enforceAccess(fastify);

  // Register multipart plugin for file uploads
  await fastify.register(multipart, {
    throwFileSizeLimit: false,
    limits: {
      fieldNameSize: 100,
      fieldSize: 1024 * 1024, // 1MB for form fields
      fields: 10,
      parts: Infinity,
    },
  });

  return fastify;
}
