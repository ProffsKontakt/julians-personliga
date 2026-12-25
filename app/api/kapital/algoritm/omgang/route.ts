import type Anthropic from '@anthropic-ai/sdk';
import { gaVidare, ordnade } from '@/lib/algoritm/bredd';
import { dagensBredd } from '@/lib/algoritm/breddhamta';
import { affarsfacit, attStamma, BeslutSchema, betygen, granska, kontotext, kortCitat, stamtext, SYSTEM, turochretur, VERSION, type Kandidat } from '@/lib/algoritm/beslut';
import { dagsljus, KORTID, lasAlgoritmen } from '@/lib/algoritm/hamta';
import type { Post, Valuta } from '@/lib/algoritm/konto';
import { aktietaket, borsdag, larandet, larandetext, motIndex } from '@/lib/algoritm/larande';
import { lasLarandet } from '@/lib/algoritm/larhamta';
import { FONDER, INDEX, KRYPTO } from '@/lib/algoritm/utbud';
import { BESLUT, client, errorResponse, SNABB } from '@/lib/anthropic';
import { marknadsfakta } from '@/lib/avanza';
import { ForLangTid, sammanstall, sokAlla, type Uppdrag } from '@/lib/forskning';
import { MYNT } from '@/lib/krypto/mynt';
import { bolagsfakta, iTur } from '@/lib/marknad/hamta';
import { kortlista, type Papper } from '@/lib/marknad/papper';
import { papperrad } from '@/lib/marknad/tipsfraga';
import { kostnadssteg, summera, type Steg } from '@/lib/modellpris';
import { jsonMedPuls } from '@/lib/puls';
import type { Db } from '@/lib/repo';
import { requireUser, supabaseServer } from '@/lib/supabase/server';
import { teknikrader } from '@/lib/teknik/lage';
import { today } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 300;

const BUDGET = 270_000;
const SOKTID = 150_000;
const SAMMANSTALLNING = 95_000;
/** Bolagen delas på så många sökare, så att alla hinner granskas och inte bara de första. */
const GRUPPER = 3;
const BOLAGEN = 'Bolagen';
const VALUTOR = ['USD', 'EUR', 'SEK'];
const DYGN = 86_400_000;

/** En omgång: läs läget, sök nyheter, låt modellen föreslå och koden avgöra. */
export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (!auth.ok) return auth.response;
    const auto = ((await request.json().catch(() => null)) as { auto?: unknown } | null)?.auto === true;
    // Är alla börser stängda finns inget nytt att besluta om. Den som trycker själv får ändå.
    if (auto && !borsdag(today())) return Response.json({ kord: false });
    const db = await supabaseServer();
    const anthropic = client();

    const { data: konto, error } = await db.from('algoritmkonton').select('takt, pausad').maybeSingle();
    if (error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
    if (!konto || (auto && konto.pausad)) return Response.json({ kord: false });

    // Aktierna väljs ur den breda granskningen. Pågår den går det inte att välja än.
    if ((await dagensBredd(db, today(), KORTID)).pagar) {
      return Response.json({ error: 'pagar', message: 'Den breda granskningen pågår. Försök igen om ett par minuter.' }, { status: 409 });
    }

    // Den som får raden kör. En automatisk omgång som misslyckats provas inte igen förrän nästa dag.
    const senast = today(new Date(Date.now() - (auto ? konto.takt : 1) * DYGN));
    const lasFore = new Date(Date.now() - (auto ? 20 * 3_600_000 : KORTID)).toISOString();
    const tag = await db
      .from('algoritmkonton')
      .update({ kors_sedan: new Date().toISOString() })
      .eq('user_id', auth.userId)
      .or(`senaste.is.null,senaste.lte.${senast}`)
      .or(`kors_sedan.is.null,kors_sedan.lt.${lasFore}`)
      .select('id');
    if (tag.error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
    if (!tag.data?.length) {
      return auto
        ? Response.json({ kord: false })
        : Response.json({ error: 'redan', message: 'Dagens omgång är redan körd, eller så pågår den just nu.' }, { status: 409 });
    }
    return jsonMedPuls(
      omgang(db, anthropic).catch(async (e) => {
        // Den som trycker själv ska kunna försöka igen direkt. En automatisk väntar.
        if (!auto) await db.from('algoritmkonton').update({ kors_sedan: null }).eq('user_id', auth.userId);
        throw e;
      }),
    );
  } catch (e) {
    return errorResponse(e);
  }
}

