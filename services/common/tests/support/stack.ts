import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Kafka, type Admin, type Consumer } from 'kafkajs';
import mongoose from 'mongoose';
import { expect, vi } from 'vitest';

const MONGO_URI = process.env.E2E_MONGO_URI ??
  'mongodb://admin:admin_password@localhost:27017/tempsdarret-e2e?authSource=admin';
const KAFKA_BROKERS = process.env.E2E_KAFKA_BROKERS ?? 'localhost:9093';
const TOPICS = ['shoots', 'users', 'files', 'invitations', 'notifications', 'magic-links', 'portfolio', 'archives', 'sessions', 'galleries', 'portfolios'];
export const SERVICES_DIR = path.resolve(__dirname, '../../..');
export const PORTS = { user: 4102, invitation: 4103, portfolio: 4104, shoot: 4105, file: 4106, notification: 4107 };
const ALL = Object.keys(PORTS) as Service[];

export const APP_BASE_URL = 'https://gallery.example.com';
export const STUDIO = 'studio@example.com';
export const sharp = createRequire(path.join(SERVICES_DIR, 'file-service/package.json'))('sharp');

export type Service = keyof typeof PORTS;
export type Json = Record<string, any>;

export const groupOf = (service: Service): string => `${service}-service`;

/**
 * All six services, each started with its own `npm start` and its own database,
 * on a real Kafka and MongoDB. Tests use only their HTTP API, and can stop and
 * start a service as a crash would.
 */
export class Stack {
  /** What the services said to each other, and so what a person was emailed. */
  readonly events: Json[] = [];
  readonly logs: Partial<Record<Service, string>> = {};
  storage = '';
  readonly run = Date.now();
  private readonly processes = new Map<Service, ChildProcess>();
  private readonly kafka = new Kafka({ clientId: 'e2e', brokers: KAFKA_BROKERS.split(','), logLevel: 1 });
  private readonly admin: Admin = this.kafka.admin();
  private collector?: Consumer;

  /** @param settings more environment variables for the services */
  constructor(private readonly settings: Record<string, string> = {}) {}

  async start(): Promise<void> {
    this.storage = await mkdtemp(path.join(tmpdir(), 'e2e-storage-'));
    await this.admin.connect();
    await this.admin.createTopics({
      waitForLeaders: true,
      topics: TOPICS.map((topic) => ({ topic, numPartitions: 1, replicationFactor: 1 }))
    });

    this.collector = this.kafka.consumer({ groupId: `e2e-${this.run}` });
    await this.collector.connect();
    await this.collector.subscribe({ topics: ['invitations', 'magic-links', 'notifications', 'archives'], fromBeginning: false });
    await this.collector.run({
      eachMessage: async ({ message }) => { this.events.push(JSON.parse(String(message.value))); }
    });
    await this.boot(...ALL);
  }

  async stop(): Promise<void> {
    await this.halt('SIGTERM', ...ALL);
    await this.collector?.disconnect();
    await this.admin.disconnect();
    for (const service of ALL) {
      const connection = await mongoose.createConnection(this.databaseFor(service)).asPromise();
      await connection.dropDatabase();
      await connection.close();
    }
    if (this.storage) { await rm(this.storage, { recursive: true, force: true }); }
  }

  /** Starts services and waits until they answer and read their events. */
  async boot(...services: Service[]): Promise<void> {
    services.forEach((service) => this.spawn(service));
    try {
      await vi.waitFor(async () => {
        for (const service of services) {
          expect((await this.call(service, 'GET', '/health')).status, service).toBe(200);
        }
        const { groups } = await this.admin.describeGroups(services.map(groupOf));
        expect(groups.filter((group) => group.state !== 'Stable').map((group) => group.groupId)).toEqual([]);
      }, { timeout: 60000, interval: 500 });
    } catch (error) {
      this.printLogs();
      throw error;
    }
  }

  /** Stops services: SIGTERM as a normal restart does, SIGKILL as a power cut does. */
  async halt(signal: 'SIGTERM' | 'SIGKILL', ...services: Service[]): Promise<void> {
    await Promise.all(services.map(async (service) => {
      const child = this.processes.get(service);
      this.processes.delete(service);
      if (child?.pid === undefined || child.exitCode !== null) { return; }
      const exited = new Promise((resolve) => child.once('exit', resolve));
      process.kill(-child.pid, signal);
      await exited;
    }));
  }

