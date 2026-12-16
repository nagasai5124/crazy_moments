import { Hono, Context, Next } from 'hono';

type Bindings = {
  DB: D1Database;
  BUCKET: R2Bucket;
  DIARY_OWNER_NAME?: string;
  DIARY_PASSCODE?: string;
  AUTH_SECRET?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

const COOKIE_NAME = 'lm_cf_session';

const DEFAULT_THEME_NAMES: Record<number, string> = {
  1: 'Frosted Cloud & Tea',
  2: 'Strawberry Milk',
  3: 'Matcha & Sprouts',
  4: 'Cherry Blossom Breeze',
  5: 'Lemonade Picnic',
  6: 'Peach Sorbet',
  7: 'Sea Glass & Shells',
  8: 'Sunflower Postcard',
  9: 'Cozy Bookshop',
  10: 'Cinnamon & Mushrooms',
  11: 'Lavender Mist',
  12: 'Sugar Cookie & Cocoa',
};

// Web Crypto HMAC-SHA256 helpers for signed HttpOnly session cookies
async function signToken(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  const sigHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${btoa(payload)}.${sigHex}`;
}

async function verifyToken(token: string, secret: string): Promise<boolean> {
  const [b64, sigHex] = token.split('.');
  if (!b64 || !sigHex) return false;
  try {
    const payload = atob(b64);
    const expected = await signToken(payload, secret);
    if (expected !== token) return false;
    const data = JSON.parse(payload) as { exp?: number };
    return typeof data.exp === 'number' && Date.now() < data.exp;
  } catch {
    return false;
  }
}

function getCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

async function isRequestAuthenticated(c: Context<{ Bindings: Bindings }>): Promise<{
  authenticated: boolean;
  user: string | null;
  method: 'cloudflare-access' | 'passcode' | null;
  cfAccessEmail: string | null;
}> {
  const ownerName = c.env.DIARY_OWNER_NAME || 'Little Moments';

  // 1. Check Cloudflare Zero Trust Access headers/cookie (if enabled on the domain)
  const cfEmail = c.req.header('Cf-Access-Authenticated-User-Email') || null;
  const cfJwt = c.req.header('Cf-Access-Jwt-Assertion');
  if (cfEmail || cfJwt) {
    return {
      authenticated: true,
      user: cfEmail || ownerName,
      method: 'cloudflare-access',
      cfAccessEmail: cfEmail,
    };
  }

  // 2. Check signed HttpOnly Worker session cookie
  const cookieToken = getCookie(c.req.header('Cookie'), COOKIE_NAME);
  const secret = c.env.AUTH_SECRET || 'default-local-secret';
  if (cookieToken && (await verifyToken(cookieToken, secret))) {
    return {
      authenticated: true,
      user: ownerName,
      method: 'passcode',
      cfAccessEmail: null,
    };
  }

  return {
    authenticated: false,
    user: null,
    method: null,
    cfAccessEmail: null,
  };
}

// Auth Endpoints (public)
app.get('/api/auth/me', async (c) => {
  const status = await isRequestAuthenticated(c);
  return c.json({
    ...status,
    ownerName: c.env.DIARY_OWNER_NAME || 'Little Moments',
  });
});

app.post('/api/auth/login', async (c) => {
  const body = await c.req.json<{ passcode?: string }>().catch(() => ({ passcode: '' }));
  const expectedPasscode = c.env.DIARY_PASSCODE || '1234';

  if (!body.passcode || body.passcode !== expectedPasscode) {
    return c.json({ authenticated: false, error: 'Incorrect diary passcode.' }, 401);
  }

  const secret = c.env.AUTH_SECRET || 'default-local-secret';
  const payload = JSON.stringify({
    role: 'owner',
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30, // 30 days
  });
  const token = await signToken(payload, secret);

  const isSecure = c.req.url.startsWith('https://');
  const cookieAttrs = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 30}`,
    isSecure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ');

  c.header('Set-Cookie', cookieAttrs);
  return c.json({
    authenticated: true,
    user: c.env.DIARY_OWNER_NAME || 'Little Moments',
  });
});

