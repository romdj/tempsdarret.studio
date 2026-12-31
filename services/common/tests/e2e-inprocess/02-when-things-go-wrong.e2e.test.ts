import { readdir } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Stack, type Json } from '../support/stack';

/** E2E, the same services when one of them stops, or someone makes a mistake. */
describe('E2E: when things go wrong', () => {
  const stack = new Stack();
  const { events } = stack;
  let studio: string;
  let client: string;
  let shootId: string;
  let count = 0;

  const asStudio = async (method: string, url: string, body?: Json): Promise<Response> =>
    stack.call('shoot', method, url, studio, body);
  const createShoot = async (): Promise<string> => {
    const res = await asStudio('POST', '/shoots', { title: 'Emma & Louis', clientEmail: client, photographerId: 'romain' });
    expect(res.status).toBe(201);
    return (await res.json() as Json).data.id;
  };
  const upload = async (...names: string[]): Promise<Json[]> => {
    const res = await stack.eventually(async () => {
      const answer = await stack.call('file', 'POST', '/files', studio, await stack.photos(shootId, ...names));
      expect(answer.status).toBe(201); // 404 until file-service has heard of the shoot
      return answer;
    });
    return (await res.json() as Json).data;
  };
  const gallery = async (token: string): Promise<Response> => stack.call('shoot', 'GET', `/shoots/${shootId}/gallery`, token);
  const photosSeenBy = async (token: string): Promise<string[]> =>
    (await (await gallery(token)).json() as Json).data.photos.map((photo: Json) => photo.filename);
  const deliver = async (): Promise<Response> => asStudio('PATCH', `/shoots/${shootId}`, { status: 'delivered' });
  const filesOnDisk = async (): Promise<string[]> =>
    (await readdir(stack.storage, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile()).map((entry) => entry.name);
  /** Lets everything that was already said be handled, before checking that nothing more happens. */
  const settle = async (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 3000); });

  beforeAll(async () => {
    await stack.start();
    studio = (await stack.signInStudio()).accessToken;
  }, 90000);
  afterAll(async () => stack.stop(), 60000);
  beforeEach(async ({ onTestFailed }) => {
    onTestFailed(stack.printLogs);
    client = `emma-${++count}+${stack.run}@example.com`;
  });

  it('invites the client once when the services behind it were off', async () => {
    await stack.halt('SIGKILL', 'user', 'invitation', 'notification');
    shootId = await createShoot();
    await stack.boot('user', 'invitation', 'notification');
    await stack.eventually(() => {
      expect(stack.emailsTo(client, 'invitation.sent')).toHaveLength(1);
    });
    await settle();
    expect(stack.emailsTo(client, 'invitation.created')).toHaveLength(1);
    expect(stack.emailsTo(client, 'invitation.sent')).toHaveLength(1);
  }, 120000);

  it('announces a delivery once, through a double click and a power cut', async () => {
    shootId = await createShoot();
    await upload('DSC_1.jpg');
    await stack.eventually(async () => expect(await photosSeenBy(studio)).toEqual(['DSC_1.jpg']));
    const [answer] = await Promise.all([deliver(), deliver()]);
    expect(answer.status).toBe(200);
    await stack.halt('SIGKILL', 'shoot', 'invitation');
    await stack.boot('shoot', 'invitation');
    const token = await stack.emailedToken('gallery.ready', 'galleryUrl', client);
    await settle();
    expect(stack.emailsTo(client, 'gallery.ready')).toHaveLength(1);
    expect(await photosSeenBy((await stack.signIn(token)).accessToken)).toEqual(['DSC_1.jpg']);
  }, 120000);

  it('sends no old email again after a long stop', async () => {
    shootId = await createShoot();
    const token = await stack.emailedToken('invitation.created', 'magicLinkUrl', client);
    await stack.eventually(() => expect(stack.emailsTo(client, 'invitation.sent')).toHaveLength(1));
    await settle();
    // The topics may also hold events of other runs, which these services never saw
    const sent = (): string[] => events
      .filter((event) => JSON.stringify(event).includes(`+${stack.run}@`))
      .map((event) => String(event.eventType));
    const before = sent();

    await stack.halt('SIGTERM', 'user', 'invitation', 'notification');
    for (const service of ['user', 'invitation', 'notification'] as const) {
      await stack.forgetProgress(service);
    }
    await stack.boot('user', 'invitation', 'notification');
    await settle();

    expect(sent()).toEqual(before);
    // The link the client already has still works
    expect((await stack.signIn(token)).shootIds).toEqual([shootId]);
  }, 180000);

  it('keeps every photo when the service stops during an upload', async () => {
    shootId = await createShoot();
    await upload('DSC_1.jpg');
    const interrupted = stack.call(
      'file', 'POST', '/files', studio, await stack.photos(shootId, 'DSC_2.jpg', 'DSC_3.jpg')
    ).then(() => 'sent', () => 'failed');
    await stack.halt('SIGKILL', 'file');
    await interrupted;
    await stack.boot('file');

    // The page sends what is not in the list
    const listed = async (): Promise<string[]> => {
      const res = await stack.call('file', 'GET', `/files?shootId=${shootId}&limit=100`, studio);
      return (await res.json() as Json).data.map((file: Json) => file.filename).sort();
    };
    const known = await listed();
    const rest = ['DSC_1.jpg', 'DSC_2.jpg', 'DSC_3.jpg'].filter((name) => !known.includes(name));
    if (rest.length > 0) { await upload(...rest); }
    expect(await listed()).toEqual(['DSC_1.jpg', 'DSC_2.jpg', 'DSC_3.jpg']);
    await stack.eventually(async () => {
      expect(await photosSeenBy(studio)).toEqual(['DSC_1.jpg', 'DSC_2.jpg', 'DSC_3.jpg']);
    });
  }, 120000);

  it('takes the photos back from a mistyped address, on the device already signed in', async () => {
    const wrong = client;
    const right = `right-${count}+${stack.run}@example.com`;
    shootId = await createShoot();
    const [photo] = await upload('DSC_1.jpg');
    await stack.eventually(async () => expect(await photosSeenBy(studio)).toHaveLength(1));
    await deliver();
    const stranger = (await stack.signIn(await stack.emailedToken('gallery.ready', 'galleryUrl', wrong))).accessToken;
    expect((await gallery(stranger)).status).toBe(200);
    const zip = await stack.call('file', 'POST', '/files/archives', stranger, { shootId, type: 'jpeg' });
    const { id: zipId } = (await zip.json() as Json).data;

    const corrected = await asStudio('PATCH', `/shoots/${shootId}`, { clientEmail: right });
    expect(corrected.status).toBe(200);

    const theirs = [
      ['shoot', `/shoots/${shootId}/gallery`], ['shoot', '/shoots'],
      ['file', `/files/${photo.id}/download`], ['file', `/files/archives/${zipId}/download`]
    ] as const;
    await stack.eventually(async () => {
      for (const [service, url] of theirs) {
        expect((await stack.call(service, 'GET', url, stranger)).status, url).toBe(401);
      }
    });
    const owner = (await stack.signIn(await stack.emailedToken('gallery.ready', 'galleryUrl', right))).accessToken;
    expect(await photosSeenBy(owner)).toEqual(['DSC_1.jpg']);
  }, 60000);

  it('takes a deleted photo out of the gallery, the ZIPs and the disk', async () => {
    shootId = await createShoot();
    const [first] = await upload('DSC_1.jpg', 'DSC_2.jpg');
    await stack.eventually(async () => expect(await photosSeenBy(studio)).toHaveLength(2));
    const asked = await stack.call('file', 'POST', '/files/archives', studio, { shootId, type: 'jpeg' });
    const { id } = (await asked.json() as Json).data;
    const zip = async (): Promise<number> => (await stack.call('file', 'GET', `/files/archives/${id}/download`, studio)).status;
    await stack.eventually(async () => expect(await zip()).toBe(200));

    expect((await stack.call('file', 'DELETE', `/files/${first.id}`, studio)).status).toBe(200);

    expect(await zip()).toBe(404);
    expect((await filesOnDisk()).filter((name) => name.includes(first.id))).toEqual([]);
    await stack.eventually(async () => expect(await photosSeenBy(studio)).toEqual(['DSC_2.jpg']));
  }, 60000);

  it('finishes deleting a shoot after a power cut', async () => {
    shootId = await createShoot();
    const files = await upload('DSC_1.jpg', 'DSC_2.jpg');
    const ids = files.map((file) => String(file.id));
    const left = async (): Promise<string[]> => (await filesOnDisk()).filter((name) => ids.some((id) => name.includes(id)));
    expect(await left()).not.toEqual([]);

    await stack.halt('SIGKILL', 'file');
    expect((await asStudio('DELETE', `/shoots/${shootId}`)).status).toBe(200);
    expect(await left()).not.toEqual([]);
    await stack.boot('file');

    await stack.eventually(async () => expect(await left()).toEqual([]));
    expect((await stack.call('file', 'GET', `/files/${ids[0]}`, studio)).status).toBe(404);
  }, 120000);
});
