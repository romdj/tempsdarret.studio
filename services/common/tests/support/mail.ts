import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Mail {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string | string[];
}

/** Stands in for Resend, the email provider: the real client sends, and nobody receives. */
export class MailServer {
  readonly received: Mail[] = [];
  /** What to answer instead of accepting, as Resend words it. */
  refusal?: { statusCode: number; name: string; message: string };
  /** Accepts the email but never says so, as when the connection drops. */
  losesAnswers = false;
  attempts = 0;
  private readonly accepted = new Map<string, string>();
  private readonly server: Server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      this.attempts++;
      const answer = (status: number, content: object): void => {
        response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(content));
      };
      if (this.refusal) { answer(this.refusal.statusCode, this.refusal); return; }
      // Resend answers a repeated key with the email it already has
      const key = String(request.headers['idempotency-key']);
      if (!this.accepted.has(key)) {
        this.accepted.set(key, `mail-${this.accepted.size + 1}`);
        this.received.push(JSON.parse(body) as Mail);
      }
      if (this.losesAnswers) { request.socket.destroy(); return; }
      answer(200, { id: this.accepted.get(key) });
    });
  });

  /** Returns the settings that make notification-service send here. */
  async start(): Promise<Record<string, string>> {
    await new Promise<void>((resolve) => { this.server.listen(0, '127.0.0.1', resolve); });
    const { port } = this.server.address() as AddressInfo;
    return { RESEND_API_KEY: 're_test', RESEND_BASE_URL: `http://127.0.0.1:${port}` };
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => { this.server.close(resolve); this.server.closeAllConnections(); });
  }

  to(address: string): Mail[] {
    return this.received.filter((mail) => mail.to.includes(address));
  }
}
