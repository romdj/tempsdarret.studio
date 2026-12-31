import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MailServer } from '../support/mail';
import { APP_BASE_URL, Stack, STUDIO, type Json } from '../support/stack';

/** E2E, emails as the provider receives them, and what happens when it refuses. */
describe('E2E: emails', () => {
  const mail = new MailServer();
  let stack: Stack;
  let studio: string;

  const createShoot = async (clientEmail: string): Promise<string> => {
    const res = await stack.call('shoot', 'POST', '/shoots', studio, { title: 'Emma & Louis', clientEmail, photographerId: 'romain' });
    expect(res.status).toBe(201);
    return (await res.json() as Json).data.id;
  };
  const listed = async (shootId: string): Promise<Json[]> =>
    (await (await stack.call('notification', 'GET', `/emails?shootId=${shootId}`, studio)).json() as Json).data;

  beforeAll(async () => {
    stack = new Stack(await mail.start());
    await stack.start();
    studio = (await stack.signInStudio()).accessToken;
  }, 90000);
  afterAll(async () => {
    await stack.stop();
    await mail.stop();
  }, 60000);
  beforeEach(({ onTestFailed }) => { onTestFailed(stack.printLogs); });

  it('sends the client a link that opens their space', async () => {
    const client = `emma+${stack.run}@example.com`;
    const shootId = await createShoot(client);
    const email = await stack.eventually(() => {
      const [first] = mail.to(client);
      if (!first) { throw new Error('No email yet'); }
      return first;
    });
    expect(email.subject).toContain('Emma & Louis');
    expect(email.html).toContain('Emma &amp; Louis');
    for (const content of [email.html, email.text]) {
      const link = new RegExp(`${APP_BASE_URL}/auth/magic-link/(\\w+)`).exec(content);
      expect(link).not.toBeNull();
    }
    const token = /magic-link\/(\w+)/.exec(email.text)?.[1] ?? '';
    expect((await stack.signIn(token)).accessToken).toBeTruthy();
    await stack.eventually(async () => expect((await listed(shootId))[0]?.status).toBe('sent'));
  });

  it('lets the photographer answer a visitor directly', async () => {
    const res = await stack.call('notification', 'POST', '/contact', undefined, {
      name: 'Zoé', email: 'zoe@example.com', message: 'Êtes-vous libre en juin ?'
    });
    expect(res.status).toBe(202);
    await stack.eventually(() => {
      const email = mail.to(STUDIO).find(({ text }) => text.includes('Êtes-vous libre en juin ?'));
      expect([email?.reply_to].flat()).toEqual(['zoe@example.com']);
    });
  });

  it('sends each email once after an outage and a lost answer', async () => {
    const [unlucky, waiting] = [`unlucky+${stack.run}@example.com`, `waiting+${stack.run}@example.com`];
    mail.losesAnswers = true;
    const unluckyShoot = await createShoot(unlucky);
    await stack.eventually(() => expect(mail.to(unlucky)).toHaveLength(1));
    await stack.eventually(async () => expect((await listed(unluckyShoot))[0]).toMatchObject({ status: 'pending', attempts: 1 }));
    mail.losesAnswers = false;

    mail.refusal = { statusCode: 503, name: 'internal_server_error', message: 'Down' };
    const waitingShoot = await createShoot(waiting);
    await stack.eventually(async () => expect((await listed(waitingShoot))[0]).toMatchObject({ status: 'pending', attempts: 1 }));
    expect(mail.to(waiting)).toHaveLength(0);
    await stack.halt('SIGKILL', 'notification'); // Waiting emails outlive the service
    mail.refusal = undefined;
    await stack.boot('notification');

    await stack.eventually(async () => {
      for (const shootId of [unluckyShoot, waitingShoot]) {
        expect((await listed(shootId))[0]).toMatchObject({ status: 'sent', attempts: 2 });
      }
    }, 90000);
    expect(mail.to(unlucky)).toHaveLength(1);
    expect(mail.to(waiting)).toHaveLength(1);
  }, 180000);

  it('shows an email that was refused, and sends it again on request', async () => {
    const client = `refused+${stack.run}@example.com`;
    mail.refusal = { statusCode: 422, name: 'invalid_parameter', message: 'Invalid `to` field' };
    const shootId = await createShoot(client);
    const failed = await stack.eventually(async () => {
      const [email] = await listed(shootId);
      expect(email).toMatchObject({ status: 'failed' });
      return email;
    });
    mail.refusal = undefined;
    expect((await stack.call('notification', 'POST', `/emails/${failed?.id}/retry`, studio)).status).toBeLessThan(300);
    await stack.eventually(() => expect(mail.to(client)).toHaveLength(1));
  });
});
