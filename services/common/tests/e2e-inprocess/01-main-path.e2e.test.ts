import { readdir } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APP_BASE_URL, sharp, Stack, STUDIO, type Json, type Service } from '../support/stack';

/**
 * E2E, the main path: from creating a shoot to the client downloading photos.
 *
 * The links a person would find in their mailbox are read from the events that
 * trigger the emails. The ZIP link is built during rendering, so we read it
 * from the dry-run email instead.
 */
describe('E2E: shoot → email → gallery → favourite → download', () => {
  const stack = new Stack();
  const { events, logs, run: RUN } = stack;
  const call = stack.call.bind(stack);
  const eventually = stack.eventually.bind(stack);
  const emailedToken = stack.emailedToken.bind(stack);
  const signIn = stack.signIn.bind(stack);

  beforeAll(async () => stack.start(), 90000);
  afterAll(async () => stack.stop(), 60000);

  it('takes a client from the invitation to their downloaded photos', async ({ onTestFailed }) => {
    onTestFailed(stack.printLogs);
    const emma = `emma+${RUN}@example.com`;

    // The photographer signs in by email
    const studio = await stack.signInStudio();
    expect(studio.role).toBe('photographer');

    // They create a shoot, and the client is invited
    const created = await call('shoot', 'POST', '/shoots', studio.accessToken, {
      title: 'Emma & Louis', clientEmail: emma, photographerId: 'romain'
    });
    expect(created.status).toBe(201);
    const shootId: string = (await created.json() as Json).data.id;

    const invited = await signIn(await emailedToken('invitation.created', 'magicLinkUrl', emma));
    expect(invited).toMatchObject({ role: 'client', shootIds: [shootId] });
    await eventually(() => {
      expect(events).toContainEqual(expect.objectContaining({
        eventType: 'invitation.sent', email: emma, status: 'simulated' // no email provider here
      }));
    });
    await eventually(async () => {
      const emails = await call('notification', 'GET', `/emails?shootId=${shootId}`, studio.accessToken);
      expect((await emails.json() as Json).data).toMatchObject([{ recipient: emma, status: 'simulated' }]);
    });

    // Two photos are uploaded; the client sees nothing yet
    const form = await stack.photos(shootId, 'DSC_10.jpg', 'DSC_9.jpg');
    const uploaded = await call('file', 'POST', '/files', studio.accessToken, form);
    expect(uploaded.status).toBe(201);
    expect(await uploaded.json()).toMatchObject({
      success: true, data: [{ filename: 'DSC_10.jpg' }, { filename: 'DSC_9.jpg' }]
    });
    await eventually(async () => {
      const preview = await call('shoot', 'GET', `/shoots/${shootId}/gallery`, studio.accessToken);
      expect((await preview.json() as Json).data.photos).toHaveLength(2);
    });
    expect((await call('shoot', 'GET', `/shoots/${shootId}/gallery`, invited.accessToken)).status).toBe(404);
    expect((await call('file', 'GET', `/files?shootId=${shootId}`, invited.accessToken)).status).toBe(403);

    // Delivering opens the gallery and emails a fresh link
    const delivered = await call('shoot', 'PATCH', `/shoots/${shootId}`, studio.accessToken, { status: 'delivered' });
    expect(delivered.status).toBe(200);
    const client = await signIn(await emailedToken('gallery.ready', 'galleryUrl', emma));

    const gallery = await call('shoot', 'GET', `/shoots/${shootId}/gallery`, client.accessToken);
    const { photos } = (await gallery.json() as Json).data;
    expect(photos.map((photo: Json) => [photo.filename, photo.width])).toEqual([
      ['DSC_9.jpg', 1000], ['DSC_10.jpg', 2400]
    ]);

    // They view a photo, keep it, and download everything
    const thumb = await eventually(async () => {
      const res = await call('file', 'GET', `/files/${photos[1].id}/download?resolution=thumb`, client.accessToken);
      expect(res.status).toBe(200);
      return Buffer.from(await res.arrayBuffer());
    });
    expect((await sharp(thumb).metadata()).width).toBe(400);

    const kept = await call('shoot', 'PUT', `/shoots/${shootId}/favourites/${photos[0].id}`, client.accessToken);
    expect(kept.status).toBe(200);
    const seenByStudio = await call('shoot', 'GET', `/shoots/${shootId}/gallery`, studio.accessToken);
    expect((await seenByStudio.json() as Json).data.photos.map((p: Json) => p.isFavourite)).toEqual([true, false]);

    const archive = await call('file', 'POST', '/files/archives', client.accessToken, { shootId, type: 'jpeg' });
    const { id } = (await archive.json() as Json).data;
    await eventually(() => {
      expect(events).toContainEqual(expect.objectContaining({
        eventType: 'archive.ready',
        data: expect.objectContaining({ archiveId: id, shootId, requestedBy: [emma] })
      }));
      const url = `${APP_BASE_URL}/galleries/${encodeURIComponent(shootId)}?zip=${encodeURIComponent(id)}`;
      expect(logs.notification).toContain(`Would send archive-ready email to ${emma}`);
      expect(logs.notification).toContain(url);
    });
    const zip = await eventually(async () => {
      const res = await call('file', 'GET', `/files/archives/${id}/download`, client.accessToken);
      expect(res.status).toBe(200);
      return Buffer.from(await res.arrayBuffer());
    });
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    expect(zip.includes('DSC_9.jpg') && zip.includes('DSC_10.jpg')).toBe(true);

    // They share the gallery with a guest, who sees photos but gets no originals
    const aunt = `aunt+${RUN}@example.com`;
    const shared = await call('invitation', 'POST', '/invitations/guests', client.accessToken, { shootId, email: aunt });
    expect(shared.status).toBe(201);
    const guest = await signIn(await emailedToken('guest.invited', 'magicLinkUrl', aunt));
    expect(guest).toMatchObject({ shootIds: [], guestShootIds: [shootId] });
    const photo = `/files/${photos[0].id}/download`;
    const asGuest = async (service: Service, url: string): Promise<number> =>
      (await call(service, 'GET', url, guest.accessToken)).status;
    await eventually(async () => {
      expect(await asGuest('shoot', `/shoots/${shootId}/gallery`)).toBe(200);
      expect(await asGuest('file', `${photo}?resolution=high`)).toBe(200);
    });
    expect(await asGuest('file', photo)).toBe(404);

    // Removing the guest works at once, although they are still signed in
    const { id: guestId } = (await shared.json() as Json).data;
    expect((await call('invitation', 'DELETE', `/invitations/guests/${guestId}`, client.accessToken)).status).toBe(204);
    await eventually(async () => {
      expect(await asGuest('shoot', `/shoots/${shootId}/gallery`)).toBe(404);
      expect(await asGuest('file', `${photo}?resolution=high`)).toBe(404);
    });

    // Someone else cannot see any of it
    const other = `noah+${RUN}@example.com`;
    await call('shoot', 'POST', '/shoots', studio.accessToken, {
      title: 'Noah', clientEmail: other, photographerId: 'romain', language: 'en'
    });
    await emailedToken('invitation.created', 'magicLinkUrl', other);
    const languageOf = (to: string): string[] => [...new Set(events
      .map((e) => e.data ?? e)
      .filter((e) => [e.clientEmail, e.guestEmail, ...(e.requestedBy ?? [])].includes(to) && e.eventType !== 'guest.removed' && 'language' in e)
      .map((e) => e.language as string))];
    expect(languageOf(emma)).toEqual(['fr']);
    expect(languageOf(aunt)).toEqual(['fr']);
    expect(languageOf(other)).toEqual(['en']);
    const stranger = await signIn(await emailedToken('invitation.created', 'magicLinkUrl', other));
    expect((await call('shoot', 'GET', `/shoots/${shootId}/gallery`, stranger.accessToken)).status).toBe(404);
    expect((await call('file', 'GET', `/files/${photos[0].id}/download`, stranger.accessToken)).status).toBe(404);

    // With her consent, one of the two photos goes on the public site
    const category = await call('portfolio', 'POST', '/portfolios', studio.accessToken, {
      photographerId: 'romain', title: 'Mariages', visibility: 'public', urlSlug: 'weddings'
    });
    const story = await call('portfolio', 'POST', '/galleries', studio.accessToken, {
      portfolioId: (await category.json() as Json).data.id, type: 'portfolio_showcase', title: 'Emma & Louis'
    });
    const storyUrl = `/galleries/${(await story.json() as Json).data.id}`;
    await eventually(async () => {
      const chosen = await call('portfolio', 'PUT', `${storyUrl}/photos`, studio.accessToken, {
        photos: [{ fileId: photos[0].id }]
      });
      expect(chosen.status).toBe(200);
    });
    const visit = async (photoId: string, resolution = 'medium'): Promise<number> =>
      (await call('file', 'GET', `/files/${photoId}/public?resolution=${resolution}`)).status;
    expect(await visit(photos[0].id)).toBe(404);
    expect((await call('portfolio', 'PATCH', storyUrl, studio.accessToken, { isPublished: true })).status).toBe(200);
    await eventually(async () => { expect(await visit(photos[0].id)).toBe(200); });
    expect(await visit(photos[0].id, 'original')).toBe(404);
    expect(await visit(photos[1].id)).toBe(404);
    const listed = (await (await call('portfolio', 'GET', '/stories')).json() as Json).data;
    expect(listed).toMatchObject([{ category: 'weddings', slug: 'emma-louis', cover: { id: photos[0].id, width: 1000 } }]);

    // A visitor writes to the studio
    const message = { name: 'Zoé', email: 'zoe@example.com', message: 'Êtes-vous libre en juin ?' };
    expect((await call('notification', 'POST', '/contact', undefined, message)).status).toBe(202);
    await eventually(() => {
      expect(logs.notification).toContain(`Would send contact-request email to ${STUDIO}`);
    });

    // Emma lost the device she first signed in on: the studio signs it out everywhere
    const url = `/sessions?email=${encodeURIComponent(emma)}`;
    const devices = (await (await call('invitation', 'GET', url, studio.accessToken)).json() as Json).data;
    expect(devices).toHaveLength(2);
    expect((await call('shoot', 'GET', '/shoots', invited.accessToken)).status).toBe(200);
    expect((await call('invitation', 'DELETE', `/sessions/${devices[1].id}`, studio.accessToken)).status).toBe(204);
    await eventually(async () => {
      for (const [service, path] of [
        ['invitation', '/sessions'], ['shoot', '/shoots'], ['file', `${photo}?resolution=thumb`],
        ['user', '/users'], ['portfolio', '/portfolios'], ['notification', '/emails']
      ] as const) {
        expect((await call(service, 'GET', path, invited.accessToken)).status, service).toBe(401);
      }
    });
    expect((await call('shoot', 'GET', `/shoots/${shootId}/gallery`, client.accessToken)).status).toBe(200);

    // The studio deletes the shoot: nothing opens any more, and nothing is left on the disk
    await call('invitation', 'POST', '/invitations/guests', client.accessToken, { shootId, email: aunt });
    const unusedLink = await eventually(() => {
      const links = events.filter((e) => e.eventType === 'guest.invited' && e.guestEmail === aunt);
      expect(links).toHaveLength(2);
      return String(links[1].magicLinkUrl).split('/').pop();
    });
    expect((await call('shoot', 'DELETE', `/shoots/${shootId}`, studio.accessToken)).status).toBe(200);
    await eventually(async () => {
      expect((await call('invitation', 'GET', `/magic-link/${unusedLink}`)).status).toBe(401);
      for (const [service, path] of [
        ['shoot', `/shoots/${shootId}/gallery`], ['file', photo], ['file', `/files/archives/${id}/download`]
      ] as const) {
        expect((await call(service, 'GET', path, client.accessToken)).status, path).toBe(404);
        expect((await call(service, 'GET', path, studio.accessToken)).status, path).toBe(404);
      }
      expect(await visit(photos[0].id)).toBe(404);
      expect((await (await call('portfolio', 'GET', '/stories')).json() as Json).data).toEqual([]);
      const left = await readdir(stack.storage, { recursive: true, withFileTypes: true });
      expect(left.filter((entry) => entry.isFile()).map((entry) => entry.name)).toEqual([]);
      const emails = await call('notification', 'GET', `/emails?shootId=${shootId}`, studio.accessToken);
      expect((await emails.json() as Json).data).toEqual([]);
    });
  }, 90000);
});
