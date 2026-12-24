'use client';

import { Block, Button } from 'konsta/react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Reglage, Valj } from '@/components/falt';
import { IconSparkle, IconWarning } from '@/components/icons';
import Sidopanel from '@/components/Sidopanel';
import { Chip, GlassCard, Row, SectionTitle } from '@/components/ui';
import { valuate } from '@/lib/analytics';
import { arFond, genomlysPortfolj } from '@/lib/exponering';
import { useFondinnehav } from '@/lib/fondsvar';
import { cashPaKonton } from '@/lib/konton';
import { HORISONT_MAX, HORISONT_MIN, horisonttext, type Tipsval } from '@/lib/marknad/tipsfraga';
import { utfall } from '@/lib/marknad/uppfoljning';
import { useStore } from '@/lib/store';
import type { Tips, Tipsstatus } from '@/lib/types';
import { kr, num, pct } from '@/lib/utils';
import { Hanvisning } from './Kallor';
import { Fakta, Rubrik, Text } from './Omvarldsvy';
import { avanza } from './Papperspanel';
import type { Tipslage } from './useTips';

const TRO = {
  hog: ['Hög övertygelse', 'var(--accent)'],
  medel: ['Medelhög övertygelse', 'var(--ink-2)'],
  lag: ['Låg övertygelse', 'var(--ink-3)'],
} as const;
export const STATUS: Record<Tipsstatus, string> = {
  ny: 'Nytt',
  bevakad: 'Bevakas',
  kopt: 'Köpt',
  avfardad: 'Inte för mig',
};

