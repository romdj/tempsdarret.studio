import { sessionOf } from '@tempsdarret/shared/auth';
import { FastifyRequest, FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { UserService } from '../services/user.service';
import {
  CreateUserRequestSchema,
  UpdateUserRequestSchema,
  UserQuerySchema,
  CreateUserRequest,
  UpdateUserRequest,
  UserQuery
} from '../shared/contracts/users.dto';

interface UserParams {
  userId: string;
}

function studioOf(request: FastifyRequest): string {
  const { studioId } = sessionOf(request);
  if (!studioId) {
    throw new Error('Photographer session requires a studio');
  }
  return studioId;
}

export class UserHandlers {
  constructor(private readonly userService: UserService) {}

  // Health check endpoint
  async healthCheck(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
    return reply.code(200).send({
      status: 'healthy',
      service: 'user-service',
      timestamp: new Date().toISOString()
    });
  }

  // POST /users - Create user
  async createUser(
    request: FastifyRequest<{ Body: CreateUserRequest }>,
    reply: FastifyReply
  ): Promise<FastifyReply> {
    try {
      // Validate request body against schema
      const validatedData = CreateUserRequestSchema.parse(request.body);

      const user = await this.userService.createUser(validatedData, studioOf(request));

      return reply.code(201).send({
        data: user,
        message: 'User created successfully'
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        if (error.message === 'User already exists') {
          return reply.code(409).send({
            error: 'Conflict',
            message: error.message,
            statusCode: 409
          });
        }

        if (error instanceof ZodError) {
          return reply.code(400).send({
            error: 'Validation Error',
            message: 'Invalid request data',
            details: error.issues,
            statusCode: 400
          });
        }

        return reply.code(500).send({
          error: 'Internal Server Error',
          message: error.message,
          statusCode: 500
        });
      }

      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'An unknown error occurred',
        statusCode: 500
      });
    }
  }

  // GET /users - List users
  async listUsers(
    request: FastifyRequest<{ Querystring: UserQuery }>,
    reply: FastifyReply
  ): Promise<FastifyReply> {
    try {
      // Validate and parse query parameters
      const validatedQuery = UserQuerySchema.parse(request.query);

      const result = await this.userService.listUsers(validatedQuery, studioOf(request));

      return reply.code(200).send({
        data: result.users,
        meta: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages
        }
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        if ((error as { name?: string }).name === 'ZodError') {
          return reply.code(400).send({
            error: 'Validation Error',
            message: 'Invalid query parameters',
            details: (error as { issues?: unknown }).issues,
            statusCode: 400
          });
        }

        return reply.code(500).send({
          error: 'Internal Server Error',
          message: error.message,
          statusCode: 500
        });
      }

      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'An unknown error occurred',
        statusCode: 500
      });
    }
  }

  // GET /users/:userId - Get user by ID
  async getUser(
    request: FastifyRequest<{ Params: UserParams }>,
    reply: FastifyReply
  ): Promise<FastifyReply> {
    try {
      const { userId } = request.params;
      const user = await this.userService.getUser(userId, studioOf(request));

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'User not found',
          statusCode: 404
        });
      }

      return reply.code(200).send({
        data: user
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        return reply.code(500).send({
          error: 'Internal Server Error',
          message: error.message,
          statusCode: 500
        });
      }

      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'An unknown error occurred',
        statusCode: 500
      });
    }
  }

  // PATCH /users/:userId - Update user
  async updateUser(
    request: FastifyRequest<{ Params: UserParams; Body: UpdateUserRequest }>,
    reply: FastifyReply
  ): Promise<FastifyReply> {
    try {
      const { userId } = request.params;
      const validatedData = UpdateUserRequestSchema.parse(request.body);

      const user = await this.userService.updateUser(userId, validatedData, studioOf(request));

      return reply.code(200).send({
        data: user,
        message: 'User updated successfully'
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        if (error.message === 'User not found') {
          return reply.code(404).send({
            error: 'Not Found',
            message: error.message,
            statusCode: 404
          });
        }

        if (error instanceof ZodError) {
          return reply.code(400).send({
            error: 'Validation Error',
            message: 'Invalid request data',
            details: error.issues,
            statusCode: 400
          });
        }

        return reply.code(500).send({
          error: 'Internal Server Error',
          message: error.message,
          statusCode: 500
        });
      }

      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'An unknown error occurred',
        statusCode: 500
      });
    }
  }

  // DELETE /users/:userId - Deactivate user
  async deactivateUser(
    request: FastifyRequest<{ Params: UserParams }>,
    reply: FastifyReply
  ): Promise<FastifyReply> {
    try {
      const { userId } = request.params;
      const user = await this.userService.deactivateUser(userId, studioOf(request));

      return reply.code(200).send({
        data: user,
        message: 'User deactivated successfully'
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        if (error.message === 'User not found') {
          return reply.code(404).send({
            error: 'Not Found',
            message: error.message,
            statusCode: 404
          });
        }

        return reply.code(500).send({
          error: 'Internal Server Error',
          message: error.message,
          statusCode: 500
        });
      }

      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'An unknown error occurred',
        statusCode: 500
      });
    }
  }
}