import { FastifyRequest, FastifyReply } from 'fastify';
import { ShootService } from '../services/shoot.service';
import { CreateShootRequest, UpdateShootRequest, ShootQuery } from '@tempsdarret/shared/schemas/shoot.schema';
import { ownsShoot, sessionOf } from '@tempsdarret/shared/auth';
import { ZodError } from 'zod';

const studioOf = (request: FastifyRequest): string => {
  const { studioId } = sessionOf(request);
  if (!studioId) {
    throw new Error('Missing photographer studio');
  }
  return studioId;
};

export class ShootHandlers {
  constructor(private readonly shootService: ShootService) {}

  async createShoot(
    request: FastifyRequest<{ Body: CreateShootRequest }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const shoot = await this.shootService.createShoot(studioOf(request), request.body);

      reply.code(201).send({
        data: shoot,
        message: 'Shoot created successfully'
      });
    } catch (error) {
      if (error instanceof ZodError) {
        reply.code(400).send({
          code: 400,
          message: 'Validation error',
          details: error.issues
            .map((e) => `${e.path.map(String).join('.')}: ${e.message}`)
            .join(', ')
        });
        return;
      }

      // eslint-disable-next-line no-console
      console.error('Failed to create shoot:', error);
      reply.code(500).send({
        code: 500,
        message: 'Failed to create shoot'
      });
    }
  }

  async getShoot(
    request: FastifyRequest<{ Params: { shootId: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const shoot = await this.shootService.getShoot(request.params.shootId);

      // Same answer for a missing shoot and someone else's
      if (!shoot || !ownsShoot(sessionOf(request), shoot)) {
        reply.code(404).send({
          code: 404,
          message: 'Shoot not found'
        });
        return;
      }

      reply.send({
        data: shoot
      });
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to get shoot:', error);
      reply.code(500).send({
        code: 500,
        message: 'Failed to get shoot'
      });
    }
  }

  async updateShoot(
    request: FastifyRequest<{
      Params: { shootId: string };
      Body: UpdateShootRequest;
    }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const shoot = await this.shootService.updateShoot(
        studioOf(request),
        request.params.shootId,
        request.body
      );

      if (!shoot) {
        reply.code(404).send({
          code: 404,
          message: 'Shoot not found'
        });
        return;
      }

      reply.send({
        data: shoot,
        message: 'Shoot updated successfully'
      });
    } catch (error) {
      if (error instanceof ZodError) {
        reply.code(400).send({
          code: 400,
          message: 'Validation error',
          details: error.issues
            .map((e) => `${e.path.map(String).join('.')}: ${e.message}`)
            .join(', ')
        });
        return;
      }

      // eslint-disable-next-line no-console
      console.error('Failed to update shoot:', error);
      reply.code(500).send({
        code: 500,
        message: 'Failed to update shoot'
      });
    }
  }

  async listShoots(
    request: FastifyRequest<{ Querystring: ShootQuery }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const session = sessionOf(request);
      const { shoots, total, page, limit, totalPages } =
        await this.shootService.listShoots(
          session.role === 'client' ? { shootIds: session.shootIds } : { studioId: studioOf(request) },
          request.query
        );

      reply.send({
        data: shoots,
        meta: { page, limit, total, totalPages }
      });
    } catch (error) {
      if (error instanceof ZodError) {
        reply.code(400).send({
          code: 400,
          message: 'Invalid query parameters',
          details: error.issues
            .map((e) => `${e.path.map(String).join('.')}: ${e.message}`)
            .join(', ')
        });
        return;
      }

      // eslint-disable-next-line no-console
      console.error('Failed to list shoots:', error);
      reply.code(500).send({
        code: 500,
        message: 'Failed to list shoots'
      });
    }
  }

  async deleteShoot(
    request: FastifyRequest<{ Params: { shootId: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const deleted = await this.shootService.deleteShoot(studioOf(request), request.params.shootId);

      if (!deleted) {
        reply.code(404).send({
          code: 404,
          message: 'Shoot not found'
        });
        return;
      }

      reply.send({
        data: { deleted: true },
        message: 'Shoot deleted successfully'
      });
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to delete shoot:', error);
      reply.code(500).send({
        code: 500,
        message: 'Failed to delete shoot'
      });
    }
  }

  async healthCheck(
    _request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    reply.send({ status: 'ok', service: 'shoot-service' });
  }
}