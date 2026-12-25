/*
 * Låtsas-Supabase för webbläsartesterna. Ligger helt i minnet och ger varje
 * inloggad adress en egen databas, så testerna kan köra samtidigt.
 * Fel simuleras i testerna med page.route. Undantaget är läsfel: den första
 * läsningen görs av servern och syns inte i webbläsaren, så den slås av med
 * POST /nere/<adress> och på igen med POST /uppe/<adress>.
 * POST /fyll/<adress> lägger in 300 vunna affärer den här månaden.
 * POST /tips/<adress> lägger in ett köptips och en mätpunkt från i somras.
 * POST /aldre/<adress> lägger in 45 samtal från förra året och en fråga om ett papper.
 * POST /gammal/<adress> gör hämtningen från hubben gammal.
 * POST /stryk/<adress> stryker algoritmens väntande köp, så att en ny omgång går att köra samma dag.
 * POST /larande/<adress> lägger in fem omgångar med mätta betyg, där höga betyg gick sämst.
 * POST /bredd/<adress> lägger in tre breda granskningar med mätta fyraveckorsutfall, där höga betyg gick bäst.
 * POST /breddfel/<adress> gör som om dagens breda granskning dött på vägen.
 * GET /breda ger frågorna i den breda granskningen.
 * POST /tyst/nyheterna låter algoritmens nyhetssökning svara utan källor från och med då, tills den tas bort med DELETE.
 */
import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import { avanza, fragaMarknad, gammaltTips } from './avanza.mjs';
import { vision } from './vision.mjs';
import { breda, modell, tillJarvis, tysta } from './modell.mjs';

