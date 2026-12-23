/*
 * Låtsas-Supabase för webbläsartesterna. Ligger helt i minnet och ger varje
 * inloggad adress en egen databas, så testerna kan köra samtidigt.
 * Fel simuleras i testerna med page.route, inte här.
 */
import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';

const PORT = Number(process.env.STUB_PORT ?? 54999);
const databaser = new Map();

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idFor = (email) => {
  const h = createHash('sha256').update(email).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const anvandare = (sub, email) => ({
  id: sub,
  aud: 'authenticated',
  role: 'authenticated',
  email,
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
});

function databas(sub) {
  if (!databaser.has(sub)) {
    databaser.set(sub, {
      companies: [
        { id: randomUUID(), namn: 'Testbolaget', kortnamn: 'TB', orgnr: null, aktiv: true, created_at: '2026-01-01' },
      ],
      exercises: [{ id: randomUUID(), name: 'Bänkpress', muscle: 'brost', bodyweight: false }],
    });
  }
  return databaser.get(sub);
}

http
  .createServer((req, res) => {
    let text = '';
    req.on('data', (d) => (text += d));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? '*');
      res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('content-type', 'application/json');
      const svara = (o, kod = 200) => {
        res.statusCode = kod;
        res.end(JSON.stringify(o));
      };
      if (req.method === 'OPTIONS' || url.pathname === '/') return svara({});

      // Bilduppladdningar är multipart, inte JSON. Innehållet spelar ingen roll.
      if (url.pathname.startsWith('/storage/')) return svara({ Key: 'bild', Id: randomUUID() });

      const kropp = text ? JSON.parse(text) : null;
      if (url.pathname.endsWith('/token')) {
        const { email } = kropp;
        const sub = idFor(email);
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, email, exp })}.c2ln`;
        return svara({
          access_token: jwt,
          refresh_token: 'r',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: exp,
          user: anvandare(sub, email),
        });
      }

      let krav;
      try {
        krav = JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url').toString());
      } catch {
        return svara({ message: 'ingen session' }, 401);
      }
      if (url.pathname.endsWith('/user')) return svara(anvandare(krav.sub, krav.email));

      const db = databas(krav.sub);
      const tabell = url.pathname.split('/').pop();
      const rader = (db[tabell] ??= []);
      const id = url.searchParams.get('id')?.replace(/^eq\./, '');
      const ettObjekt = (req.headers.accept ?? '').includes('vnd.pgrst.object');

      if (req.method === 'GET') {
        if (tabell === 'workouts') {
          return svara(
            rader.map((w) => ({
              ...w,
              workout_sets: (db.workout_sets ?? []).filter((s) => s.workout_id === w.id),
            })),
          );
        }
        return svara(rader);
      }
      if (req.method === 'POST') {
        const nya = [kropp].flat().map((r) => ({ id: randomUUID(), created_at: new Date().toISOString(), ...r }));
        // Upsert skickas också som POST: en rad med känt id skrivs över.
        for (const ny of nya) {
          const gammal = rader.find((r) => r.id === ny.id);
          if (gammal) Object.assign(gammal, ny, { created_at: gammal.created_at });
          else rader.push(ny);
        }
        return svara(ettObjekt ? nya[0] : nya, 201);
      }
      if (req.method === 'PATCH') {
        for (const r of rader) if (r.id === id) Object.assign(r, kropp);
        return svara([]);
      }
      if (req.method === 'DELETE') {
        db[tabell] = rader.filter((r) => r.id !== id);
        return svara([]);
      }
      return svara({}, 405);
    });
  })
  .listen(PORT);
