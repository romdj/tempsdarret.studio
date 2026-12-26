import { FastifyRequest } from 'fastify';
import type { MultipartFile, MultipartValue } from '@fastify/multipart';
import type { FileUploadMultipart } from './FileHandlers.js';

type MultipartField = MultipartFile | MultipartValue;

const toList = (field: MultipartField | MultipartField[] | undefined): MultipartField[] =>
  field === undefined ? [] : [field].flat();

const values = (field: MultipartField | MultipartField[] | undefined): string[] =>
  toList(field).flatMap((part) => (part.type === 'field' ? [String(part.value)] : []));

/**
 * Pre-handler for uploads: turns the multipart form a browser sends into the
 * `{ file, shootId, tags }` body the upload handler works with. Non-multipart
 * requests are left untouched and rejected by the handler.
 */
export async function parseMultipartBody(request: FastifyRequest): Promise<void> {
  if (!request.isMultipart()) {
    return;
  }

  const form = request.body as Record<string, MultipartField | MultipartField[] | undefined>;
  const file = toList(form['file']).find((part) => part.type === 'file');
  const body: Partial<FileUploadMultipart> = {
    shootId: values(form['shootId'])[0],
    tags: values(form['tags'])
  };
  if (file) {
    body.file = {
      data: await file.toBuffer(),
      filename: file.filename,
      mimetype: file.mimetype
    };
  }
  request.body = body;
}