const PORT = Number(process.env.STUB_PORT ?? 54999);
const databaser = new Map();

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idFor = (email) => {
  const h = createHash('sha256').update(email).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
/** Påhittade dagskurser till handelstestet: en våg ovanpå en stadig uppgång, olika för varje fond. */
const pahittadeKurser = (vag) => {
  const fas = vag.charCodeAt(vag.length - 8) % 7;
  const rader = ['date,adjClose'];
  for (let t = Date.UTC(1997, 9, 1), i = 0; t <= Date.UTC(2026, 11, 23); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 === 0 || d.toISOString().includes('-01-01')) continue;
    rader.push(`${d.toISOString().slice(0, 10)},${(100 * 1.0002 ** i * (1 + 0.15 * Math.sin(i / 160 + fas))).toFixed(4)}`);
    i++;
  }
  return rader.join('\n');
};
/** Den enda tvåfaktorskod som godtas. */
const KOD = '123456';
const faktorer = new Map();
const nere = new Set();
/** Det databasen själv fyller i. */
const FORVAL = {
  tips: () => TIPSFORVAL(),
  fragor: () => ({ skapad: new Date().toISOString(), trad: randomUUID(), forslag: null }),
  samtal: () => ({ skapad: new Date().toISOString(), trad: randomUUID(), forslag: null }),
  algoritmkonton: () => ({ skapad: new Date().toISOString(), start: 2000, takt: 7, pausad: false, senaste: null, kors_sedan: null }),
  konton: () => ({ saldo_satt: new Date().toISOString() }),
};
/** Som databasens funktion med samma namn, för det testerna behöver. */
function bokforHandel(db, { vaxelkurs, ...f }, nytt) {
  db.cashflows ??= [];
  db.holdings ??= [];
  if (db.cashflows.some((c) => c.id === f.id)) return null;
  let h = db.holdings.find((r) => r.id === f.holding_id);
  let anskaffning = f.amount / vaxelkurs;
  let vinst = null;
  if (nytt) db.holdings.push((h = { created_at: new Date().toISOString(), ...nytt }));
  else if (f.type === 'kop') {
    h.avg_cost = (h.quantity * h.avg_cost + anskaffning) / (h.quantity + f.antal);
    h.quantity += f.antal;
    h.konto_id ??= f.konto_id;
  } else {
    if (f.antal > h.quantity) return `Du har bara ${h.quantity} andelar att sälja.`;
    anskaffning = f.antal * h.avg_cost;
    vinst = f.amount - anskaffning * vaxelkurs;
    h.quantity -= f.antal;
    if (h.quantity === 0) {
      db.holdings = db.holdings.filter((r) => r !== h);
      for (const c of db.cashflows) if (c.holding_id === h.id) c.holding_id = null;
    }
  }
  db.cashflows.unshift({ ...f, note: null, till_konto_id: null, papper: h.name, holding_id: h.quantity ? h.id : null, anskaffning, vinst });
  return null;
}
function angraHandel(db, id) {
  const f = db.cashflows.find((c) => c.id === id);
  const h = db.holdings.find((r) => r.id === f.holding_id);
  if (h) {
    const tecken = f.type === 'salj' ? 1 : -1;
    const kvar = h.quantity + tecken * f.antal;
    if (kvar === 0) db.holdings = db.holdings.filter((r) => r !== h);
    else Object.assign(h, { avg_cost: (h.quantity * h.avg_cost + tecken * f.anskaffning) / kvar, quantity: kvar });
  }
  db.cashflows = db.cashflows.filter((c) => c !== f);
}
const TIPSFORVAL = () => ({ skapad: new Date().toISOString(), status: 'ny', status_dag: null });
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

      const tips = url.pathname.match(/^\/tips\/(.+)$/);
      if (tips) {
        const db = databas(idFor(decodeURIComponent(tips[1])));
        db.facitveckor = ['2026-06-01'];
        db.tips = [gammaltTips()];
        return svara({});
      }

      // Flyttar det simulerade kontot tio dagar bakåt, så att beställda köp får en kurs.
      if (url.pathname.startsWith('/stryk/')) {
        const db = databas(idFor(decodeURIComponent(url.pathname.slice(7))));
        for (const p of db.algoritmposter) if (p.status === 'vantar') Object.assign(p, { status: 'struken', salj_motiv: 'Nyhetssökningen var trasig.' });
        db.algoritmkonton[0].senaste = null;
        return svara({});
      }
      const algoritm = url.pathname.match(/^\/algoritm\/(.+)$/);
      if (algoritm) {
        const db = databas(idFor(decodeURIComponent(algoritm[1])));
        const bak = (d) => new Date(Date.parse(d) - 10 * 86_400_000).toISOString();
        for (const k of db.algoritmkonton ?? []) Object.assign(k, { skapad: bak(k.skapad), senaste: k.senaste && bak(k.senaste).slice(0, 10) });
        for (const p of db.algoritmposter ?? []) {
          p.beslutad = bak(p.beslutad).slice(0, 10);
          if (p.salj_beslutad) p.salj_beslutad = new Date(Date.parse(p.salj_beslutad) - 5 * 86_400_000).toISOString().slice(0, 10);
        }
        for (const b of [...(db.algoritmbetyg ?? []), ...(db.algoritmbredd ?? [])]) b.dag = bak(b.dag).slice(0, 10);
        return svara({ bredd: db.algoritmbredd ?? [], betyg: db.algoritmbetyg ?? [], facit: db.algoritmfacit ?? [], omgangar: db.algoritmomgangar ?? [], poster: db.algoritmposter ?? [] });
      }

      if (url.pathname.startsWith('/larande/')) {
        const db = databas(idFor(decodeURIComponent(url.pathname.slice(9))));
        db.algoritmbetyg = [5, 4, 3, 2, 1].flatMap((n) => {
          const dag = new Date(Date.now() - (n * 28 + 5) * 86_400_000).toISOString().slice(0, 10);
          return Array.from({ length: 10 }, (_, i) => ({
            id: randomUUID(), omgang: `o${n}`, dag, papper: String(5000 + i), namn: `Bolag ${i + 1}`, valuta: 'SEK', sannolikhet: 35 + i * 4, poang: 90 - i,
            skal: i % 2 ? 'rapport' : 'trend', utfall_7: 1, utfall_28: 3.4 - i, utfall_84: null,
          }));
        });
        return svara({});
      }
      if (url.pathname === '/breda') return svara(breda);
      if (url.pathname.startsWith('/breddfel/')) {
        const db = databas(idFor(decodeURIComponent(url.pathname.slice(10))));
        db.algoritmbredd = [{ id: randomUUID(), dag: iDag, status: 'kor', kors_sedan: new Date(Date.now() - 3_600_000).toISOString(), modell: null, kostnad: 0, rader: null, utfall_7: null, utfall_28: null, utfall_84: null }];
        return svara({});
      }
      if (url.pathname.startsWith('/bredd/')) {
        const db = databas(idFor(decodeURIComponent(url.pathname.slice(7))));
        db.algoritmbredd = [3, 2, 1].map((n) => {
          const rader = Array.from({ length: 28 }, (_, i) => [String(5000 + i), 'SEK', [70 - i, 72 - i, 68 - i], 40 + i]);
          return {
            id: randomUUID(), dag: new Date(Date.now() - (n * 28 + 5) * 86_400_000).toISOString().slice(0, 10), status: 'klar', kors_sedan: null, modell: 'x', kostnad: 0.2,
            rader, utfall_7: null, utfall_28: Object.fromEntries(rader.map(([p], i) => [p, i === 27 ? null : 5 - i + ((i + n) % 3)])), utfall_84: null,
          };
        });
        return svara({});
      }
      const aldre = url.pathname.match(/^\/aldre\/(.+)$/);
      if (aldre) {
        const db = databas(idFor(decodeURIComponent(aldre[1])));
        const rad = (dag, o) => ({ id: randomUUID(), trad: randomUUID(), skapad: `2025-${dag}T12:00:00+00:00`, belopp: {}, kallor: [], ...o });
        const trad = randomUUID();
        db.fragor = [rad('01-05', { papper: '1', typ: 'aktie', namn: 'Bolag 1', fraga: 'Är den dyr?', svar: 'Ja, mot gruppen.', bedomning: 'vanta', kurs: 100, valuta: 'SEK' })];
        db.samtal = [
          ...Array.from({ length: 44 }, (_, i) => rad('02-01', { skapad: `2025-02-01T12:00:${String(i).padStart(2, '0')}+00:00`, fraga: `Gammal fråga ${i + 1}`, svar: 'Ett svar.' })),
          rad('03-01', { trad, fraga: 'Vilken fond är störst?', svar: 'Indexfonden, med {{innehav.1.varde}}.', belopp: { 'innehav.1.varde': 4321 } }),
          rad('03-02', { trad, fraga: 'Och den minsta?', svar: 'Skogsfonden.' }),
        ];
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

      // Den andra ägaren ändrar målet från sitt konto.
      if (url.pathname.startsWith('/kollegan/')) {
        for (const m of databas(idFor(decodeURIComponent(url.pathname.slice(10)))).mal) m.ordervarde = 2_400_000;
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

      if (url.pathname.startsWith('/anthropic')) return modell(kropp, res);
      if (url.pathname.startsWith('/tyst/')) {
        tysta[req.method === 'DELETE' ? 'delete' : 'add'](url.pathname.slice(6));
        return svara({});
      }
      // Det Jarvis fick läsa, per fråga, så att testerna kan leta efter det som inte får vara med.
      if (url.pathname.startsWith('/jarvis/')) return svara(tillJarvis.get(decodeURIComponent(url.pathname.slice(8))) ?? null);

      // Riksbanken nekar alltid i testerna, så reserven är det som provas.
      if (url.pathname.startsWith('/riksbank')) return svara({ message: 'Rate limit is exceeded.' }, 429);
      if (url.pathname.startsWith('/tiingo/')) {
        if (req.headers.authorization !== 'Token tiingonyckel') return svara({ detail: 'Invalid token.' }, 401);
        return res.end(pahittadeKurser(url.pathname));
      }
      if (url.pathname.startsWith('/ecb')) {
        res.setHeader('content-type', 'text/xml');
        if (url.pathname.endsWith('-hist.xml')) {
          return res.end('<Cube time="1999-01-04"><Cube currency="USD" rate="1.1"/><Cube currency="SEK" rate="11"/><Cube currency="NOK" rate="10"/><Cube currency="DKK" rate="7.5"/></Cube>');
        }
        return res.end(
          '<Cube><Cube time="2026-12-23"><Cube currency="USD" rate="1.1"/><Cube currency="SEK" rate="11"/>' +
            '<Cube currency="NOK" rate="10"/><Cube currency="DKK" rate="7.5"/></Cube></Cube>',
        );
      }

      if (url.pathname.startsWith('/vision')) {
        const fil = vision(url.pathname);
        return fil ? res.end(fil) : svara({}, 404);
      }

      if (url.pathname.startsWith('/avanza')) {
        const svar = avanza(url.pathname.slice(7), kropp, url.searchParams);
        return svara(svar ?? {}, svar ? 200 : 404);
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
      if (tabell === 'far_hubben') return svara(!krav.email.startsWith('kollega'));
      if (tabell === 'synka_hubben') {
        const bolag = db.companies.find((c) => c.id === kropp.p_bolag);
        bolag.hubb_synkad_at = new Date().toISOString();
        for (const [t, nya] of [['deals', kropp.p_affarer], ['fixed_costs', kropp.p_kostnader]]) {
          db[t] = (db[t] ?? []).filter((r) => r.ursprung !== 'crm');
          for (const r of nya) db[t].push({ id: randomUUID(), company_id: bolag.id, ursprung: 'crm', ...r });
        }
        return svara(null);
      }
      if (tabell === 'bokfor_handel') {
        const fel = bokforHandel(db, kropp.p_flode, kropp.p_nytt);
        return fel ? svara({ message: fel }, 400) : svara(null);
      }
      if (tabell === 'angra_handel') return svara(angraHandel(db, kropp.p_id) ?? null);
      if (tabell === 'skriv_algoritmomgang') {
        const omgang = randomUUID();
        const skapad = new Date().toISOString();
        (db.algoritmomgangar ??= []).unshift({ id: omgang, skapad, ...kropp.p_omgang });
        const tomt = Object.fromEntries(['kop_dag', 'kop_kurs', 'kop_vaxel', 'kop_avgift', 'antal', 'salj_beslutad', 'salj_motiv', 'salj_dag', 'salj_kurs', 'salj_vaxel', 'salj_avgift', 'salj_orsak'].map((k) => [k, null]));
        for (const k of kropp.p_kop) (db.algoritmposter ??= []).push({ id: randomUUID(), omgang, skapad, beslutad: kropp.p_dag, status: 'vantar', ...tomt, ...k });
        for (const s of kropp.p_salj) Object.assign(db.algoritmposter.find((p) => p.id === s.id), { status: 'saljs', salj_beslutad: kropp.p_dag, salj_motiv: s.motiv });
        for (const b of kropp.p_betyg) (db.algoritmbetyg ??= []).push({ id: randomUUID(), omgang, skapad, dag: kropp.p_dag, utfall_7: null, utfall_28: null, utfall_84: null, ...b });
        for (const f of kropp.p_facit) (db.algoritmfacit ??= []).push({ id: randomUUID(), omgang, skapad, ...f });
        Object.assign(db.algoritmkonton[0], { senaste: kropp.p_dag, kors_sedan: null });
        return svara(omgang);
      }
      if (tabell === 'ta_algoritmbredd') {
        const rader = (db.algoritmbredd ??= []);
        const rad = rader.find((r) => r.dag === kropp.p_dag);
        if (rad && (kropp.p_auto || rad.status !== 'fel')) return svara(null);
        if (rad) Object.assign(rad, { status: 'kor', kors_sedan: new Date().toISOString() });
        else rader.push({ id: randomUUID(), dag: kropp.p_dag, status: 'kor', kors_sedan: new Date().toISOString(), modell: null, kostnad: 0, rader: null, utfall_7: null, utfall_28: null, utfall_84: null });
        return svara((rad ?? rader.at(-1)).id);
      }
      if (tabell === 'mat_algoritmbetyg') {
        for (const { id, ...u } of kropp.p_rader) {
          const b = db.algoritmbetyg.find((r) => r.id === id);
          for (const [k, v] of Object.entries(u)) b[k] ??= v;
        }
        return svara(kropp.p_rader.length);
      }
      if (tabell === 'skriv_marknad') {
        db.marknad = (db.marknad ?? []).filter((r) => r.slag !== kropp.p_slag);
        for (const r of kropp.p_rader) db.marknad.push({ ...r, slag: kropp.p_slag, uppdaterad: new Date().toISOString() });
        return svara(kropp.p_rader.length);
      }
      if (tabell === 'marknadslage') {
        const grupper = Object.groupBy(db.marknad ?? [], (r) => `${r.slag}|${r.grupp}`);
        return svara(
          Object.values(grupper).map((g) => ({
            slag: g[0].slag, grupp: g[0].grupp, antal: g.length, bedomda: g.filter((r) => r.poang !== null).length,
            uppdaterad: g[0].uppdaterad,
          })),
        );
      }
      // Förenklat: sökningen och urvalet provas på riktigt i test/db/kontroll.sql.
      if (tabell === 'samtalslista' || tabell === 'samtalsminne') {
        const alla = [
          ...(db.samtal ?? []).map((r) => ({ ...r, sort: 'jarvis', grupp: r.trad, namn: null, typ: null })),
          ...(db.fragor ?? []).map((r) => ({ ...r, sort: 'papper', grupp: r.papper, belopp: {} })),
        ];
        const text = (r) => `${r.namn ?? ''} ${r.fraga} ${r.svar}`.toLowerCase();
        if (tabell === 'samtalsminne') {
          const ord = kropp.p_fraga.toLowerCase().match(/\p{L}{5,}/gu) ?? [];
          return svara(alla.filter((r) => r.grupp !== kropp.p_trad && ord.some((o) => text(r).includes(o))).slice(-3));
        }
        const ord = kropp.p_sok.toLowerCase().split(/\s+/).filter(Boolean);
        return svara(
          Object.values(Object.groupBy(alla, (r) => r.grupp))
            .filter((g) => ord.every((o) => g.some((r) => text(r).includes(o))))
            .map((g) => {
              const { sort, grupp, typ, namn, fraga, svar, belopp, skapad } = g.findLast((r) => ord.every((o) => text(r).includes(o))) ?? g.at(-1);
              return { sort, id: grupp, typ, rubrik: namn ?? g[0].fraga, antal: g.length, senast: g.at(-1).skapad ?? skapad, fraga, svar, belopp: belopp ?? {} };
            })
            .filter((r) => !kropp.p_fore || r.senast < kropp.p_fore)
            .sort((a, b) => b.senast.localeCompare(a.senast))
            .slice(0, kropp.p_antal),
        );
      }
      if (tabell === 'facitveckor') return svara(db.facitveckor ?? []);
      if (tabell === 'poangens_facit') {
        return svara([1, 2, 3, 4, 5].map((f) => ({ slag: 'fond', femtedel: f, antal: 12, utveckling: 12 - f * 2 })));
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
        if (tabell === 'marknad') return svara(fragaMarknad(rader, url.searchParams));
        if (tabell === 'fragor') {
          const papper = url.searchParams.get('papper')?.slice(3);
          const trad = url.searchParams.get('trad')?.slice(3);
          return svara(rader.filter((r) => (!papper || r.papper === papper) && (!trad || r.trad === trad)).toReversed().slice(0, Number(url.searchParams.get('limit') ?? 1000)));
        }
        if (tabell === 'samtal') {
          const trad = url.searchParams.get('trad')?.slice(3);
          return svara(rader.filter((r) => !trad || r.trad === trad).toReversed().slice(0, Number(url.searchParams.get('limit'))));
        }
        if (tabell === 'algoritmbredd') {
          const dag = url.searchParams.get('dag')?.slice(3);
          return svara(rader.filter((r) => (!dag || r.dag === dag) && (!id || r.id === id)).sort((a, b) => a.dag.localeCompare(b.dag)));
        }
        // Som databasen: högst 1 000 rader, utan att säga till.
        const fran = Number(url.searchParams.get('offset') ?? 0);
        return svara(rader.slice(fran, fran + 1000));
      }
      if (req.method === 'POST') {
        const nya = [kropp].flat().map((r) => ({ id: randomUUID(), created_at: new Date().toISOString(), ...FORVAL[tabell]?.(), ...r }));
        // Upsert skickas också som POST: en rad med känt id skrivs över.
        for (const ny of nya) {
          const gammal = rader.find((r) => r.id === ny.id || (tabell === 'kapital_historik' && r.dag === ny.dag));
          if (gammal) Object.assign(gammal, ny, { created_at: gammal.created_at });
          else rader.push(ny);
        }
        return svara(ettObjekt ? nya[0] : nya, 201);
      }
      if (req.method === 'PATCH' && tabell === 'algoritmkonton') {
        // Låset tas bara om dagens omgång inte är körd.
        const far = !kropp.kors_sedan || rader.filter((r) => !r.kors_sedan && r.senaste !== iDag);
        const mina = far === true ? rader : far;
        for (const r of mina) Object.assign(r, kropp);
        return svara(mina);
      }
      if (req.method === 'PATCH') {
        for (const r of rader) if (r.id === id) Object.assign(r, kropp);
        return svara([]);
      }
      if (req.method === 'DELETE') {
        if (tabell === 'samtal') {
          db.samtal = rader.filter((r) => r.trad !== url.searchParams.get('trad').slice(3));
          return svara([]);
        }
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