app.post('/api/auth/logout', (c) => {
  c.header('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return c.json({ authenticated: false });
});

// Protect all scrapbook & image routes
async function requireAuth(c: Context<{ Bindings: Bindings }>, next: Next) {
  const status = await isRequestAuthenticated(c);
  if (!status.authenticated) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  await next();
}

app.use('/api/months/*', requireAuth);
app.use('/api/months', requireAuth);
app.use('/api/memories/*', requireAuth);
app.use('/api/memories', requireAuth);
app.use('/api/images/*', requireAuth);

function getUnlockedMaxMonth(targetYear: number): number {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;

  if (targetYear < currentYear) return 12;
  if (targetYear > currentYear) return 0;
  return currentMonth;
}

// 1. Get unlocked months & custom theme names
app.get('/api/months', async (c) => {
  const yearParam = Number(c.req.query('year')) || new Date().getUTCFullYear();
  const maxUnlockedMonth = getUnlockedMaxMonth(yearParam);

  if (maxUnlockedMonth === 0) {
    return c.json({ year: yearParam, maxUnlockedMonth: 0, months: [] });
  }

  const { results } = await c.env.DB.prepare(
    'SELECT month, custom_theme_name FROM month_themes WHERE year = ? AND month <= ?'
  )
    .bind(yearParam, maxUnlockedMonth)
    .all<{ month: number; custom_theme_name: string }>();

  const customMap = new Map<number, string>();
  for (const row of results) {
    customMap.set(row.month, row.custom_theme_name);
  }

  const months = [];
  for (let m = 1; m <= maxUnlockedMonth; m++) {
    months.push({
      year: yearParam,
      month: m,
      themeName: customMap.get(m) || DEFAULT_THEME_NAMES[m],
    });
  }

  return c.json({ year: yearParam, maxUnlockedMonth, months });
});

// 2. Update customizable theme name
app.put('/api/months/:year/:month/theme', async (c) => {
  const year = Number(c.req.param('year'));
  const month = Number(c.req.param('month'));
  const maxUnlocked = getUnlockedMaxMonth(year);

  if (month < 1 || month > maxUnlocked) {
    return c.json({ error: 'This month is not unlocked yet.' }, 403);
  }

  const body = await c.req.json<{ themeName?: string }>();
  const cleanName = (body.themeName || '').trim().slice(0, 48);
  if (!cleanName) {
    return c.json({ error: 'Theme name cannot be empty.' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO month_themes (year, month, custom_theme_name, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(year, month) DO UPDATE SET
       custom_theme_name = excluded.custom_theme_name,
       updated_at = CURRENT_TIMESTAMP`
  )
    .bind(year, month, cleanName)
    .run();

  return c.json({ year, month, themeName: cleanName });
});

// 3. List memories for an unlocked month
app.get('/api/memories', async (c) => {
  const year = Number(c.req.query('year')) || new Date().getUTCFullYear();
  const month = Number(c.req.query('month')) || new Date().getUTCMonth() + 1;
  const maxUnlocked = getUnlockedMaxMonth(year);

  if (month < 1 || month > maxUnlocked) {
    return c.json({ error: 'This month is not unlocked yet.' }, 403);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT id, year, month, entry_date, title, caption, sticker, image_key, tilt, sparkles
     FROM memories
     WHERE year = ? AND month = ?
     ORDER BY entry_date DESC, created_at DESC`
  )
    .bind(year, month)
    .all();

  return c.json({ memories: results });
});

// 4. Upload photo to R2 & save memory in D1
app.post('/api/memories', async (c) => {
  const formData = await c.req.formData();
  const file = formData.get('photo') as File | null;
  const title = String(formData.get('title') || '').trim().slice(0, 80);
  const caption = String(formData.get('caption') || '').trim().slice(0, 500);
  const sticker = String(formData.get('sticker') || '✨').slice(0, 8);
  const entryDate = String(formData.get('entryDate') || new Date().toISOString().slice(0, 10));

  if (!file || !title || !caption) {
    return c.json({ error: 'Photo, title, and diary note are required.' }, 400);
  }

  const [yearStr, monthStr] = entryDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const maxUnlocked = getUnlockedMaxMonth(year);

  if (!year || month < 1 || month > maxUnlocked) {
    return c.json({ error: 'Cannot add memories to a locked future month.' }, 403);
  }

  const id = crypto.randomUUID();
  const ext = file.type === 'image/webp' ? 'webp' : file.type === 'image/png' ? 'png' : 'jpg';
  const imageKey = `${year}/${String(month).padStart(2, '0')}/${id}.${ext}`;

  await c.env.BUCKET.put(imageKey, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || 'image/jpeg' },
  });

  const tilts = [-2.2, -1.4, 1.2, 2.1, -1.8, 1.6];
  const tilt = tilts[Math.floor(Math.random() * tilts.length)];

  await c.env.DB.prepare(
    `INSERT INTO memories (id, year, month, entry_date, title, caption, sticker, image_key, tilt, sparkles)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  )
    .bind(id, year, month, entryDate, title, caption, sticker, imageKey, tilt)
    .run();

  return c.json({
    memory: {
      id,
      year,
      month,
      entry_date: entryDate,
      title,
      caption,
      sticker,
      image_key: imageKey,
      tilt,
      sparkles: 1,
    },
  });
});

// 5. Increment sparkle stamp
app.post('/api/memories/:id/sparkle', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('UPDATE memories SET sparkles = sparkles + 1 WHERE id = ?')
    .bind(id)
    .run();

  const row = await c.env.DB.prepare('SELECT sparkles FROM memories WHERE id = ?')
    .bind(id)
    .first<{ sparkles: number }>();

  return c.json({ sparkles: row?.sparkles ?? 1 });
});

// 6. Delete memory
app.delete('/api/memories/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT image_key FROM memories WHERE id = ?')
    .bind(id)
    .first<{ image_key: string }>();

  if (existing?.image_key) {
    await c.env.BUCKET.delete(existing.image_key);
  }
  await c.env.DB.prepare('DELETE FROM memories WHERE id = ?').bind(id).run();

  return c.json({ deleted: true });
});

// 7. Serve protected image from R2
app.get('/api/images/*', async (c) => {
  const key = c.req.path.replace('/api/images/', '');
  const object = await c.env.BUCKET.get(key);

  if (!object) {
    return c.notFound();
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('Cache-Control', 'private, max-age=31536000, immutable');

  return new Response(object.body, { headers });
});

export default app;