  /** Makes a stopped service read every event again, as Kafka does when it was away for a week. */
  async forgetProgress(service: Service): Promise<void> {
    await this.eventually(async () => {
      const { groups } = await this.admin.describeGroups([groupOf(service)]);
      expect(groups[0]?.state).toBe('Empty');
    }, 60000);
    await this.admin.deleteGroups([groupOf(service)]);
  }

  printLogs = (): void => {
    for (const [service, log] of Object.entries(this.logs)) {
      console.error(`--- ${service}\n${log.slice(-1500)}`);
    }
  };

  async call(
    service: Service, method: string, url: string, token?: string, body?: Json | FormData
  ): Promise<Response> {
    return fetch(`http://localhost:${PORTS[service]}${url}`, {
      method,
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        ...(body && !(body instanceof FormData) && { 'content-type': 'application/json' })
      },
      ...(body && { body: body instanceof FormData ? body : JSON.stringify(body) })
    });
  }

  async eventually<T>(check: () => T | Promise<T>, timeout = 20000): Promise<T> {
    return vi.waitFor(check, { timeout, interval: 200 });
  }

  /** The emails of one kind sent to someone, by the event behind them. */
  emailsTo(to: string, eventType: string): Json[] {
    return this.events.filter((event) => event.eventType === eventType &&
      (event.clientEmail ?? event.guestEmail ?? event.email) === to);
  }

  /** Waits for the event behind an email and returns the address its link opens. */
  async emailedPath(eventType: string, field: string, to: string): Promise<string> {
    return `/auth/magic-link/${await this.emailedToken(eventType, field, to)}`;
  }

  /** Waits for the event behind an email and returns the token in its link. */
  async emailedToken(eventType: string, field: string, to: string): Promise<string> {
    return this.eventually(() => {
      const event = this.emailsTo(to, eventType)[0];
      expect(event, `${eventType} for ${to}`).toBeDefined();
      return String(event?.[field]).split('/').pop() ?? '';
    });
  }

  async signIn(token: string): Promise<Json> {
    const res = await this.call('invitation', 'GET', `/magic-link/${token}`);
    expect(res.status).toBe(200);
    return (await res.json() as Json).data;
  }

  async signInStudio(): Promise<Json> {
    expect((await this.call('invitation', 'POST', '/magic-link', undefined, { email: STUDIO })).status).toBe(202);
    return this.signIn(await this.emailedToken('magic.link.requested', 'magicLinkUrl', STUDIO));
  }

  /** An upload as the studio page sends it: one request, small photos. */
  async photos(shootId: string, ...names: string[]): Promise<FormData> {
    const form = new FormData();
    form.append('shootId', shootId);
    for (const [index, name] of names.entries()) {
      const jpeg: Buffer = await sharp({
        create: { width: index === 0 ? 3000 : 1000, height: 800, channels: 3, background: '#a0522d' }
      }).jpeg().toBuffer();
      form.append('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), name);
    }
    return form;
  }

  private databaseFor(service: Service): string {
    const uri = new URL(MONGO_URI);
    uri.pathname = `/e2e-${this.run}-${service}`;
    return uri.toString();
  }

  private spawn(service: Service): void {
    const child = spawn('npm', ['start'], {
      cwd: path.join(SERVICES_DIR, groupOf(service)),
      detached: true, // so the whole process group can be stopped
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: String(PORTS[service]),
        MONGO_URI: this.databaseFor(service),
        KAFKA_BROKERS,
        APP_BASE_URL,
        STORAGE_PATH: this.storage,
        JWT_SECRET: `e2e-${this.run}`,
        STUDIO_EMAILS: STUDIO,
        RESEND_API_KEY: '', // email dry run
        ...this.settings
      }
    });
    const keep = (chunk: Buffer): void => { this.logs[service] = (this.logs[service] ?? '') + chunk.toString(); };
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);
    this.processes.set(service, child);
  }
}