export default function Tipsvy({ lage }: { lage: Tipslage }) {
  const { state, ready, valutor, marknad } = useStore();
  const [val, setVal] = useState<Tipsval>({ slag: 'bada', horisont: [5, HORISONT_MAX], risk: 'medel' });
  const [laddar, setLaddar] = useState(false);
  const [fel, setFel] = useState<{ text: string; brots: boolean } | null>(null);
  /** När inget höll måttet sparas inget, och då finns svaret bara här. */
  const [inget, setInget] = useState<{ sammanfattning: string; avstod: { namn: string; varfor: string }[] } | null>(null);
  const [visad, setVisad] = useState<{ id: string; opened: boolean } | null>(null);

  const { svar } = useFondinnehav(state.holdings, ready);
  const varden = useMemo(() => valuate(state.holdings, valutor.kurser), [state.holdings, valutor]);
  const placerat = varden.reduce((a, v) => a + v.marketValue, 0);
  const totalt = placerat + cashPaKonton(state.konton).summa;

  const { tips, priser, index } = lage;
  const senaste = tips?.[0]?.omgang;
  const omgang = tips?.filter((t) => t.omgang === senaste) ?? [];
  const bevakade = tips?.filter((t) => t.omgang !== senaste && t.status === 'bevakad') ?? [];
  const vald = tips?.find((t) => t.id === visad?.id);

  async function hamta() {
    setLaddar(true);
    setFel(null);
    setInget(null);
    const genom = svar && placerat > 0 ? genomlysPortfolj(varden, svar) : null;
    // Andelar, aldrig kronor.
    const andelar = (rader: { label: string; value: number }[]) =>
      rader.slice(0, 12).map((r) => ({ namn: r.label, andel: r.value / placerat }));
    try {
      const res = await fetch('/api/kapital/tips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          val,
          innehav: varden
            .filter((v) => v.marketValue > 0)
            .map(({ holding: h, marketValue }) => ({
              namn: h.name,
              andel: marketValue / placerat,
              sort: arFond(h) ? 'fond' : 'aktie',
              valuta: h.currency,
            })),
          sektorer: genom ? andelar(genom.sektorer) : [],
          lander: genom ? andelar(genom.lander) : [],
        }),
      });
      const s = await res.json();
      if (s.error) setFel({ text: s.message, brots: false });
      else {
        if (s.antal === 0) setInget(s);
        if (!s.sparad) setFel({ text: 'Tipsen blev klara men gick inte att spara. Försök igen.', brots: false });
        await lage.lasOm();
      }
    } catch {
      setFel({ text: 'Anslutningen bröts, men tipsen görs klara på servern. Titta efter dem om en minut.', brots: true });
    } finally {
      setLaddar(false);
    }
  }

  const rad = (t: Tips) => {
    const u = utfall(t, priser.get(t.papper), index, valutor.kurser);
    return (
      <Row
        key={t.id}
        onClick={() => setVisad({ id: t.id, opened: true })}
        label={t.namn}
        sub={`Tips ${t.skapad.slice(0, 10)}`}
        value={u ? pct(u.tips) : '–'}
      />
    );
  };

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Hitta köp</SectionTitle>
      <GlassCard className="space-y-4">
        <Text>
          Listorna sållas på siffrorna. De bästa granskas mot nyheter, rapporter och insynsköp, och mot det du redan äger.
        </Text>
        <Valj
          label="Leta bland"
          value={val.slag}
          onChange={(v) => setVal({ ...val, slag: v as Tipsval['slag'] })}
          options={[['bada', 'Fonder och aktier'], ['fond', 'Bara fonder'], ['aktie', 'Bara aktier']]}
        />
        <Reglage
          label="Pengarna ligger"
          min={HORISONT_MIN}
          max={HORISONT_MAX}
          value={val.horisont}
          onChange={(horisont) => setVal({ ...val, horisont })}
          text={horisonttext(val.horisont)}
          enhet="år"
          streck={[1, 5, 10, 15, 20]}
        />
        <Valj
          label="Risk"
          value={val.risk}
          onChange={(v) => setVal({ ...val, risk: v as Tipsval['risk'] })}
          options={[['lag', 'Låg'], ['medel', 'Medel'], ['hog', 'Hög']]}
        />
        <Button rounded className="btn-tron" disabled={laddar || marknad.pagar} onClick={() => void hamta()}>
          <span className="flex items-center gap-2">
            <IconSparkle className={`h-5 w-5 ${laddar ? 'animate-pulse' : ''}`} />
            {laddar ? 'Granskar…' : 'Hitta köp'}
          </span>
        </Button>
        {(laddar || marknad.pagar) && (
          <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
            {laddar
              ? 'Det tar tre till fem minuter. Du kan låsa telefonen, tipsen sparas när de är klara.'
              : 'Listorna läses in först. Det tar en halv minut.'}
          </p>
        )}
      </GlassCard>

      {fel && (
        <GlassCard className="mt-3 flex items-start gap-3">
          <IconWarning className="h-5 w-5 shrink-0 text-[#ff6b4a]" />
          <div role="alert">
            <Text>{fel.text}</Text>
            {fel.brots && (
              <button
                type="button"
                onClick={() => void lage.lasOm()}
                className="mt-2 text-[14px] font-medium text-[var(--accent)]"
              >
                Titta efter
              </button>
            )}
          </div>
        </GlassCard>
      )}

      {inget && (
        <>
          <SectionTitle>Inget köp just nu</SectionTitle>
          <GlassCard accent>
            <Text className="text-white">{inget.sammanfattning}</Text>
          </GlassCard>
          <Avstod rader={inget.avstod} />
        </>
      )}

      {omgang.length > 0 && (
        <>
          <SectionTitle>Tips {omgang[0].skapad.slice(0, 10)}</SectionTitle>
          <GlassCard accent>
            {omgang[0].innehall.omgang.avkortad && (
              <p className="mb-2 text-[13px] text-[#ff6b4a]">En del av granskningen hann inte bli klar.</p>
            )}
            <Text className="text-white">{omgang[0].innehall.omgang.sammanfattning}</Text>
          </GlassCard>
          <div className="space-y-3 pt-3">
            {omgang.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setVisad({ id: t.id, opened: true })}
                className="tryck block w-full rounded-[22px] text-left"
              >
                <GlassCard className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <Rubrik>{t.namn}</Rubrik>
                    {t.status !== 'ny' && <span className="shrink-0 text-[13px] text-[var(--accent)]">{STATUS[t.status]}</span>}
                  </div>
                  <p className="text-[13px] text-[var(--ink-3)]">
                    {t.slag === 'fond' ? 'Fond' : 'Aktie'} · {t.grupp}
                  </p>
                  <Text>{t.innehall.tes}</Text>
                  <p className="tnum text-[14px] font-medium text-white">{storlek({ andel: t.innehall.andel, totalt })}</p>
                </GlassCard>
              </button>
            ))}
          </div>
          <Avstod rader={omgang[0].innehall.omgang.avstod} />
        </>
      )}

      {bevakade.length > 0 && (
        <>
          <SectionTitle>Bevakas från tidigare</SectionTitle>
          <GlassCard className="!p-0 overflow-hidden divide-y divide-[var(--hair)]">{bevakade.map(rad)}</GlassCard>
        </>
      )}

      <p className="px-1 pt-6 text-[12px] leading-relaxed text-[var(--ink-3)]">
        Ett tips kan vara fel. Därför följs varje tips upp under Facit mot en vanlig global indexfond.
      </p>

      <Sidopanel opened={(visad?.opened ?? false) && !!vald} onClose={() => setVisad((v) => v && { ...v, opened: false })} etikett={vald?.namn ?? ''}>
        {vald && <Tipskort tips={vald} lage={lage} totalt={totalt} />}
      </Sidopanel>
    </Block>
  );
}

