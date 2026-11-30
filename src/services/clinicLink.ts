/**
 * Clinic link: a bookmarkable address that signs staff in to the shared unit
 * account automatically, so nobody has to type the email and password.
 *
 * The credentials travel only in the URL fragment (after "#"), which browsers
 * never send to any server, and are removed from the address bar as soon as
 * the page loads. Database security (RLS + authorised_users) is unchanged:
 * the link is simply a convenient way to sign in. Anyone holding the link can
 * open the system, so treat it like the password. To revoke it, change the
 * unit account's password in Supabase and make a new link.
 */

const PARAM = 'access';

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeClinicAccess(email: string, password: string): string {
  return toBase64Url(JSON.stringify({ e: email.trim(), p: password }));
}

export function decodeClinicAccess(token: string): { email: string; password: string } | null {
  try {
    const v = JSON.parse(fromBase64Url(token)) as { e?: unknown; p?: unknown };
    if (typeof v.e === 'string' && typeof v.p === 'string' && v.e && v.p) return { email: v.e, password: v.p };
  } catch {
    /* malformed link */
  }
  return null;
}

/** Full clinic link for the current site address. */
export function buildClinicLink(email: string, password: string, base = `${window.location.origin}${window.location.pathname}`): string {
  return `${base}#/?${PARAM}=${encodeClinicAccess(email, password)}`;
}

/**
 * Reads the access token from the current URL fragment, removes it from the
 * address bar and history, and returns the decoded credentials (if any).
 */
export function consumeClinicLink(): { email: string; password: string } | null {
  const hash = window.location.hash;
  const m = hash.match(new RegExp(`[?&]${PARAM}=([A-Za-z0-9_-]+)`));
  if (!m) return null;
  const cleaned = hash.replace(new RegExp(`[?&]${PARAM}=[A-Za-z0-9_-]+`), '').replace(/\?$/, '') || '#/';
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${cleaned}`);
  return decodeClinicAccess(m[1]);
}
