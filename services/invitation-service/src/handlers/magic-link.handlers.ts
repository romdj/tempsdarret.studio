import { FastifyRequest, FastifyReply } from 'fastify';
import { TokenParams, TokenQuery } from './magic-link.params';
import { ZodError } from 'zod';
import { MagicLinkError, MagicLinkService } from '../services/magic-link.service';
import {
  MagicLinkRequest,
  MagicLinkRequestSchema,
  MagicLinkValidationRequestSchema
} from '../shared/contracts/invites.dto';


export class MagicLinkHandlers {
  constructor(private readonly magicLinkService: MagicLinkService) {}

  async validateMagicLink(
    request: FastifyRequest<{ Params: TokenParams; Querystring: TokenQuery }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const { token } = request.params;
      const { shootId } = request.query;

      const validationRequest = MagicLinkValidationRequestSchema.parse({
        token,
        shootId
      });

      const authResponse = await this.magicLinkService.validateMagicLink(
        validationRequest,
        request.headers['user-agent']
      );

      await reply.status(200).send({
        success: true,
        data: authResponse
      });
    } catch (error) {
      if (error instanceof MagicLinkError) {
        await reply.status(401).send({ success: false, code: error.code, error: error.message });
        return;
      }
      if (error instanceof ZodError) {
        await reply.status(400).send({ success: false, code: 'INVALID', error: 'Invalid magic link' });
        return;
      }
      throw error;
    }
  }

  /** Always gives the same answer, whether or not the address is known. */
  async requestLink(
    request: FastifyRequest<{ Body: MagicLinkRequest }>,
    reply: FastifyReply
  ): Promise<void> {
    const body = MagicLinkRequestSchema.safeParse(request.body);
    if (!body.success) {
      await reply.status(400).send({ success: false, error: 'A valid email address is required' });
      return;
    }
    await this.magicLinkService.requestLink(body.data.email);
    await reply.status(202).send({ success: true });
  }

  async healthCheck(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await reply.status(200).send({
      status: 'healthy',
      service: 'invitation-service',
      timestamp: new Date().toISOString()
    });
  }
}