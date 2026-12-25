import {
  flattenItems,
  isOpen,
  spendByCategory,
  spendByTier,
  summarize,
  summarizeBusiness,
  valuate,
  weeklyLoad,
  type Vaxelkurser,
} from '../analytics.ts';
import { flyttaManad, kostnaderPerManad } from '../fastakostnader.ts';
import { meta, TIER_META } from '../food.ts';
import { COST_META } from '../foretag.ts';
import { cashPaKonton, medCash } from '../konton.ts';
import { aktuelltMal, mallage } from '../mal.ts';
import type { Papper } from '../marknad/papper';
import { papperrad } from '../marknad/tipsfraga.ts';
import { batterimarken, HUVUDPRODUKTER, MINST_AVGJORDA, perGrupp, PRODUKT_META, vunnaPerManad } from '../saljanalys.ts';
import { avkastning, insattPerManad, vardekurva } from '../sparande.ts';
import type { Deal, FixedCost, HubState, Tips } from '../types';
import { today } from '../utils.ts';
import type { Belopp } from './belopp';

/**
 * Det Jarvis får läsa innan den svarar: hela läget i andelar, index, antal och
 * procent. Kronorna ligger bredvid, i `belopp`, och går aldrig till modellen.
 * Kunder, säljare, egna namn på kostnader och mål, och tankarna är inte med.
 */

export interface Jarvisdata {
  state: HubState;
  kurser: Vaxelkurser;
  idag: string;
  /** Bolaget som visas i appen. */
  foretag?: string;
  /** Listornas siffror om de papper som ägs, per ISIN. */
  marknad: Map<string, Papper>;
  tips: Tips[];
  /** Sektorer, länder och bolag genom fonderna, färdiga rader. */
  genomlysning: string[];
}

export interface Underlag {
  text: string;
  belopp: Belopp;
}