/** Reserven när den breda granskningen saknas: drygt hälften på poäng, resten på styrka i kursen. */
function utanBredd(mojliga: Papper[]): Papper[] {
  const basta = kortlista(mojliga, 2, 14);
  const starka = mojliga
    .filter((p) => p.poang! >= 50 && p.tal.m3 > 0 && !basta.includes(p))
    .sort((a, b) => b.tal.m3 + (b.tal.ar1 ?? 0) / 4 - (a.tal.m3 + (a.tal.ar1 ?? 0) / 4));
  return [...basta, ...kortlista(starka.map((p, i) => ({ ...p, poang: 1000 - i })), 2, 10).map((p) => starka.find((s) => s.id === p.id)!)];
}

async function omgang(db: Db, anthropic: Anthropic): Promise<object> {
  const start = Date.now();
  const kvar = () => BUDGET - (Date.now() - start);
  const idag = today();
  const fran = today(new Date(start - 90 * DYGN));

  const [nu, { rader: bredd }] = await Promise.all([lasAlgoritmen(db), dagensBredd(db, idag, KORTID)]);
  // Hundra räcker även när många faller på branschtaket eller på priset.
  const marknaden = db.from('marknad').select('*').eq('slag', 'aktie').in('valuta', VALUTOR).not('poang', 'is', null);
  const lista = await (bredd ? marknaden.in('id', ordnade(bredd).slice(0, 100).map((r) => r[0])) : marknaden.order('poang', { ascending: false }).order('id').limit(900));
  if (!nu) throw new Error('Kontot är inte startat.');
  if (lista.error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
  if (lista.data.length === 0) throw new ForLangTid('Aktierna är inte inlästa än. Öppna Köptips och vänta tills listan är klar.');

  // Betygen mäts innan något beslutas, så att taket och det modellen läser om sig själv är dagens.
  const [{ betyg, facit }, index] = await Promise.all([lasLarandet(db, nu.vaxel), dagsljus('etf', INDEX)]);
  const larande = larandet(betyg);
  const tak = aktietaket(larande);
  const mot = (p: Post) => motIndex(p, index, nu.vaxel);
  const stammas = attStamma(nu.poster, facit, idag);

  const pris = (p: Papper) => p.kurs * nu.vaxel(p.valuta as Valuta, idag);
  // En aktie som är dyrare än taket går inte att köpa.
  const ryms = (p: Papper) => pris(p) <= tak.tak * nu.lage.varde * 0.95;
  const aktier = bredd ? gaVidare(bredd, lista.data as Papper[], ryms) : utanBredd((lista.data as Papper[]).filter(ryms));

  const agda = nu.lage.innehav.map((i) => i.post).filter((p) => p.typ !== 'krypto');
  const attLasa = [
    ...aktier.map((p) => ({ typ: 'aktie' as const, id: p.id })),
    ...Object.keys(FONDER).map((id) => ({ typ: 'etf' as const, id })),
    ...agda.map((p) => ({ typ: p.typ, id: p.papper })),
  ];
  const [ljus, bolag, fakta] = await Promise.all([
    iTur(attLasa, async ({ typ, id }) => [id, await dagsljus(typ, id).catch(() => [])] as const),
    iTur([...aktier.map((p) => p.id), ...agda.filter((p) => p.typ === 'aktie').map((p) => p.papper)], async (id) => [id, await bolagsfakta(id, fran)] as const),
    marknadsfakta([]),
  ]);
  const kurser = new Map(ljus);
  const om = new Map(bolag);
  const teknik = (id: string) => teknikrader(kurser.get(id) ?? []).map((r) => r.slice(2)).join('; ');
  const extra = (id: string) => [om.get(id), teknik(id)].filter(Boolean).map((r) => `\n  ${r}`).join('');

  const kandidater: Kandidat[] = [
    ...aktier.map((p) => ({ id: p.id, typ: 'aktie' as const, namn: p.namn, valuta: p.valuta as Valuta, pris: pris(p) })),
    ...Object.entries(FONDER).flatMap(([id, namn]) => {
      const sist = kurser.get(id)?.at(-1);
      return sist ? [{ id, typ: 'etf' as const, namn, valuta: 'EUR' as const, pris: sist.c * nu.vaxel('EUR', idag) }] : [];
    }),
    ...KRYPTO.map((id) => ({ id, typ: 'krypto' as const, namn: MYNT[id], valuta: 'USD' as const, pris: null })),
  ];
  const kontot = kontotext(nu.lage, nu.konto.start, nu.poster, idag);
  const aktierader = aktier.map((p) => `${papperrad(p, idag)}, köp och sälj kostar ${turochretur('aktie', p.valuta as Valuta)}${extra(p.id)}`).join('\n');
  const bakgrund = `Dagens datum: ${idag}. Ett litet handelskonto ska slå världsindex. Tidsramen är veckor till månader.

Säkra siffror, hämtade nyss. Sök inte efter dem igen:
${fakta || 'Källorna svarade inte.'}`;

  // Varannan rad, så att varje grupp får både höga poäng och starka kurser.
  const grupper = Array.from({ length: GRUPPER }, (_, i) => aktier.filter((_, j) => j % GRUPPER === i)).filter((g) => g.length > 0);
  const uppdrag: Uppdrag[] = [
    {
      namn: 'Nyheterna',
      sokningar: 7,
      fraga: `Vilka händelser de senaste två veckorna ändrar vinster, räntor eller efterfrågan framåt? För varje: datum, vad som hände,
hur kurserna redan reagerat, och vilka bolag eller branscher som påverkas i andra ledet utan att ha rört sig än. Ta med det viktigaste om
kryptomarknaden. Lista sist det som är inplanerat de närmaste fyra veckorna, med datum.`,
    },
    ...grupper.map((g, i) => ({
      namn: `${BOLAGEN} ${i + 1}`,
      sokningar: 5,
      fraga: `Granska bolagen nedan som en skeptiker. Vilka två eller tre har en nyhet, en rapport eller höjda prognoser de senaste
månaderna som kursen inte tycks ha tagit in? Säg datum, siffror och vad som talar emot. Står det något allvarligt i rubrikerna, som en
stämning eller en vinstvarning, så sök efter vad som hänt. Säg också vilka som ska väljas bort direkt.
${g.map((p) => `${papperrad(p, idag)}${om.get(p.id) ? `\n  ${om.get(p.id)}` : ''}`).join('\n')}`,
    })),
  ];
  if (nu.lage.innehav.length > 0) {
    uppdrag.push({
      namn: 'Innehaven',
      sokningar: 4,
      fraga: `Kontot äger det här. Håller teserna? Sök efter det som hänt sedan köpet, och pröva särskilt om något av det som skulle visa att
tesen är fel har inträffat.
${nu.lage.innehav.map(({ post: p }) => `- ${p.namn}, köpt ${p.kopDag}. Tes: ${p.motiv.tes} Fel om: ${p.motiv.fel}`).join('\n')}`,
    });
  }

  // Att läsa sökträffar är det mesta av arbetet och kräver minst. Den billiga modellen läser, den starka beslutar.
  const steg: Steg[] = [];
  const mat = (...a: Parameters<typeof kostnadssteg>) => void steg.push(kostnadssteg(...a));
  const { fynd: skrivet, kallor, citat, missade: tysta, obelagda } = await sokAlla(anthropic, bakgrund, uppdrag, Math.min(SOKTID, kvar() - SAMMANSTALLNING), {
    modell: SNABB, effort: 'high', kallor: 100, mat,
  });
  // Text utan en enda källa är minne eller en ursäkt, inte fynd. Den når aldrig den som beslutar.
  const fynd = skrivet.filter((f) => !obelagda.includes(f.namn));
  const missade = [...tysta, ...obelagda];
  // Föll en av bolagsgrupperna stoppas de bolagen ändå, eftersom ingen källa nämner dem. Föll alla köps inga aktier.
  const bolagsfall = missade.filter((n) => n.startsWith(BOLAGEN));
  const saknas = [...missade.filter((n) => n === 'Nyheterna'), ...(bolagsfall.length === grupper.length ? [BOLAGEN] : [])];
  if (fynd.length === 0) throw new ForLangTid('Sökningarna gav inget underlag med källor. Försök igen.');

  const underlag = `${bakgrund}

# Kontot
${kontot}
${agda.map((p) => `- ${p.namn}:${extra(p.papper)}`).join('\n')}

# Ditt facit
${larandetext(larande, facit.slice(-8).map((f) => f.lardom))}
Högst ${tak.tak * 100} % av kontot i en aktie. ${tak.varfor}
${stammas.length ? `\n# Att stämma av\n${stamtext(stammas, mot)}\n` : ''}
# Aktier att välja mellan
${bredd ? `De stod högst när en enklare modell betygsatte ${bredd.length} aktier på siffror och rubriker. Det är skälet till att de står här, inte ett skäl att köpa.\n` : ''}Poängen är bolagets plats bland sina likar, 0 till 100.
${aktierader}

# Börshandlade fonder, köp och sälj kostar ${turochretur('etf', 'EUR')}
${kandidater.filter((k) => k.typ === 'etf').map((k) => `- id ${k.id} · ${k.namn}: ${teknik(k.id)}`).join('\n')}

# Kryptovalutor, köp och sälj kostar ${turochretur('krypto', 'USD')}
${kandidater.filter((k) => k.typ === 'krypto').map((k) => `- id ${k.id} · ${k.namn}`).join('\n')}

${fynd.map((f) => `# ${f.namn}\n${f.text}`).join('\n\n')}
${saknas.length ? `\nSökningen ${saknas.join(' och ')} gav inget. Den här omgången går det bara att köpa börshandlade fonder.\n` : ''}${!saknas.length && bolagsfall.length ? `\n${bolagsfall.join(' och ')} gav inget. De bolagen har inga källor och går inte att köpa den här omgången.\n` : ''}
# Källor
${kallor.map((k, i) => `[${i + 1}] ${k.titel}${citat[i] ? `\n  Källans ord: ${kortCitat(citat[i])}` : ''}`).join('\n')}`;
  const svar = await sammanstall(anthropic, { system: SYSTEM, schema: BeslutSchema, underlag, tid: kvar(), mat, modell: BESLUT });

  const { kop, salj, stoppade } = granska(svar, kandidater, nu.poster, nu.lage, kallor.map((k, i) => ({ ...k, citat: citat[i] })), idag, saknas, tak.tak);
  // Betyg satta utan nyheter eller bolagssökningar mäter något annat än modellen, och sparas inte.
  const satta = saknas.length ? { rader: [], utan: [] } : betygen(svar, aktier);
  const stamda = affarsfacit(svar, stammas, mot);
  const kostnader = summera(steg);
  const kostnad = kostnader.reduce((a, s) => a + s.kostnad, 0);
  const { error } = await db.rpc('skriv_algoritmomgang', {
    p_omgang: {
      version: VERSION, modell: BESLUT, underlag, kostnad: Math.round(kostnad * 10_000) / 10_000,
      innehall: { laget: svar.laget, lardom: svar.lardom, avstod: svar.avstod.slice(0, 4), stoppade, kallor, missade, kostnader, aktietak: tak, utanBetyg: satta.utan, bredd: bredd?.length ?? null },
    },
    p_kop: kop,
    p_salj: salj,
    p_dag: idag,
    p_betyg: satta.rader,
    p_facit: stamda.map(({ motIndex: mot_index, ...f }) => ({ ...f, mot_index })),
  });
  if (error) throw new Error(`Omgången gick inte att spara: ${error.message}`);
  console.info('algoritm', { kop: kop.length, salj: salj.length, stoppade: stoppade.length, betyg: satta.rader.length, bredd: bredd?.length ?? null, facit: stamda.length, missade, kostnad, steg: JSON.stringify(kostnader), sekunder: Math.round((Date.now() - start) / 1000) });
  return { kord: true, kop: kop.length, salj: salj.length };
}
