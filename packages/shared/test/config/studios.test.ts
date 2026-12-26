import { afterEach, describe, expect, it, vi } from 'vitest';
import { findStudio, findStudioByPhotographer, getStudios, INFRA_DEFAULTS } from '../../src/config';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('studio settings', () => {
  const studio = { id: 'a-1', name: 'A', siteUrl: 'https://a.example', photographerEmails: ['A@example.com'] };

  it('uses the single studio settings when STUDIOS is empty or absent', () => {
    vi.stubEnv('STUDIOS', '');
    vi.stubEnv('APP_BASE_URL', undefined);
    vi.stubEnv('STUDIO_EMAILS', ' A@Example.com, ,b@example.com ');
    expect(getStudios()).toEqual([{
      id: 'tempsdarret', name: "Temps D'arrêt Studio", siteUrl: INFRA_DEFAULTS.appBaseUrl,
      photographerEmails: ['a@example.com', 'b@example.com']
    }]);
    vi.stubEnv('STUDIOS', undefined);
    vi.stubEnv('APP_BASE_URL', studio.siteUrl);
    expect(findStudio('tempsdarret')?.siteUrl).toBe(studio.siteUrl);
  });

  it('looks up current settings by id and email', () => {
    vi.stubEnv('STUDIOS', JSON.stringify([studio]));
    expect(findStudio('a-1')).toEqual({ ...studio, photographerEmails: ['a@example.com'] });
    expect(findStudioByPhotographer('A@Example.com')?.id).toBe('a-1');
    vi.stubEnv('STUDIOS', '[]');
    expect(findStudioByPhotographer('a@example.com')).toBeUndefined();
    expect(findStudio('a-1')).toBeUndefined();
  });

  it.each(['{', '{}', JSON.stringify([{ ...studio, id: 'Bad' }]),
    JSON.stringify([{ ...studio, photographerEmails: ['bad'] }]),
    JSON.stringify([studio, { ...studio, photographerEmails: [] }]),
    JSON.stringify([studio, { ...studio, id: 'b', photographerEmails: ['a@example.com'] }])
  ])('identifies invalid STUDIOS settings %s', (value) => {
    vi.stubEnv('STUDIOS', value);
    expect(() => getStudios()).toThrow(/STUDIOS/);
  });
});