function storlek({ andel, totalt }: { andel: number; totalt: number }): string {
  const text = `Högst ${num(andel, andel % 1 ? 1 : 0)} % av portföljen`;
  // Under tusen kronor är avrundningen större än rådet.
  return totalt * andel >= 100_000 ? `${text}, omkring ${kr(Math.round((totalt * andel) / 100_000) * 1_000)}` : text;
}

function Avstod({ rader }: { rader: { namn: string; varfor: string }[] }) {
  if (rader.length === 0) return null;
  return (
    <>
      <SectionTitle>Såg bra ut men valdes bort</SectionTitle>
      <GlassCard className="space-y-3">
        {rader.map((r) => (
          <div key={r.namn}>
            <p className="text-[14px] font-medium text-white">{r.namn}</p>
            <Text>{r.varfor}</Text>
          </div>
        ))}
      </GlassCard>
    </>
  );
}

function Tipskort({ tips: t, lage, totalt }: { tips: Tips; lage: Tipslage; totalt: number }) {
  const { valutor } = useStore();
  const [fel, setFel] = useState<string | null>(null);
  const i = t.innehall;
  const [tro, farg] = TRO[i.overtygelse];
  const u = utfall(t, lage.priser.get(t.papper), lage.index, valutor.kurser);

  const satt = async (status: Tipsstatus) => setFel(await lage.sattStatus(t.id, status));

  return (
    <div className="space-y-4">
      <header className="space-y-2">
        <h2 className="text-[24px] leading-tight font-bold text-white">{t.namn}</h2>
        <p className="text-[14px] text-[var(--ink-2)]">
          {t.slag === 'fond' ? 'Fond' : 'Aktie'} · {t.grupp}
          {t.poang !== undefined && ` · ${t.poang} poäng`}
        </p>
        <Chip color={farg}>{tro}</Chip>
      </header>
      <Text className="text-white">{i.tes}</Text>

      <Fakta rubrik="Storlek">{storlek({ andel: i.andel, totalt })}</Fakta>
      <Fakta rubrik="Så köper du">{i.sa}</Fakta>
      <Lista rubrik="Varför" rader={i.skal} />
      <Fakta rubrik="Vad den ger portföljen">{i.roll}</Fakta>
      <Lista rubrik="Risker" rader={i.risker} />
      <Fakta rubrik="Då gäller inte tipset längre">{i.andrar}</Fakta>

      <Fakta rubrik="Sedan tipset">
        {u
          ? `${pct(u.tips)} i kronor på ${u.dagar} dagar${u.index === null ? '' : `, indexfonden ${pct(u.index)}`}`
          : 'Dagens kurs saknas.'}{' '}
        Kursen då: {num(t.kurs, 2)} {t.valuta}, {t.kursdag}.
      </Fakta>

      <div className="space-y-2">
        <p className="micro">Vad gör du med det?</p>
        <div className="grid grid-cols-3 gap-2">
          {(['kopt', 'bevakad', 'avfardad'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={t.status === s}
              onClick={() => void satt(t.status === s ? 'ny' : s)}
              className="tryck rounded-2xl border px-2 py-3 text-[13px] font-medium"
              style={{
                color: t.status === s ? 'var(--accent)' : 'var(--ink-2)',
                borderColor: t.status === s ? 'var(--accent)' : 'var(--hair)',
              }}
            >
              {s === 'bevakad' ? 'Bevaka' : STATUS[s]}
            </button>
          ))}
        </div>
        {t.status === 'kopt' && (
          <Link
            href={`/kapital?kop=${encodeURIComponent(t.isin ?? t.namn)}`}
            className="inline-block py-2 text-[15px] font-medium text-[var(--accent)]"
          >
            Lägg in köpet i portföljen
          </Link>
        )}
        {fel && (
          <p role="alert" className="text-[13px] text-[#ff6b4a]">
            {fel}
          </p>
        )}
      </div>

      <Hanvisning nummer={i.kallista.map((_, n) => n + 1)} kallor={i.kallista} />
      <a
        href={avanza({ id: t.papper, slag: t.slag })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block py-2 text-[15px] font-medium text-[var(--accent)]"
      >
        Öppna hos Avanza
      </a>
    </div>
  );
}

function Lista({ rubrik, rader }: { rubrik: string; rader: string[] }) {
  return (
    <section className="space-y-2">
      <Rubrik>{rubrik}</Rubrik>
      <ul className="space-y-1.5">
        {rader.map((r) => (
          <li key={r} className="flex gap-2 text-[14px] leading-relaxed text-white/75">
            <span className="text-[var(--ink-3)]">·</span>
            <span>{r}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
