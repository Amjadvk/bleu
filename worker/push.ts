// Web Push without a payload.
//
// The push itself only wakes the service worker; the message text is picked
// up from /api/push/inbox. That keeps the server to one job: signing a VAPID
// token (ES256), with no payload encryption to get wrong.

const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

let keyCache: { jwk: string; key: CryptoKey } | null = null;

async function signingKey(privateJwk: string): Promise<CryptoKey> {
  if (keyCache?.jwk === privateJwk) return keyCache.key;
  const key = await crypto.subtle.importKey('jwk', JSON.parse(privateJwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  keyCache = { jwk: privateJwk, key };
  return key;
}

/** VAPID JWT for one push service origin. */
export async function vapidToken(endpoint: string, subject: string, privateJwk: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud, exp, sub: subject })}`;
  // WebCrypto returns the raw r||s signature, which is exactly what ES256 wants.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(privateJwk), new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

export interface PushKeys {
  publicKey: string;
  privateJwk: string;
  subject: string;
}

/** Sends an empty push. Returns the push service status (201 = accepted, 404/410 = gone). */
export async function sendPush(endpoint: string, keys: PushKeys): Promise<number> {
  const jwt = await vapidToken(endpoint, keys.subject, keys.privateJwk);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${keys.publicKey}`,
      TTL: String(24 * 3600),
      Urgency: 'normal',
      'Content-Length': '0',
    },
  });
  return res.status;
}

// Only real browser push services, so the endpoint can't be pointed elsewhere.
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.googleapis\.com$/, /\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}
