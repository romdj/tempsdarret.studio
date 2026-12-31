import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { expect as see } from 'playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sharp, Stack, STUDIO } from '../support/stack';
import { Website } from '../support/website';

/**
 * What Romain, a client, a guest and a visitor do on the website, each on their
 * own device. The journeys follow each other, as they do in real life. Links are
 * read from the events behind the emails.
 */
describe('Journeys on the website', () => {
  const stack = new Stack();
  const website = new Website();
  const emma = `emma+${stack.run}@example.com`;
  const mistyped = `ema+${stack.run}@example.com`;
  const aunt = `aunt+${stack.run}@example.com`;
  const title = `Emma ${stack.run}`;
  let folder: string;
  let studio: Page;
  let client: Page;
  let guest: Page;
  let shootUrl: string;

  const photo = async (name: string, background: string): Promise<string> => {
    const file = path.join(folder, name);
    await writeFile(file, await sharp({ create: { width: 1600, height: 1000, channels: 3, background } }).jpeg().toBuffer());
    return file;
  };
  const openLink = async (page: Page, address: string): Promise<void> => {
    await page.goto(address);
    await page.getByRole('button', { name: 'Ouvrir mon espace' }).click();
  };
  const button = (page: Page, name: string): ReturnType<Page['getByRole']> => page.getByRole('button', { name, exact: true });
  /** Photos really shown, not only their frames. */
  const shownPhotos = async (page: Page): Promise<number> => page.locator('img[src*="/api/v1/files/"]').evaluateAll(
    (images) => (images as HTMLImageElement[]).filter((image) => image.complete && image.naturalWidth > 0).length
  );

  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'e2e-photos-'));
    await stack.start();
    await website.start();
    studio = await website.device({ viewport: { width: 1280, height: 900 } });
    client = await website.device({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    guest = await website.device();
  }, 240000);
  afterAll(async () => {
    await website.stop();
    await stack.stop();
    await rm(folder, { recursive: true, force: true });
  }, 90000);

  it('signs the photographer in with an emailed link, which works once', async () => {
    await studio.goto('/fr/login');
    await studio.getByLabel('Adresse e-mail').fill(STUDIO);
    await button(studio, 'Recevoir mon lien').click();
    await see(studio.getByRole('status')).toContainText(STUDIO);
    const link = await stack.emailedPath('magic.link.requested', 'magicLinkUrl', STUDIO);
    await openLink(studio, link);
    await studio.waitForURL('**/dashboard');

    const someoneElse = await website.device();
    await openLink(someoneElse, link);
    await see(someoneElse.getByRole('alert')).toBeVisible();
    await someoneElse.goto('/fr/dashboard');
    await see(someoneElse).toHaveURL(/\/login/);
    await someoneElse.context().close();
  });

  it('creates a shoot, and corrects a mistyped client address', async () => {
    await studio.goto('/fr/shoots/new');
    await studio.getByLabel('Titre').fill(title);
    await studio.getByLabel('Adresse e-mail du client').fill(mistyped);
    await button(studio, 'Créer et inviter le client').click();
    await studio.waitForURL(/\/shoots\/shoot_/);
    shootUrl = studio.url();
    const wrongLink = await stack.emailedPath('invitation.created', 'magicLinkUrl', mistyped);

    await studio.getByText('Modifier les informations').click();
    await studio.getByLabel('Adresse e-mail du client').fill(emma);
    await button(studio, 'Enregistrer').click();
    await see(studio.getByRole('status').first()).toHaveText('Modifications enregistrées.');
    await see(studio.getByText(emma).first()).toBeVisible();

    await stack.emailedPath('invitation.created', 'magicLinkUrl', emma);
    await openLink(guest, wrongLink);
    await see(guest.getByRole('alert')).toBeVisible();
  });

  it('sends photos, and the rest again after the service stopped', async () => {
    await studio.goto(shootUrl);
    const upload = studio.getByLabel(/Ajouter des images/);
    await upload.setInputFiles([await photo('DSC_1.jpg', '#a0522d')]);
    await see(studio.locator('img[alt="DSC_1.jpg"]')).toBeVisible();

    await stack.halt('SIGKILL', 'file');
    await upload.setInputFiles([await photo('DSC_2.jpg', '#4682b4'), await photo('DSC_10.jpg', '#2e8b57')]);
    const resend = studio.getByRole('button', { name: /Renvoyer/ });
    await see(resend).toBeVisible({ timeout: 60000 });
    // Refreshing the page now must not lose the photos waiting to be sent
    await studio.getByText('Modifier les informations').click();
    await button(studio, 'Enregistrer').click();
    await see(studio.getByText('Le site ne répond pas pour le moment', { exact: false })).toBeVisible({ timeout: 60000 });
    await stack.boot('file');
    await resend.click();
    await see(studio.locator('ul img')).toHaveCount(3, { timeout: 30000 });
    // In shooting order
    expect(await studio.locator('ul img').evaluateAll((all) => all.map((image) => image.getAttribute('alt'))))
      .toEqual(['DSC_1.jpg', 'DSC_2.jpg', 'DSC_10.jpg']);
  }, 180000);

  it('delivers, and the client finds the photos, a favourite and a ZIP on their phone', async () => {
    await button(studio, 'Remettre les images au client').click();
    await see(button(studio, 'Remettre les images au client')).toHaveCount(0);

    await openLink(client, await stack.emailedPath('gallery.ready', 'galleryUrl', emma));
    await client.waitForURL(/\/galleries\/shoot_/);
    await see(client.getByRole('heading', { level: 1 })).toHaveText(title);
    await see.poll(async () => shownPhotos(client)).toBe(3);

    await client.locator('button[aria-pressed="false"][title]').first().click();
    await see(client.locator('button[aria-pressed="true"][title]')).toHaveCount(1);
    await client.reload();
    await see(client.locator('button[aria-pressed="true"][title]')).toHaveCount(1);

    await button(client, 'Préparer un ZIP en JPEG').click();
    const [download] = await Promise.all([
      client.waitForEvent('download'), client.getByRole('link', { name: /Télécharger le ZIP/ }).click()
    ]);
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
  });

  it('shares the gallery with a guest, then takes it back', async () => {
    await client.getByRole('link', { name: 'Partager avec vos proches' }).click();
    await client.getByLabel('Adresse e-mail de votre invité').fill(aunt);
    await button(client, 'Envoyer l’invitation').click();
    await see(client.getByText(aunt).first()).toBeVisible();

    await openLink(guest, await stack.emailedPath('guest.invited', 'magicLinkUrl', aunt));
    await see.poll(async () => shownPhotos(guest)).toBe(3);
    await see(guest.getByRole('button', { name: /ZIP/ })).toHaveCount(0);

    await button(client, 'Retirer l’accès').click();
    await see(client.getByText(aunt)).toHaveCount(0);
    await see.poll(async () => {
      await guest.reload();
      return shownPhotos(guest);
    }).toBe(0);
  });

  it('publishes a story that visitors see, and hides it again', async () => {
    const visitor = await website.device();
    await studio.goto('/fr/portfolio-editor');
    await studio.getByLabel('Séance d’origine des images').selectOption({ label: title });
    await button(studio, 'Nouveau projet').click();
    await studio.getByLabel('Catégorie').selectOption('portraits');
    await studio.getByLabel('Titre en français').fill('Une journée au lac');
    await button(studio, 'DSC_2.jpg').click();
    await button(studio, 'Publier').click();
    await see(studio.getByRole('link', { name: 'Voir sur le site' })).toBeVisible();

    const story = '/fr/portfolio/portraits/une-journee-au-lac';
    await see.poll(async () => {
      await visitor.goto(story);
      return shownPhotos(visitor);
    }).toBeGreaterThan(0);

    await button(studio, 'Retirer du site').click();
    await see(button(studio, 'Publier')).toBeVisible();
    expect((await visitor.goto(story))?.status()).toBe(404);
    await visitor.context().close();
  });

  it('fits the studio pages on a phone', async () => {
    const phone = await website.device({
      viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true, storageState: await studio.context().storageState()
    });
    const shoot = new URL(shootUrl).pathname;
    for (const address of ['/fr/dashboard', '/fr/shoots', '/fr/shoots/new', shoot, `${shoot}?tab=access`, `${shoot}?tab=activity`, '/fr/clients', '/fr/portfolio-editor']) {
      await phone.goto(address);
      await see(phone.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await phone.evaluate(() => document.documentElement.scrollWidth), address).toBe(375);
    }
    await phone.context().close();
  });

  it('sends a visitor’s message to the studio', async () => {
    const visitor = await website.device();
    await visitor.goto('/fr/contact');
    await visitor.locator('input[autocomplete="name"]').fill('Zoé');
    await visitor.locator('input[type="email"]').fill('zoe@example.com');
    await visitor.locator('textarea').fill('Êtes-vous libre en juin ?');
    await visitor.locator('form button.btn-primary').click();
    await see(visitor.getByRole('status')).toContainText('Votre message est envoyé');
    await stack.eventually(() => expect(stack.logs.notification).toContain(`Would send contact-request email to ${STUDIO}`));
    await visitor.context().close();
  });

  it('deletes the shoot, and the client finds nothing left', async () => {
    await studio.goto(shootUrl);
    await studio.getByText('Supprimer la séance').click();
    await studio.getByLabel(/Pour confirmer, recopier le titre/).fill(title);
    await button(studio, 'Supprimer définitivement').click();
    await studio.waitForURL('**/fr/shoots');
    await see(studio.getByText(title)).toHaveCount(0);
    await see(studio).toHaveTitle('Studio · Temps d’Arrêt');
    await client.goto('/fr/galleries');
    await see(client.getByText(title)).toHaveCount(0);
  });
});
