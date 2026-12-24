/*
 * Låtsas-Supabase för webbläsartesterna. Ligger helt i minnet och ger varje
 * inloggad adress en egen databas, så testerna kan köra samtidigt.
 * Fel simuleras i testerna med page.route. Undantaget är läsfel: den första
 * läsningen görs av servern och syns inte i webbläsaren, så den slås av med
 * POST /nere/<adress> och på igen med POST /uppe/<adress>.
 * POST /fyll/<adress> lägger in 300 vunna affärer den här månaden.
 * POST /gammal/<adress> gör hämtningen från hubben gammal.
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
/** Den enda tvåfaktorskod som godtas. */
const KOD = '123456';
const faktorer = new Map();
const nere = new Set();
const session = (sub, email, aal) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, email, exp, aal })}.c2ln`,
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: anvandare(sub, email),
  };
};
const anvandare = (sub, email) => ({
  factors: faktorer.get(sub) ?? [],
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

const iDag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
const affar = (id, status, belopp, rorlig_kostnad, stangd) => ({
  id, kund: `Hubbkund ${id}`, titel: 'Solceller', status, belopp, rorlig_kostnad, oppnad: '2026-06-01', stangd, ungefar: false,
});
const INNEHALL = {
  saljare: 'Säljare Ett',
  kalla: 'Mässa',
  innehall: {
    produkter: ['sol', 'batteri'],
    batteri: { marke: 'Märke A', modell: 'Modell X', kwh: 15.36 },
    paneler: 12,
    rader: [{ kategori: 'Batteri', namn: 'Batteri X 15,36 kWh', antal: 1 }, { kategori: 'Solpanel', namn: 'Panel Y', antal: 12 }],
  },
};
const HUBB = {
  version: 1,
  affarer: [
    {
      ...affar('A', 'vunnen', 100_000, 60_000, iDag), ...INNEHALL,
      kostnad: { material: 45_000, arbete: 15_000, material_faktura: true, arbete_faktura: false },
    },
    affar('B', 'offert', 50_000, null, null),
    // Vunnen men med okänd kostnad: omsättning, inget täckningsbidrag.
    affar('D', 'vunnen', 20_000, null, iDag),
    { ...affar('C', 'forlorad', 30_000, null, iDag), saljare: 'Säljare Ett', kalla: 'Mässa' },
  ],
  manader: [{ manad: iDag.slice(0, 7), fasta: 5_000, loner: 20_000, leads: 3_000, pagaende: true }],
};

http
  .createServer((req, res) => {
    let text = '';
    req.on('data', (d) => (text += d));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? '*');
      res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('access-control-max-age', '3600');
      res.setHeader('content-type', 'application/json');
      const svara = (o, kod = 200) => {
        res.statusCode = kod;
        res.end(JSON.stringify(o));
      };
      if (req.method === 'OPTIONS' || url.pathname === '/') return svara({});

      if (url.pathname.includes('/object/sign/')) {
        if (req.method === 'POST') return svara({ signedURL: '/object/sign/kvitton/bild?token=t' });
        res.setHeader('content-type', 'image/svg+xml');
        return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="120"><rect width="60" height="120" fill="#fff"/></svg>');
      }
      // Bilduppladdningar är multipart, inte JSON. Innehållet spelar ingen roll.
      if (url.pathname.startsWith('/storage/')) return svara({ Key: 'bild', Id: randomUUID() });

      const lage = url.pathname.match(/^\/(nere|uppe)\/(.+)$/);
      if (lage) {
        nere[lage[1] === 'nere' ? 'add' : 'delete'](idFor(decodeURIComponent(lage[2])));
        return svara({});
      }

      // Gör den senaste hämtningen från hubben två timmar gammal.
      const gammal = url.pathname.match(/^\/gammal\/(.+)$/);
      if (gammal) {
        for (const c of databas(idFor(decodeURIComponent(gammal[1]))).companies) {
          if (c.hubb_synkad_at) c.hubb_synkad_at = new Date(Date.now() - 2 * 3600_000).toISOString();
        }
        return svara({});
      }

      const fyll = url.pathname.match(/^\/fyll\/(.+)$/);
      if (fyll) {
        const db = databas(idFor(decodeURIComponent(fyll[1])));
        db.deals = Array.from({ length: 300 }, (_, i) => ({
          id: randomUUID(), company_id: db.companies[0].id, ursprung: 'manuell', kund: `Kund ${i}`, titel: 'Jobb',
          status: i % 2 ? 'vunnen' : 'fakturerad', varde: 1000, rorlig_kostnad: 400, oppnad: iDag, stangd: iDag,
        }));
        return svara({});
      }

      const kropp = text ? JSON.parse(text) : null;
      if (url.pathname.endsWith('/token')) {
        const { email } = kropp;
        return svara(session(idFor(email), email, 'aal1'));
      }

      // Låtsashubben. Svaret är litet men har varje sort: vunnen, öppen, förlorad och en pågående månad.
      if (url.pathname === '/hubb') {
        return req.headers.authorization === 'Bearer hubbnyckel' ? svara(HUBB) : svara({ error: 'invalid_key' }, 401);
      }

      let krav;
      try {
        krav = JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url').toString());
      } catch {
        return svara({ message: 'ingen session' }, 401);
      }
      if (url.pathname.endsWith('/user')) return svara(anvandare(krav.sub, krav.email));
      if (url.pathname.endsWith('/logout')) return svara({}, 204);
      if (url.pathname.includes('/factors')) {
        const mina = faktorer.get(krav.sub) ?? [];
        const [, faktorId, steg] = url.pathname.match(/\/factors(?:\/([^/]+))?(?:\/(\w+))?$/);
        if (steg === 'challenge') return svara({ id: randomUUID(), type: 'totp', expires_at: 9e9 });
        if (steg === 'verify') {
          if (kropp.code !== KOD) return svara({ code: 422, error_code: 'mfa_verification_failed', msg: 'fel' }, 422);
          mina.find((f) => f.id === faktorId).status = 'verified';
          return svara(session(krav.sub, krav.email, 'aal2'));
        }
        if (req.method === 'DELETE') {
          faktorer.set(krav.sub, mina.filter((f) => f.id !== faktorId));
          return svara({ id: faktorId });
        }
        const ny = { id: randomUUID(), factor_type: 'totp', status: 'unverified', friendly_name: kropp.friendly_name };
        faktorer.set(krav.sub, [...mina, ny]);
        return svara({
          ...ny,
          type: 'totp',
          totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'HEMLIGT', uri: 'otpauth://totp/x' },
        });
      }
      // Som databasens restriktiva policy: faktor men ingen kod ger ingenting.
      if (krav.aal !== 'aal2' && (faktorer.get(krav.sub) ?? []).some((f) => f.status === 'verified')) {
        return req.method === 'GET' ? svara([]) : svara({ message: 'RLS' }, 403);
      }

      if (req.method === 'GET' && nere.has(krav.sub)) return svara({ message: 'databasen nere' }, 400);

      const db = databas(krav.sub);
      const tabell = url.pathname.split('/').pop();
      if (tabell === 'synka_hubben') {
        const bolag = db.companies.find((c) => c.id === kropp.p_bolag);
        bolag.hubb_synkad_at = new Date().toISOString();
        for (const [t, nya] of [['deals', kropp.p_affarer], ['fixed_costs', kropp.p_kostnader]]) {
          db[t] = (db[t] ?? []).filter((r) => r.ursprung !== 'crm');
          for (const r of nya) db[t].push({ id: randomUUID(), company_id: bolag.id, ursprung: 'crm', ...r });
        }
        return svara(null);
      }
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
        if (tabell === 'receipts') {
          return svara(
            rader.map((r) => ({
              ...r,
              receipt_items: (db.receipt_items ?? []).filter((i) => i.receipt_id === r.id),
            })),
          );
        }
        // Som databasen: högst 1 000 rader, utan att säga till.
        const fran = Number(url.searchParams.get('offset') ?? 0);
        return svara(rader.slice(fran, fran + 1000));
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
        // Frånkoppling: company_id=eq.X&ursprung=eq.crm
        if (url.searchParams.get('ursprung') === 'eq.crm') {
          db[tabell] = rader.filter((r) => r.ursprung !== 'crm');
          return svara([]);
        }
        // receipt_items rensas per kvitto: receipt_id=eq.X&id=not.in.(a,b)
        const kvitto = url.searchParams.get('receipt_id')?.replace(/^eq\./, '');
        const ids = id?.match(/^in\.\((.*)\)$/)?.[1].split(',') ?? [];
        // Som databasens följdregler: kontona följer banken, raderna blir kvar utan konto.
        if (tabell === 'banker' || tabell === 'konton') {
          const bort = (db.konton ?? []).filter((k) => (tabell === 'banker' ? k.bank_id : k.id) === id).map((k) => k.id);
          db.konton = (db.konton ?? []).filter((k) => !bort.includes(k.id));
          for (const r of [...(db.holdings ?? []), ...(db.cashflows ?? [])])
            for (const f of ['konto_id', 'till_konto_id']) if (bort.includes(r[f])) r[f] = null;
          if (tabell === 'konton') return svara([]);
        }
        const behall = id?.match(/^not\.in\.\((.*)\)$/)?.[1].split(',') ?? [];
        db[tabell] = kvitto
          ? rader.filter((r) => r.receipt_id !== kvitto || behall.includes(r.id))
          : rader.filter((r) => r.id !== id && !ids.includes(r.id));
        return svara([]);
      }
      return svara({}, 405);
    });
  })
  .listen(PORT);
