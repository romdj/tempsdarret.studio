import type { FastifyReply, FastifyRequest } from 'fastify';

export function downloadRange(
  headers: FastifyRequest['headers'], reply: FastifyReply, size: number, etag: string
): { start: number; end: number } | undefined | null {
  reply.header('ETag', etag);
  reply.header('Accept-Ranges', 'bytes');
  const match = /^bytes=(\d*)-(\d*)$/i.exec(headers.range ?? '');
  if (!match || (!match[1] && !match[2]) ||
      (headers['if-range'] !== undefined && headers['if-range'] !== etag)) {
    reply.code(200).header('Content-Length', String(size));
    return undefined;
  }

  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start > end) {
    reply.code(416).header('Content-Range', `bytes */${size}`);
    return null;
  }
  reply.code(206).header('Content-Range', `bytes ${start}-${end}/${size}`);
  reply.header('Content-Length', String(end - start + 1));
  return { start, end };
}

export function disposition(filename: string): string {
  const fallback = filename.replace(/[^a-zA-Z0-9 ._-]/g, '_');
  const attachment = `attachment; filename="${fallback}"`;
  if (fallback === filename) {return attachment;}
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  return `${attachment}; filename*=UTF-8''${encoded}`;
}