const tal = (v: number, d = 0) => v.toLocaleString('sv-SE', { maximumFractionDigits: d }).replace('−', '-');
const procent = (v: number | undefined, d = 0) => (v === undefined || !Number.isFinite(v) ? 'okänt' : `${tal(v, d)} %`);
const andring = (nu: number, forr: number) => {
  if (!(forr > 0)) return 'går inte att jämföra';
  const p = Math.round((nu / forr - 1) * 100);
  return p === 0 ? 'oförändrat' : `${p > 0 ? '+' : ''}${tal(p)} %`;
};
const andel = (del: number, av: number) => (av > 0 ? procent((del / av) * 100) : 'okänt');
const dagarFore = (dag: string, n: number) => new Date(Date.parse(`${dag}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** Så många månader bakåt visas, utöver den som pågår. */
const MANADER = 13;

export function jarvisunderlag(d: Jarvisdata): Underlag {
  const belopp: Belopp = {};
  const text = [
    `Dagens datum: ${d.idag}.`,
    ...kapitalet(d, belopp),
    ...bolaget(d, belopp),
    ...omvarlden(d),
    ...maten(d, belopp),
    ...kraften(d),
  ].join('\n');
  return { text, belopp };
}

function kapitalet({ state, kurser, idag, marknad, genomlysning }: Jarvisdata, belopp: Belopp): string[] {
  const varden = valuate(state.holdings, kurser).sort((a, b) => b.marketValue - a.marketValue);
  const cash = cashPaKonton(medCash(state.konton, state.cashflows, state.holdings, kurser));
  if (varden.length === 0 && cash.kanda === 0) return ['', '## Kapital', 'Inga innehav och inga konton är inlagda.'];
  const s = summarize(state.holdings, state.cashflows, kurser);
  const totalt = s.marketValue + cash.summa;
  const egna = avkastning(s, cash, state.cashflows, idag);

  belopp['kapital.innehav'] = s.marketValue;
  belopp['kapital.orealiserat'] = s.gain;
  if (cash.kanda > 0) belopp['kapital.cash'] = cash.summa;
  if (cash.okanda === 0) belopp['kapital.totalt'] = totalt;
  const rader = [
    '',
    '## Kapital',
    `Belopp: ${cash.okanda === 0 ? '{{kapital.totalt}} (allt), ' : ''}{{kapital.innehav}}, ${cash.kanda > 0 ? '{{kapital.cash}}, ' : ''}{{kapital.orealiserat}} (vinst på det som ägs nu).`,
    cash.kanda + cash.okanda === 0
      ? 'Inga konton är inlagda, så cashen är okänd.'
      : cash.okanda > 0
        ? `Cashen är okänd på ${cash.okanda} av ${cash.kanda + cash.okanda} konton: insättningar saknas.`
        : `Cash: ${andel(cash.summa, totalt)} av allt.`,
    varden.length ? `Innehaven är tillsammans ${tal(s.gainPct, 1)} % mot vad de kostade.` : 'Inga innehav.',
  ];
  if (egna.stammer) {
    belopp['kapital.vinst'] = egna.vinst;
    belopp['kapital.insatt'] = egna.insatt;
    rader.push(`Vinst på egna insatta pengar: ${procent(egna.procent, 1)}. Belopp: {{kapital.vinst}}, {{kapital.insatt}}.`);
  } else {
    rader.push('Insättningarna förklarar inte allt som ägs, så vinsten på egna pengar och kurvan över tid går inte att räkna ut. Insättningar läggs in under Kapital, Konton.');
  }

  if (varden.length) {
    rader.push('', '### Innehaven, störst först', 'Belopp per innehav: {{innehav.N.varde}} och {{innehav.N.vinst}}, där N är numret.');
    varden.forEach((v, i) => {
      const h = v.holding;
      belopp[`innehav.${i + 1}.varde`] = v.marketValue;
      if (v.hasPrice) belopp[`innehav.${i + 1}.vinst`] = v.gain;
      rader.push(
        `${i + 1}. ${h.name}, ${andel(v.marketValue, s.marketValue)} av innehaven, ${h.currency}, ${
          v.hasPrice ? `${tal(v.gainPct, 1)} % mot köpet, utan valutans rörelse${h.lastPriceAt ? `, kurs från ${h.lastPriceAt.slice(0, 10)}` : ''}` : 'kurs saknas'
        }.`,
      );
      const p = h.isin ? marknad.get(h.isin) : undefined;
      if (p) rader.push(`   Pappret självt: ${papperrad(p, idag).replace(/^- id \d+ · /, '')}`);
    });
  }
  rader.push(...(genomlysning.length ? ['', ...genomlysning] : []));

  if (egna.stammer) {
    // Insättningar räknas bort, annars ser varje månadssparande ut som avkastning.
    const kurva = vardekurva(state.kapitalhistorik, state.cashflows).filter((p) => p.varde > 0);
    let index = 100;
    const punkter = kurva.map((p, i) => {
      const f = kurva[i - 1];
      if (f) index *= (p.varde - (p.insatt - f.insatt)) / f.varde;
      return { dag: p.dag, index };
    });
    if (punkter.length > 1) {
      const steg = Math.max(1, Math.ceil(punkter.length / 14));
      const visas = punkter.filter((_, i) => (punkter.length - 1 - i) % steg === 0);
      rader.push('', `Portföljen över tid, insättningar borträknade, 100 = ${punkter[0].dag}: ${visas.map((p) => `${p.dag} ${tal(p.index, 1)}`).join(', ')}.`);
    }
  }
  const insatt = insattPerManad(state.cashflows, idag);
  if (insatt.length) {
    for (const m of insatt) belopp[`insatt.${m.manad}`] = m.belopp;
    rader.push(
      `Insatt minus uttaget finns per månad som {{insatt.ÅÅÅÅ-MM}}. Månader med insättning: ${insatt.filter((m) => m.belopp > 0).map((m) => m.manad).join(', ') || 'inga'}.`,
    );
  }
  return rader;
}

const iPeriod = (deals: Deal[], fran: string, till: string) =>
  deals.filter((x) => x.stangd && x.stangd.slice(0, 7) >= fran && x.stangd.slice(0, 7) <= till);

function bolaget({ state, idag, foretag }: Jarvisdata, belopp: Belopp): string[] {
  const bolag = state.companies.find((c) => c.id === foretag) ?? state.companies[0];
  if (!bolag) return [];
  const nu = idag.slice(0, 7);
  const deals = state.deals.filter((x) => x.companyId === bolag.id);
  const fasta = kostnaderPerManad(state.fixedCosts.filter((c) => c.companyId === bolag.id), nu);
  const rubrik = ['', `## Företaget ${bolag.namn}`];
  if (deals.length === 0 && fasta.length === 0) return [...rubrik, 'Inga affärer och inga kostnader är inlagda.'];

  const summera = (fran: string, till: string) =>
    summarizeBusiness(iPeriod(deals, fran, till), fasta.filter((c) => c.manad >= fran && c.manad <= till));
  const lagg = (nyckel: string, b: ReturnType<typeof summera>) => {
    belopp[`${nyckel}.ordervarde`] = b.omsattning;
    belopp[`${nyckel}.tb`] = b.tb;
    if (b.snittaffar !== undefined) belopp[`${nyckel}.snittaffar`] = b.snittaffar;
    if (b.fastaKostnader > 0) {
      belopp[`${nyckel}.fasta`] = b.fastaKostnader;
      belopp[`${nyckel}.resultat`] = b.resultat;
    }
  };
  /** Allt utom storleken på ordervärdet, som vyn runt om beskriver. */
  const nyckeltal = (b: ReturnType<typeof summera>) =>
    [
      `${b.antalVunna} vunna`,
      `${b.antalForlorade} förlorade`,
      `vinstfrekvens ${procent(b.vinstfrekvens)}`,
      `TG ${procent(b.tg)}`,
      b.fastaKostnader > 0 ? `fasta kostnader ${andel(b.fastaKostnader, b.omsattning)} av ordervärdet, marginal ${procent(b.resultatmarginal, 1)}` : 'fasta kostnader saknas, så resultatet är okänt',
      ...(b.antalUtanKostnad ? [`${b.antalUtanKostnad} utan känd kostnad, de ingår inte i TG`] : []),
    ].join(', ');

  const rader = [
    ...rubrik,
    ...(bolag.hubbSynkadAt ? [`Siffrorna hämtades ur bolagets eget system ${today(new Date(bolag.hubbSynkadAt))}.`] : []),
    'TB är ordervärdet minus rörliga kostnader, TG är TB i procent, marginal är TB minus fasta kostnader i procent av ordervärdet, före ränta och skatt.',
  ];

  const kanda = [...vunnaPerManad(deals, nu).map((m) => m.manad), ...fasta.map((c) => c.manad)].filter((m) => m <= nu).sort();
  const forsta = [flyttaManad(nu, -MANADER), kanda[0] ?? nu].sort().at(-1)!;
  const manader: string[] = [];
  for (let m = forsta; m <= nu; m = flyttaManad(m, 1)) manader.push(m);
  const per = manader.map((m) => ({ m, b: summera(m, m) }));
  const hela = per.slice(0, -1);
  const varde = hela.reduce((a, x) => a + x.b.omsattning, 0);
  const antal = hela.reduce((a, x) => a + x.b.antalVunna, 0);
  const index = (v: number | undefined, bas: number) => (v === undefined || !(bas > 0) ? 'okänt' : tal((v / bas) * 100));

  rader.push(
    '',
    '### Månad för månad',
    'Index 100 är snittet av de hela månaderna i listan. Belopp: {{bolag.ÅÅÅÅ-MM.X}}, där X är ordervarde, tb, snittaffar, fasta eller resultat.',
  );
  for (const { m, b } of per) {
    lagg(`bolag.${m}`, b);
    rader.push(
      `- ${m}${m === nu ? ` (pågår, till och med dag ${Number(idag.slice(8))})` : ''}: ordervärde index ${index(b.omsattning, varde / hela.length)}, snittaffär index ${index(b.snittaffar, varde / antal)}, ${nyckeltal(b)}`,
    );
  }

  const till = flyttaManad(nu, -1);
  const fran = flyttaManad(nu, -3);
  const senaste = summera(fran, till);
  const fore = summera(flyttaManad(nu, -6), flyttaManad(nu, -4));
  lagg('bolag.senaste3', senaste);
  lagg('bolag.fore3', fore);
  const iar = summera(`${nu.slice(0, 4)}-01`, nu);
  lagg('bolag.iar', iar);
  rader.push(
    '',
    '### Trenden',
    'Belopp: {{bolag.senaste3.X}}, {{bolag.fore3.X}} och {{bolag.iar.X}}, med samma X.',
    `De tre senaste hela månaderna, ${fran} till ${till}: ${nyckeltal(senaste)}.`,
    `De tre före dem: ${nyckeltal(fore)}.`,
    `Mellan perioderna: ordervärde ${andring(senaste.omsattning, fore.omsattning)}, TB ${andring(senaste.tb, fore.tb)}, snittaffär ${
      senaste.snittaffar && fore.snittaffar ? andring(senaste.snittaffar, fore.snittaffar) : 'går inte att jämföra'
    }, fasta kostnader ${andring(senaste.fastaKostnader, fore.fastaKostnader)}.`,
    `Hittills i år: ${nyckeltal(iar)}.`,
  );

  const allt = summarizeBusiness(deals, []);
  belopp['bolag.pipeline'] = allt.pipeline;
  belopp['bolag.ejFakturerat'] = allt.ejFakturerat;
  rader.push(
    `Öppna affärer nu: ${deals.filter(isOpen).length}, belopp {{bolag.pipeline}}. Vunnet men inte fakturerat: {{bolag.ejFakturerat}}, ${andel(allt.ejFakturerat, allt.omsattning)} av allt som vunnits.`,
    ...(allt.saljcykelDagar === undefined ? [] : [`Från öppnad till vunnen, median: ${tal(allt.saljcykelDagar)} dagar över ${allt.saljcykelAntal} affärer.`]),
  );

  rader.push(...vadSomSaljs(iPeriod(deals, fran, till), iPeriod(deals, flyttaManad(nu, -6), flyttaManad(nu, -4))));
  rader.push(...kostnadsslag(fasta.filter((c) => c.manad >= fran && c.manad <= till)));
  rader.push(...malet(state, bolag.id, deals, fasta, idag, belopp));
  return rader;
}

function vadSomSaljs(nu: Deal[], fore: Deal[]): string[] {
  const med = (deals: Deal[]) => {
    const kanda = deals.filter((x) => (x.status === 'vunnen' || x.status === 'fakturerad') && x.innehall);
    return { kanda: kanda.length, del: (p: (typeof HUVUDPRODUKTER)[number]) => andel(kanda.filter((x) => x.innehall!.produkter.includes(p)).length, kanda.length) };
  };
  const [a, b] = [med(nu), med(fore)];
  const rader: string[] = [];
  if (a.kanda > 0) {
    rader.push(
      '',
      `### Vad som säljs, tre senaste hela månaderna (${a.kanda} vunna affärer med känt innehåll, ${b.kanda} i perioden före)`,
      ...HUVUDPRODUKTER.map((p) => `- ${PRODUKT_META[p]} ingår i ${a.del(p)} av affärerna, före det i ${b.del(p)}`),
    );
    const marken = batterimarken(nu).slice(0, 5);
    if (marken.length) rader.push(`Batterimärken: ${marken.map((m) => `${m.namn} ${m.antalVunna} st`).join(', ')}.`);
  }
  const forr = new Map(perGrupp(fore, (x) => x.kalla).map((g) => [g.namn, g]));
  const avgjorda = (g?: { antalVunna: number; antalForlorade: number }) => (g ? g.antalVunna + g.antalForlorade : 0);
  const kallor = perGrupp(nu, (x) => x.kalla).sort((x, y) => avgjorda(y) - avgjorda(x)).slice(0, 6);
  if (kallor.length) {
    rader.push(
      '',
      `### Var affärerna kommer ifrån, samma perioder (under ${MINST_AVGJORDA} avgjorda är underlaget för litet)`,
      ...kallor.map((k) => {
        const f = forr.get(k.namn);
        return `- ${k.namn}: ${avgjorda(k)} avgjorda, ${procent(k.vinstfrekvens)} vunna${f ? `, före det ${avgjorda(f)} avgjorda och ${procent(f.vinstfrekvens)}` : ''}`;
      }),
    );
  }
  return rader;
}

function kostnadsslag(fasta: FixedCost[]): string[] {
  const summa = fasta.reduce((a, c) => a + c.belopp, 0);
  if (summa <= 0) return [];
  const per = new Map<string, number>();
  for (const c of fasta) per.set(COST_META[c.kategori], (per.get(COST_META[c.kategori]) ?? 0) + c.belopp);
  const rader = [...per].sort((a, b) => b[1] - a[1]).map(([namn, v]) => `${namn} ${andel(v, summa)}`);
  return ['', `Fasta kostnader, samma tre månader: ${rader.join(', ')}.`];
}

function malet(state: HubState, bolagId: string, deals: Deal[], fasta: FixedCost[], idag: string, belopp: Belopp): string[] {
  const mal = aktuelltMal(state.mal.filter((m) => m.companyId === bolagId), idag.slice(0, 7));
  if (!mal) return ['', 'Inget mål är satt för bolaget.'];
  const l = mallage(mal, deals, fasta, idag);
  Object.assign(belopp, { 'mal.mal': mal.ordervarde, 'mal.vunnet': l.vunnet, 'mal.kvar': l.kvar });
  if (l.takt) belopp['mal.taktPerManad'] = l.takt.varde;
  if (l.behov) belopp['mal.behovPerManad'] = l.behov.varde;
  if (l.prognos !== undefined) belopp['mal.prognos'] = l.prognos;
  // Namnet skickas inte: det brukar innehålla beloppet.
  return [
    '',
    `### Målet, ${mal.start} till ${mal.slut}`,
    'Belopp: {{mal.mal}}, {{mal.vunnet}}, {{mal.kvar}}, {{mal.taktPerManad}}, {{mal.behovPerManad}}, {{mal.prognos}}.',
    `Uppnått ${andel(l.vunnet, mal.ordervarde)} av målet med ${l.antal} affärer. ${procent(l.tid * 100)} av tiden har gått.`,
    ...(l.takt && l.behov
      ? [
          `Takten i dag är ${tal(l.takt.antal, 1)} affärer i månaden. Det krävs ${l.behov.antal === undefined ? 'okänt antal' : tal(l.behov.antal, 1)} i månaden, alltså ${tal(l.behov.varde / l.takt.varde, 1)} gånger dagens ordervärde.`,
        ]
      : []),
    ...(l.prognos === undefined ? [] : [`Håller takten i sig slutar det på ${andel(l.prognos, mal.ordervarde)} av målet.`]),
    ...(mal.marginal === undefined
      ? []
      : [
          `Marginalmål ${tal(mal.marginal, 1)} %, hittills ${procent(l.marginal, 1)}.${
            l.tgResten === undefined ? '' : ` Resten av affärerna behöver TG ${procent(l.tgResten)}, hittills är den ${procent(l.tg)}. Framtida fasta kostnader är ett antagande.`
          }`,
        ]),
    ...(l.tveksamma.length ? [`Kostnaderna ser ofullständiga ut för ${l.tveksamma.join(' och ')}, så resultatet där är troligen för högt.`] : []),
  ];
}

function omvarlden({ state, tips, idag }: Jarvisdata): string[] {
  const bild = state.omvarldsbild;
  const rader: string[] = [];
  if (bild) {
    const kalender = (bild.innehall?.kalender ?? []).filter((h) => h.datum >= idag).slice(0, 5);
    rader.push(
      '',
      `## Senaste omvärldsbilden i appen, från ${today(new Date(bild.skapad))}`,
      bild.text.slice(0, 1_500),
      ...(bild.innehall?.drivkrafter ?? []).slice(0, 5).map((x) => `- ${x.rubrik}: ${x.riktning}. ${x.orsak}`),
      ...(kalender.length ? [`Kommande: ${kalender.map((h) => `${h.datum} ${h.handelse}`).join('; ')}.`] : []),
    );
  }
  const senaste = tips.filter((t) => t.omgang === tips[0].omgang);
  if (senaste.length) {
    const STATUS = { ny: 'inte tagit ställning', bevakad: 'bevakas', kopt: 'köpt', avfardad: 'avfärdat' } as const;
    rader.push(
      '',
      `## Senaste köptipsen i appen, från ${today(new Date(senaste[0].skapad))}`,
      ...senaste.map((t) => `- ${t.namn} (${t.slag}, ${STATUS[t.status]}): ${t.innehall.tes}`),
    );
  }
  return rader;
}

function maten({ state, idag }: Jarvisdata, belopp: Belopp): string[] {
  const fonster = (fran: number, till: number) =>
    state.receipts.filter((r) => r.purchasedAt > dagarFore(idag, fran) && r.purchasedAt <= dagarFore(idag, till));
  const [nu, fore] = [fonster(30, 0), fonster(60, 30)];
  if (nu.length + fore.length === 0) return ['', '## Mat', 'Inga kvitton de senaste 60 dagarna.'];
  const summa = (r: typeof nu) => r.reduce((a, x) => a + x.total, 0);
  belopp['mat.senaste30'] = summa(nu);
  belopp['mat.fore30'] = summa(fore);
  const rader = ['', '## Mat', `Senaste 30 dagarna: ${nu.length} kvitton, {{mat.senaste30}}. De 30 före: ${fore.length} kvitton, {{mat.fore30}}. Ändring ${andring(summa(nu), summa(fore))}.`];
  const varor = flattenItems(nu);
  const total = varor.reduce((a, v) => a + v.totalPrice, 0);
  if (total > 0) {
    const nivaer = spendByTier(varor);
    rader.push(
      `Fördelning: ${(['satsa', 'neutral', 'skar-ner'] as const).map((t) => `${TIER_META[t].label.toLowerCase()} ${andel(nivaer[t], total)}`).join(', ')}.`,
      `Mest på: ${spendByCategory(varor).slice(0, 6).map((k) => `${meta(k.category).label} ${procent(k.share * 100)}`).join(', ')}.`,
    );
  }
  return rader;
}

function kraften({ state, idag }: Jarvisdata): string[] {
  if (state.workouts.length === 0) return ['', '## Träning', 'Inga pass är loggade.'];
  const pass = [...state.workouts].sort((a, b) => b.date.localeCompare(a.date));
  const antal = pass.filter((w) => w.date > dagarFore(idag, 28)).length;
  return [
    '',
    '## Träning',
    `${antal} pass de senaste fyra veckorna. Senaste passet: ${pass[0].date}, ${pass[0].name}.`,
    `Per vecka: ${weeklyLoad(state.workouts).slice(-8).map((v) => `${v.week} ${v.sessions} pass, ${tal(v.volume)} kg lyft`).join('; ')}.`,
  ];
}
