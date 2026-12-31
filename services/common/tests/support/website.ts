import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { expect, vi } from 'vitest';
import { groupOf, PORTS, SERVICES_DIR, type Service } from './stack';

const ROOT = path.resolve(SERVICES_DIR, '..');
const GATEWAY = 'http://localhost:18000';
export const WEBSITE = 'http://localhost:14173';

/** The built website behind the real gateway settings, seen through a real browser. */
export class Website {
  private readonly container = `e2e-kong-${Date.now()}`;
  private readonly folder = mkdtempSync(path.join(tmpdir(), 'e2e-kong-'));
  private server?: ChildProcess;
  private browser?: Browser;

  async start(): Promise<void> {
    this.startGateway();
    const env = { ...process.env, NODE_ENV: 'production', API_BASE_URL: GATEWAY };
    const cwd = path.join(ROOT, 'frontend');
    execFileSync('pnpm', ['run', 'build'], { cwd, env, stdio: 'pipe' });
    this.server = spawn('pnpm', ['exec', 'vite', 'preview', '--port', new URL(WEBSITE).port, '--strictPort'], {
      cwd, env, detached: true, stdio: 'ignore'
    });
    await vi.waitFor(async () => {
      expect((await fetch(`${WEBSITE}/fr`)).status).toBe(200);
      expect((await fetch(`${WEBSITE}/api/v1/stories`)).status).toBe(200);
    }, { timeout: 60000, interval: 500 });
    this.browser = await chromium.launch();
  }

  async stop(): Promise<void> {
    await this.browser?.close();
    if (this.server?.pid !== undefined) { process.kill(-this.server.pid, 'SIGTERM'); }
    execFileSync('docker', ['rm', '-f', this.container], { stdio: 'ignore' });
    rmSync(this.folder, { recursive: true, force: true });
  }

  /** Someone else's device: no cookies in common with the others. Says yes to every question. */
  async device(options: BrowserContextOptions = {}): Promise<Page> {
    if (!this.browser) { throw new Error('Not started'); }
    const context = await this.browser.newContext({ baseURL: WEBSITE, locale: 'fr-CH', ...options });
    context.setDefaultTimeout(20000);
    const page = await context.newPage();
    page.on('dialog', (dialog) => { void dialog.accept(); });
    return page;
  }

  // The settings used online, except for where the services are
  private startGateway(): void {
    let settings = readFileSync(path.join(ROOT, 'infrastructure/kong/kong.yml'), 'utf8');
    for (const [service, port] of Object.entries(PORTS)) {
      settings = settings.replace(new RegExp(`http://${groupOf(service as Service)}:\\d+`, 'g'), `http://127.0.0.1:${port}`);
    }
    writeFileSync(path.join(this.folder, 'kong.yml'), settings, { mode: 0o644 });
    execFileSync('docker', [
      'run', '-d', '--name', this.container, '--network', 'host', '-v', `${this.folder}/kong.yml:/kong.yml:ro`,
      '-e', 'KONG_DATABASE=off', '-e', 'KONG_DECLARATIVE_CONFIG=/kong.yml',
      '-e', `KONG_PROXY_LISTEN=127.0.0.1:${new URL(GATEWAY).port}`, '-e', 'KONG_ADMIN_LISTEN=off',
      'kong:3.7'
    ], { stdio: 'pipe' });
  }
}
