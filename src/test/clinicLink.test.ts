import { describe, expect, it } from 'vitest';
import { buildClinicLink, consumeClinicLink, decodeClinicAccess, encodeClinicAccess } from '@/services/clinicLink';

describe('clinic link', () => {
  it('round-trips email and password, including symbols and non-ASCII', () => {
    const t = encodeClinicAccess(' unit@example.com ', 'p@ss/+=word#é 1');
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeClinicAccess(t)).toEqual({ email: 'unit@example.com', password: 'p@ss/+=word#é 1' });
  });

  it('rejects damaged tokens', () => {
    expect(decodeClinicAccess('not-a-token')).toBeNull();
    expect(decodeClinicAccess(encodeClinicAccess('a@b.c', '').slice(0, 5))).toBeNull();
  });

  it('builds a fragment-only link and strips it from the address bar when consumed', () => {
    const link = buildClinicLink('unit@example.com', 'secret', 'https://example.github.io/OT/');
    expect(link.startsWith('https://example.github.io/OT/#/?access=')).toBe(true);
    window.history.replaceState(null, '', link.slice(link.indexOf('#')));
    expect(consumeClinicLink()).toEqual({ email: 'unit@example.com', password: 'secret' });
    expect(window.location.hash).toBe('#/');
    expect(window.location.href).not.toContain('access=');
    expect(consumeClinicLink()).toBeNull();
  });
});
