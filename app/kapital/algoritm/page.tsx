'use client';

import { Block, Button } from 'konsta/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Larande from '@/components/algoritm/Larande';
import { LineChart } from '@/components/charts';
import Shell from '@/components/Shell';
import { Chip, GlassCard, Row, SectionTitle, StatTile, Tabs } from '@/components/ui';
import { BREDD, VIDARE } from '@/lib/algoritm/bredd-tal';
import type { Algoritmsvar, Omgang } from '@/lib/algoritm/hamta';
import { korOmgang } from '@/lib/algoritm/kor';
import { AVGIFT, HOGST_INNEHAV, HOGST_NYA, KRYPTOTAK, MINSTA_AFFAR, resultat, TAK, type Post } from '@/lib/algoritm/konto';
import { num, pct } from '@/lib/utils';

const usd = (v: number, d = 0) => `${num(v, d)}\u00a0$`;
const datum = (d: string) =>
  new Date(d.length > 10 ? d : `${d}T12:00:00Z`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Stockholm' });
const graf = (p: Post) => `/kapital/graf/${p.typ}/${p.papper}`;
const OVERTYGELSE = { hog: 'Hög övertygelse', medel: 'Medelhög övertygelse', lag: 'Låg övertygelse' } as const;
/** Så många avslut behövs innan träffsäkerheten säger något alls. */
const MINST_AVSLUT = 20;

export default function AlgoritmPage() {
  const [svar, setSvar] = useState<Algoritmsvar | null | undefined>(undefined);
  const [fel, setFel] = useState<string | null>(null);
  const [korNu, setKorNu] = useState<false | 'bredd' | 'omgang'>(false);
  const [omgangsfel, setOmgangsfel] = useState<string | null>(null);

  const fraga = useCallback(async (kropp: object) => {
    try {
      const res = await fetch('/api/kapital/algoritm', { method: 'POST', body: JSON.stringify(kropp) });
      const ut = await res.json();
      if (!res.ok) throw new Error(ut.message);
      setSvar(ut);
      setFel(null);
    } catch (e) {
      setFel(e instanceof Error && !(e instanceof TypeError) ? e.message : 'Kontot gick inte att läsa. Kontrollera uppkopplingen.');
    }
  }, []);
  useEffect(() => {
    void fraga({ gor: 'las' });
  }, [fraga]);

  const pagar = korNu || !!svar?.konto.kor;
  // En omgång kan ha startats av vakten eller från en annan telefon. Den syns när den är klar.
  useEffect(() => {
    if (!svar?.konto.kor || korNu) return;
    const id = setInterval(() => void fraga({ gor: 'las' }), 20_000);
    return () => clearInterval(id);
  }, [svar?.konto.kor, korNu, fraga]);

  const kor = async () => {
    setKorNu('bredd');
    setOmgangsfel(null);
    try {
      const ut = await korOmgang(false, () => setKorNu('omgang'));
      if (ut.error) setOmgangsfel(ut.message ?? 'Något gick fel. Försök igen.');
    } catch {
      setOmgangsfel('Anslutningen bröts. Det som hunnit börja görs klart ändå och syns här. Saknas dagens omgång om en stund, kör den igen.');
    }
    await fraga({ gor: 'las' });
    setKorNu(false);
  };

  return (
    <Shell title="Algoritmen" subtitle="Ett simulerat konto, inga riktiga pengar">
      <Block className="!mt-3 !mb-0 space-y-3">
        <Link href="/kapital" prefetch className="inline-block py-1 text-[14px] font-medium text-[var(--accent)]">
          Till Kapital
        </Link>
        {fel && (
          <GlassCard>
            <p role="alert" className="text-[14px] leading-relaxed text-white/75">{fel}</p>
            <button type="button" onClick={() => void fraga({ gor: 'las' })} className="mt-2 text-[14px] font-medium text-[var(--accent)]">
              Försök igen
            </button>
          </GlassCard>
        )}
        {svar === undefined && !fel && <p role="status" className="px-1 py-4 text-[14px] text-[var(--ink-2)]">Läser kontot och räknar av det som hänt…</p>}
        {svar === null && <Start starta={(takt) => fraga({ gor: 'starta', takt })} />}
        {svar && (
          <>
            <Kontot s={svar} />
            <GlassCard className="space-y-3">
              <Button rounded className="btn-tron" disabled={!!pagar} onClick={() => void kor()}>
                {pagar ? 'Omgången pågår' : 'Kör en omgång nu'}
              </Button>
              {pagar ? (
                <p role="status" className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                  {korNu === 'bredd'
                    ? `Steg 1 av 2: betygsätter ${BREDD} aktier. Det tar några minuter. Låt appen vara öppen tills steg 2 börjar.`
                    : `${korNu ? 'Steg 2 av 2: söker' : 'Söker'} nyheter om de högst betygsatta, prövar innehaven och beslutar. Det går klart även om du lämnar sidan.`}
                </p>
              ) : (
                <p className="tnum text-[13px] leading-relaxed text-[var(--ink-3)]">
                  Högst en om dagen. {svar.konto.senaste ? `Senast ${datum(svar.konto.senaste)}.` : 'Ingen är körd än.'}
                </p>
              )}
              {omgangsfel && <p role="alert" className="text-[13px] leading-relaxed text-[#ff8a6b]">{omgangsfel}</p>}
              <Tabs
                value={svar.konto.pausad ? 'paus' : svar.konto.takt === 1 ? '1' : '7'}
                onChange={(v) => void fraga(v === 'paus' ? { gor: 'andra', pausad: true } : { gor: 'andra', pausad: false, takt: Number(v) })}
                options={[['7', 'Varje vecka'], ['1', 'Börsdagar'], ['paus', 'Pausad']] as const}
              />
              <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                Nya beslut börjar när appen varit öppen i 15 sekunder, de dagar en börs är öppen. Låt den helst vara öppen några minuter: stängs den efter första steget tas besluten nästa gång du öppnar den samma dag. Stopp och beställda affärer räknas till rätt dag även om appen varit stängd.
              </p>
            </GlassCard>
            <Innehaven s={svar} />
            <Larande nyckel={svar.omgangar[0]?.id ?? ''} />
            {svar.omgangar.length > 0 && <Besluten omgangar={svar.omgangar} poster={svar.poster} />}
            <Avslutade poster={svar.poster} />
            <Regler />
          </>
        )}
      </Block>
    </Shell>
  );
}

function Start({ starta }: { starta: (takt: 1 | 7) => Promise<void> }) {
  const [takt, setTakt] = useState<'7' | '1'>('7');
  const [vantar, setVantar] = useState(false);
  return (
    <>
      <GlassCard accent hero className="space-y-3">
        <h2 className="text-[22px] leading-tight font-semibold text-white">2 000 dollar och ett mål</h2>
        <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
          Jarvis läser nyheterna, siffrorna och graferna, och köper det den tror stiger mest. Varje köp måste ha en tes, skäl med källor och något
          som visar att den hade fel. Du ser allt, och ingenting går att ändra i efterhand.
        </p>
        <Tabs value={takt} onChange={setTakt} options={[['7', 'Varje vecka'], ['1', 'Börsdagar']] as const} />
        <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
          Varje omgång kostar riktiga pengar hos Anthropic. På ett så litet konto är det mycket, och därför är varje vecka förvalet. Kostnaden visas här.
        </p>
        <Button
          rounded
          className="btn-tron"
          disabled={vantar}
          onClick={() => {
            setVantar(true);
            void starta(takt === '1' ? 1 : 7).finally(() => setVantar(false));
          }}
        >
          Starta kontot
        </Button>
        <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">Kontot går bara att starta en gång. Kunde man börja om skulle bara de bra försöken synas.</p>
      </GlassCard>
      <Regler />
    </>
  );
}

function Kontot({ s }: { s: Algoritmsvar }) {
  const { lage, konto } = s;
  const [kontot, index] = [lage.varde, lage.index].map((v) => (v / konto.start - 1) * 100);
  return (
    <>
      <GlassCard accent hero className="space-y-3">
        <div>
          <p className="tnum text-[34px] leading-none font-semibold text-white">{usd(lage.varde)}</p>
          <p className="tnum mt-2 text-[14px] text-[var(--ink-2)]">
            {pct(kontot)} sedan {datum(konto.dag)}. Världsindex {pct(index)}.
          </p>
        </div>
        {lage.kurva.length > 2 && (
          <LineChart
            format={(v) => usd(v)}
            namn={['Kontot', 'Världsindex']}
            data={lage.kurva.map((k) => ({ t: Date.parse(k.dag), value: k.varde, ref: k.index, label: datum(k.dag) }))}
          />
        )}
      </GlassCard>
      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Kontanter" value={usd(lage.kontanter)} hint={`${num((lage.kontanter / lage.varde) * 100)} % av kontot`} />
        <StatTile label="Betalt i avgifter" value={usd(lage.avgifter, 2)} hint="courtage, växling och spread" />
        <StatTile label="Största fallet" value={pct(lage.storstaFall)} hint={`index ${pct(lage.indexFall)}`} />
        <StatTile
          label="Riktig driftkostnad"
          value={usd(s.driftkostnad, 2)}
          hint={s.omgangar.length === 0 ? 'ingen omgång än' : `${s.omgangar.length} ${s.omgangar.length === 1 ? 'omgång' : 'omgångar'} hos Anthropic`}
        />
      </div>
      {s.driftkostnad > 0 && (
        <p className="tnum px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Driften ingår inte i kontots värde. Med den inräknad är utvecklingen {pct(((lage.varde - s.driftkostnad) / konto.start - 1) * 100)}.
        </p>
      )}
    </>
  );
}

function Innehaven({ s }: { s: Algoritmsvar }) {
  const vantar = s.poster.filter((p) => p.status === 'vantar');
  return (
    <>
      <SectionTitle>Innehav</SectionTitle>
      {s.lage.innehav.length + vantar.length === 0 ? (
        <GlassCard>
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            {s.omgangar.length === 0 ? 'Kontot ligger helt i kontanter tills den första omgången är körd.' : 'Inga innehav just nu. Allt ligger i kontanter.'}
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {s.lage.innehav.map((i) => (
            <Innehavskort
              key={i.post.id}
              post={i.post}
              hoger={usd(i.varde)}
              under={`${pct(i.utveckling)} · ${num(i.andel * 100)} % av kontot`}
              rad={
                i.post.status === 'saljs'
                  ? `Säljs vid nästa öppning. ${i.post.saljMotiv}`
                  : `Köpt ${datum(i.post.kopDag!)}. Säljs om kursen faller ${num(i.tillStopp)} % till.`
              }
            />
          ))}
          {vantar.map((p) => (
            <Innehavskort key={p.id} post={p} hoger={usd(p.belopp)} under="Beställt" rad="Köps till öppningen nästa handelsdag. Kursen är ännu okänd." />
          ))}
        </div>
      )}
    </>
  );
}

function Innehavskort({ post: p, hoger, under, rad }: { post: Post; hoger: string; under: string; rad: string }) {
  return (
    <GlassCard className="space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <Link href={graf(p)} prefetch={false} className="min-w-0 py-1 text-[16px] font-semibold text-white underline decoration-[var(--hair)] underline-offset-4">
          {p.namn}
        </Link>
        <span className="tnum shrink-0 text-right">
          <span className="block text-[16px] font-medium text-white">{hoger}</span>
          <span className="block text-[12px] text-[var(--ink-3)]">{under}</span>
        </span>
      </div>
      <p className="tnum text-[13px] leading-relaxed text-[var(--ink-2)]">{rad}</p>
      <Motivet post={p} />
    </GlassCard>
  );
}

function Motivet({ post: { motiv: m } }: { post: Post }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none py-1 text-[14px] leading-relaxed text-white/85">
        {m.tes} <span className="font-medium whitespace-nowrap text-[var(--accent)] group-open:hidden">Visa skälen</span>
      </summary>
      <div className="mt-2 space-y-2.5 text-[13px] leading-relaxed text-[var(--ink-2)]">
        <ul className="list-disc space-y-1 pl-4">
          {m.skal.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p>
          <span className="text-white">Fel om:</span> {m.fel}
        </p>
        <Chip>{`${OVERTYGELSE[m.overtygelse]}, ${m.dagar} dagar`}</Chip>
        <Kallor kallor={m.kallor} />
      </div>
    </details>
  );
}

const Kallor = ({ kallor }: { kallor: { titel: string; url: string }[] }) => (
  <ul className="space-y-1">
    {kallor.map((k) => (
      <li key={k.url}>
        <a href={k.url} target="_blank" rel="noreferrer" className="break-words text-[var(--accent)]">{k.titel}</a>
      </li>
    ))}
  </ul>
);

function Besluten({ omgangar, poster }: { omgangar: Omgang[]; poster: Post[] }) {
  const [antal, setAntal] = useState(3);
  const kop = (o: Omgang, struket: boolean) => poster.filter((p) => p.omgang === o.id && (p.status === 'struken') === struket);
  return (
    <>
      <SectionTitle>Besluten</SectionTitle>
      <div className="space-y-3">
        {omgangar.slice(0, antal).map((o) => {
          const { laget, lardom, avstod, stoppade, missade } = o.innehall;
          const nya = kop(o, false).map((p) => p.namn);
          const strukna = kop(o, true).map((p) => ({ namn: p.namn, varfor: p.saljMotiv ?? 'Pengarna räckte inte vid öppningen.' }));
          return (
            <GlassCard key={o.id} className="space-y-2.5">
              <h3 className="flex items-baseline justify-between gap-3 text-[15px] font-semibold text-white">
                {datum(o.skapad)}
                <span className="text-right text-[13px] font-normal text-[var(--ink-3)]">{nya.length ? `Köpte ${nya.join(', ')}` : 'Köpte inget'}</span>
              </h3>
              <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{laget}</p>
              {lardom && <p className="text-[14px] leading-relaxed text-[var(--ink-2)]"><span className="text-white">Lärdom:</span> {lardom}</p>}
              <Lista rubrik="Avstod" rader={avstod} />
              <Lista rubrik="Strukna köp" rader={strukna} />
              <Lista rubrik="Stoppades av reglerna" rader={stoppade} />
              {missade.length > 0 && <p className="text-[12px] text-[var(--ink-3)]">Sökningar som inte gav något: {missade.join(', ').toLowerCase()}.</p>}
              {typeof o.innehall.bredd === 'number' && <p className="tnum text-[12px] text-[var(--ink-3)]">Valde ur de högst betygsatta av {o.innehall.bredd} aktier.</p>}
              {o.innehall.bredd === null && <p className="text-[12px] text-[var(--ink-3)]">Den breda granskningen saknades. Aktierna valdes på poäng och kursutveckling i stället.</p>}
              <Omgangskostnad o={o} />
            </GlassCard>
          );
        })}
        {omgangar.length > antal && (
          <button type="button" onClick={() => setAntal((n) => n + 10)} className="px-1 py-2 text-[14px] font-medium text-[var(--accent)]">
            Visa äldre beslut
          </button>
        )}
      </div>
    </>
  );
}

/** Vad pengarna gick till. Äldre omgångar sparade bara summan. */
function Omgangskostnad({ o }: { o: Omgang }) {
  const steg = o.innehall.kostnader;
  const summa = <>Omgången kostade <span className="tnum">{usd(o.kostnad, 2)}</span>.</>;
  if (!steg?.length) return <p className="text-[12px] text-[var(--ink-3)]">{summa}</p>;
  return (
    <details className="group text-[12px] leading-relaxed text-[var(--ink-3)]">
      <summary className="cursor-pointer list-none py-1">
        {summa} <span className="font-medium whitespace-nowrap text-[var(--accent)] group-open:hidden">Visa vad som kostade</span>
      </summary>
      <ul className="mt-1 space-y-1.5">
        {steg.map((s) => (
          <li key={s.steg} className="flex justify-between gap-3">
            <span className="min-w-0">
              <span className="text-[var(--ink-2)]">{s.steg}</span>
              <span className="tnum block">
                {s.sokningar > 0 && `${s.sokningar} sökningar, `}läste {num(s.in / 1000)} tusen token, skrev {num(s.ut / 1000, 1)} tusen
              </span>
            </span>
            <span className="tnum shrink-0 text-[var(--ink-2)]">{usd(s.kostnad, 3)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

const Lista = ({ rubrik, rader }: { rubrik: string; rader: { namn: string; varfor: string }[] }) =>
  rader.length === 0 ? null : (
    <div className="text-[13px] leading-relaxed text-[var(--ink-2)]">
      <h4 className="text-white">{rubrik}</h4>
      <ul className="mt-1 space-y-1">
        {rader.map((r, i) => (
          <li key={i}>{r.namn}: {r.varfor}</li>
        ))}
      </ul>
    </div>
  );

function Avslutade({ poster }: { poster: Post[] }) {
  const klara = poster.filter((p) => p.status === 'stangd').reverse();
  if (klara.length === 0) return null;
  const vinster = klara.filter((p) => resultat(p) > 0).length;
  return (
    <>
      <SectionTitle>Avslutade affärer</SectionTitle>
      <GlassCard className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--hair)]">
          {klara.map((p) => (
            <li key={p.id}>
              <Row
                label={p.namn}
                sub={`${datum(p.kopDag!)} till ${datum(p.saljDag!)} · ${p.saljOrsak === 'stopp' ? 'stoppet löste ut' : p.saljMotiv}`}
                value={<span className={resultat(p) < 0 ? 'text-[#ff6b4a]' : ''}>{pct(resultat(p))}</span>}
              />
            </li>
          ))}
        </ul>
      </GlassCard>
      <p className="tnum px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
        {vinster} av {klara.length} med vinst, efter avgifter.
        {klara.length < MINST_AVSLUT && ` Under ${MINST_AVSLUT} avslut säger det ingenting om algoritmen.`}
      </p>
    </>
  );
}

function Regler() {
  return (
    <>
      <SectionTitle>Reglerna den inte kan bryta</SectionTitle>
      <GlassCard>
        <ul className="list-disc space-y-2 pl-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
          <li>Köpet får kursen vid öppningen nästa handelsdag, aldrig den som var känd när beslutet togs.</li>
          <li className="tnum">
            Aktier och fonder kostar {num(AVGIFT.courtage, 2)} % i courtage, minst {AVGIFT.minst} i papprets valuta, och {num(AVGIFT.vaxling, 2)} % i
            växling utanför dollar. Krypto kostar {num(AVGIFT.krypto, 1)} %. Därtill {num(AVGIFT.spread, 1)} % i spread. Det är antaganden om vad en vanlig kund betalar.
          </li>
          <li>Varje omgång börjar med att upp till {BREDD} av de största bolagen får betyg av en billig modell, tre gånger var. De {VIDARE} högsta går vidare, högst fem ur samma bransch.</li>
          <li>Aktier köps bara om modellen själv gett dem mer än 50 % chans att slå index. Håller inte betygen sänker koden taket för en aktie, vad modellen än tycker.</li>
          <li className="tnum">
            Högst {TAK.aktie * 100} % i en aktie, {TAK.etf * 100} % i en börshandlad fond, {TAK.krypto * 100} % i en kryptovaluta och {KRYPTOTAK * 100} % i krypto totalt.
            Minst {MINSTA_AFFAR} dollar per köp, högst {HOGST_NYA} köp per omgång och {HOGST_INNEHAV} innehav. Bara hela aktier.
          </li>
          <li>En aktie köps bara om minst en av källorna nämner bolaget. Ger nyhets- eller bolagssökningen inga källor köps bara börshandlade fonder den omgången.</li>
          <li>Varje innehav har ett stopp som följer kursen uppåt. Öppnar kursen under stoppet säljs det till den sämre kursen.</li>
          <li>Ingen belåning, ingen blankning. Appen lägger aldrig en riktig order.</li>
          <li>Jämförelsen är en global indexfond, köpt dagen efter starten med samma avgifter. Den får med utdelningarna, det gör inte aktierna på kontot.</li>
          <li>
            Några månader bevisar ingenting. En algoritm som verkligen är bra behöver ofta flera år innan det går att skilja från tur.
          </li>
          <li>Kurser från Avanza, Binance Vision och ECB.</li>
        </ul>
      </GlassCard>
    </>
  );
}
