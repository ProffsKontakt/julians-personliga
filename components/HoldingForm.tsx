'use client';

import { Button, List, ListInput, Sheet } from 'konsta/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { IconCheck, IconSparkle, IconWarning } from '@/components/icons';
import { Falt, Valj } from '@/components/falt';
import { cashtext } from '@/components/Kassafloden';
import { Kontoval, NYTT_KONTO } from '@/components/Konton';
import { Hinder, SparFel } from '@/components/sparning';
import { toSek } from '@/lib/analytics';
import { analyslank, arFond, kortnamn } from '@/lib/exponering';
import type { Soktraff } from '@/lib/fonder/kallor';
import { efterSaldot, medBelopp } from '@/lib/konton';
import { VALUTOR, type Kurssvar } from '@/lib/kurstolk';
import { useStore } from '@/lib/store';
import { talTillText, tolkaTal } from '@/lib/tal';
import {
  HOLDING_KINDS,
  type Currency,
  type Holding,
  type HoldingKind,
  type Konto,
} from '@/lib/types';
import { today, uid } from '@/lib/utils';

const EMPTY = {
  name: '',
  ticker: '',
  kind: 'aktie' as HoldingKind,
  quantity: '',
  avgCost: '',
  lastPrice: '',
  currency: 'SEK' as Currency,
  kontoId: '',
  tags: '',
  borsapiId: '' as string,
  borsapiNamn: '' as string,
  isin: '',
  /** Dagen en uppslagen kurs gäller. Tom när kursen är skriven för hand. */
  kursdag: '',
};

interface Bolagstraff {
  id: string;
  name: string;
  ticker: string | null;
  isin: string | null;
  sector: string | null;
  is_active: boolean;
}

async function hamta(url: string, signal: AbortSignal) {
  const res = await fetch(url, { signal });
  const svar = await res.json();
  if (!res.ok) throw new Error(svar.message ?? 'Sökningen misslyckades.');
  return svar;
}

export default function HoldingForm({
  opened,
  onClose,
  onSave,
  onHandel,
  initial,
  sok = '',
}: {
  opened: boolean;
  onClose: () => void;
  /** Ska ge `false` när innehavet inte gick att spara. */
  onSave: (holding: Holding, kop?: { date: string; amount: number }) => Promise<boolean>;
  onHandel: (typ: 'kop' | 'salj', holding: Holding) => void;
  initial?: Holding;
  /** Söks direkt när ett nytt innehav läggs in, till exempel från ett köptips. */
  sok?: string;
}) {
  const {
    state: { konton },
    valutor,
  } = useStore();
  const [form, setForm] = useState(() =>
    initial
      ? {
          name: initial.name,
          ticker: initial.ticker ?? '',
          kind: initial.kind,
          quantity: talTillText(initial.quantity),
          avgCost: talTillText(initial.avgCost),
          lastPrice: initial.lastPrice ? talTillText(initial.lastPrice) : '',
          currency: initial.currency,
          kontoId: konton.find((k) => k.id === initial.kontoId)?.id ?? '',
          tags: initial.tags.join(', '),
          borsapiId: initial.borsapiId ?? '',
          borsapiNamn: initial.borsapiNamn ?? '',
          isin: initial.isin ?? '',
          kursdag: '',
        }
      : EMPTY,
  );

  // En fond som inte är kopplad söks upp direkt på det namn den redan har.
  const [fraga, setFraga] = useState(() =>
    initial && arFond(initial) && !initial.isin ? initial.name : initial ? '' : sok,
  );
  const [nyttId] = useState(() => crypto.randomUUID());
  const [traffar, setTraffar] = useState<{ bolag: Bolagstraff[]; ovriga: Soktraff[] } | null>(null);
  const [soker, setSoker] = useState(false);
  const [sokFel, setSokFel] = useState<string | null>(null);
  const avbryt = useRef<AbortController | null>(null);

  // Bolagssökningen kostar API-kvot, så den går inte per tangenttryck.
  // 500 ms tystnad och minst två tecken innan något skickas.
  useEffect(() => {
    const q = fraga.trim();
    if (!opened || q.length < 2) {
      setTraffar(null);
      setSokFel(null);
      return;
    }
    const timer = setTimeout(async () => {
      avbryt.current?.abort();
      const controller = new AbortController();
      avbryt.current = controller;
      setSoker(true);
      setSokFel(null);
      // En fond finns aldrig hos BörsAPI. Den kvoten sparas till aktierna.
      const [ovriga, bolag] = await Promise.allSettled([
        hamta(`/api/fonder/sok?q=${encodeURIComponent(q)}`, controller.signal),
        form.kind === 'fond'
          ? { bolag: [] }
          : hamta(`/api/borsdata/bolag?q=${encodeURIComponent(q)}`, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      const hittade: Bolagstraff[] = bolag.status === 'fulfilled' ? bolag.value.bolag : [];
      const kanda = new Set(hittade.map((b) => b.isin));
      const andra: Soktraff[] =
        ovriga.status === 'fulfilled'
          ? ovriga.value.traffar.filter((t: Soktraff) => !kanda.has(t.isin))
          : [];
      const fel = [
        ...(ovriga.status === 'rejected' ? [ovriga.reason.message] : []),
        ...(ovriga.status === 'fulfilled' && ovriga.value.fel.length > 0
          ? [`${ovriga.value.fel.join(' och ')} svarade inte, så träffar kan saknas.`]
          : []),
        ...(bolag.status === 'rejected' && andra.length === 0 ? [bolag.reason.message] : []),
      ];
      setTraffar({ bolag: hittade, ovriga: andra });
      setSokFel(fel.length > 0 ? fel.join(' ') : null);
      setSoker(false);
    }, 500);
    return () => {
      clearTimeout(timer);
      avbryt.current?.abort();
      setSoker(false);
    };
  }, [fraga, opened, form.kind]);

  function stangSok() {
    setFraga('');
    setTraffar(null);
  }

  /** Fyller i kurs och valuta för det valda papperet, om man inte hunnit skriva själv. */
  async function slaUppKurs(isin: string) {
    const valuta = initial?.currency;
    const res = await fetch('/api/kurser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ papper: [{ nyckel: isin, isin, valuta }] }),
    }).catch(() => null);
    const svar: Kurssvar | null = res?.ok ? await res.json() : null;
    const k = svar?.kurser[0];
    if (!k) return;
    setForm((f) =>
      f.isin === isin && f.lastPrice === ''
        ? { ...f, currency: k.valuta, lastPrice: talTillText(k.kurs), kursdag: k.datum }
        : f,
    );
  }

  function valjBolag(t: Bolagstraff) {
    setForm((f) => ({
      ...f,
      name: t.name,
      ticker: t.ticker ?? f.ticker,
      kind: 'aktie',
      isin: t.isin ?? '',
      lastPrice: '',
      kursdag: '',
      borsapiId: t.id,
      borsapiNamn: t.name,
      tags: [
        ...new Set([
          ...f.tags.split(',').map((x) => x.trim()).filter(Boolean),
          ...(t.sector ? [t.sector] : []),
        ]),
      ].join(', '),
    }));
    if (t.isin) void slaUppKurs(t.isin);
    stangSok();
  }

  function valjTraff(t: Soktraff) {
    const valuta = VALUTOR.find((c) => c === t.kurs?.valuta);
    setForm((f) => ({
      ...f,
      name: kortnamn(t.namn),
      kind: t.typ === 'fond' && f.kind === 'etf' ? 'etf' : t.typ,
      isin: t.isin,
      borsapiId: '',
      borsapiNamn: '',
      ...(t.kurs && valuta
        ? { currency: valuta, lastPrice: talTillText(t.kurs.kurs), kursdag: t.kurs.datum }
        : { lastPrice: '', kursdag: '' }),
    }));
    if (!t.kurs || !valuta) void slaUppKurs(t.isin);
    stangSok();
  }

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  /** Är det ett nytt köp, eller något som redan låg där när appen togs i bruk? */
  const [betalat, setBetalat] = useState<'' | 'cash' | 'fanns'>('');
  const [kopdag, setKopdag] = useState(today());

  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const quantity = tolkaTal(form.quantity);
  const avgCost = tolkaTal(form.avgCost);
  const lastPrice = tolkaTal(form.lastPrice);

  const konto = konton.find((k) => k.id === form.kontoId);
  const harCash = !initial && (konto?.cash ?? 0) > 0;
  // Bara ett inskrivet belopp kan ha innehavet inräknat redan. Annars är det ett köp.
  const fragaKop = harCash && konto?.saldo !== undefined;
  const kostar =
    quantity !== undefined && avgCost !== undefined
      ? Math.round(toSek(quantity * avgCost, form.currency, valutor.kurser) * 100) / 100
      : undefined;
  const kop = harCash && (!fragaKop || betalat === 'cash');

  const otolkat = (falt: string, text: string) =>
    `${falt} "${text}" går inte att tolka. Skriv till exempel 1 250 eller 248,50.`;
  const hinder =
    form.name.trim() === ''
      ? 'Fyll i namn.'
      : form.quantity.trim() === ''
        ? 'Fyll i antal.'
        : quantity === undefined || quantity <= 0
          ? otolkat('Antalet', form.quantity)
          : form.avgCost.trim() === ''
            ? 'Fyll i GAV per andel.'
            : avgCost === undefined || avgCost < 0
              ? otolkat('GAV', form.avgCost)
              : form.lastPrice.trim() !== '' && (lastPrice === undefined || lastPrice <= 0)
                ? otolkat('Kursen', form.lastPrice)
                : form.kontoId === NYTT_KONTO
                  ? 'Skapa kontot först, eller välj ett som finns.'
                  : fragaKop && betalat === ''
                    ? 'Säg om innehavet är köpt för cashen på kontot.'
                    : kop && !kostar
                      ? 'Ett köp måste ha kostat något. Fyll i GAV.'
                      : kop && (!kopdag || kopdag > today())
                        ? 'Välj köpdag, senast i dag.'
                        : null;

  async function submit() {
    if (hinder !== null || quantity === undefined || avgCost === undefined) return;
    setSparar(true);
    setMisslyckades(false);
    const innehav: Holding = {
      // Ett köp bokförs med innehavets id. Annars sätter databasen det.
      id: initial?.id ?? (kop ? nyttId : uid('h')),
      kind: form.kind,
      name: form.name.trim(),
      ticker: form.ticker.trim() || undefined,
      quantity,
      avgCost,
      isin: form.isin || undefined,
      lastPrice,
      // Tidsstämpeln följer kursen: ändras bara taggarna är kursen lika gammal.
      lastPriceAt:
        lastPrice === undefined
          ? undefined
          : form.kursdag
            ? `${form.kursdag}T12:00:00Z`
            : lastPrice === initial?.lastPrice
              ? initial.lastPriceAt
              : new Date().toISOString(),
      currency: form.currency,
      // Utan konto behålls den gamla kontotypen. För ett nytt innehav gissas ingen.
      account: konton.find((k) => k.id === form.kontoId)?.typ ?? initial?.account ?? 'ANNAT',
      kontoId: form.kontoId || undefined,
      tags: form.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      createdAt: initial?.createdAt ?? new Date().toISOString(),
      borsapiId: form.borsapiId || undefined,
      borsapiNamn: form.borsapiNamn || undefined,
    };
    const ok = await onSave(innehav, kop ? { date: kopdag, amount: kostar! } : undefined);
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      <div className="p-4">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
        <h2 className="px-1 text-[20px] font-semibold text-white">
          {initial ? 'Ändra innehav' : 'Nytt innehav'}
        </h2>
        {initial && (
          <div className="mt-3 flex gap-2">
            <Button rounded onClick={() => onHandel('kop', initial)} className="btn-tron flex-1">
              Köp mer
            </Button>
            <Button rounded outline onClick={() => onHandel('salj', initial)} className="flex-1">
              Sälj
            </Button>
          </div>
        )}
        {initial && initial.kind !== 'krypto' && initial.kind !== 'ranta' && (
          <Link
            href={analyslank(initial)}
            className="mt-2 block py-2 text-center text-[15px] font-medium text-[var(--accent)]"
          >
            Analysera och fråga
          </Link>
        )}

        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
          <label
            htmlFor="sok-innehav"
            className="mb-2 block text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]"
          >
            Sök fond eller aktie
          </label>
          <input
            id="sok-innehav"
            value={fraga}
            onChange={(e) => setFraga(e.target.value)}
            placeholder="Global Trends, Investor, SE0000537680…"
            className="w-full rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-[16px] text-white outline-none placeholder:text-[var(--ink-3)] focus:border-[var(--accent)]/60"
          />

          {(form.isin || form.borsapiId) && (
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--accent)]">
              <IconCheck className="w-4 h-4" />
              Kopplat till {[form.borsapiNamn, form.isin].filter(Boolean).join(' · ')}
              <button
                type="button"
                className="ml-auto px-2 py-1 text-[var(--ink-2)]"
                onClick={() => setForm((f) => ({ ...f, isin: '', borsapiId: '', borsapiNamn: '' }))}
              >
                Koppla loss
              </button>
            </p>
          )}
          {soker && (
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--ink-3)]">
              <IconSparkle className="w-4 h-4 animate-pulse" /> Söker…
            </p>
          )}
          {sokFel && (
            <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-[var(--ink-2)]">
              <IconWarning className="w-4 h-4 shrink-0 text-[#ff6b4a]" />
              {sokFel}
            </p>
          )}
          {traffar && traffar.bolag.length + traffar.ovriga.length === 0 && !soker && !sokFel && (
            <p className="mt-2 text-[12px] text-[var(--ink-3)]">
              Ingen träff. Prova fondens hela namn eller ISIN. Fyller du i för hand fungerar allt
              utom automatisk kurs och exponering.
            </p>
          )}
          {traffar && traffar.bolag.length + traffar.ovriga.length > 0 && (
            <ul className="mt-2 max-h-72 divide-y divide-[var(--hair)] overflow-y-auto rounded-xl bg-white/[0.04]">
              {traffar.bolag.map((t) => (
                <Traffrad
                  key={t.id}
                  namn={t.name}
                  sub={['Aktie', t.ticker, t.sector, t.is_active ? null : 'avnoterad']
                    .filter(Boolean)
                    .join(' · ')}
                  onClick={() => valjBolag(t)}
                />
              ))}
              {traffar.ovriga.map((t) => (
                <Traffrad
                  key={t.isin}
                  namn={t.namn}
                  sub={t.sub}
                  varde={t.kurs && `${talTillText(t.kurs.kurs)} ${t.kurs.valuta}`}
                  onClick={() => valjTraff(t)}
                />
              ))}
            </ul>
          )}
        </div>

        <List strongIos insetIos className="!mt-3">
          <ListInput
            label="Namn"
            type="text"
            placeholder="Investor B"
            value={form.name}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('name', e.target.value)}
          />
          <ListInput
            label="Ticker (valfritt)"
            type="text"
            placeholder="INVE-B.ST"
            value={form.ticker}
            info="Behövs bara när innehavet inte är kopplat ovan. Då hämtas kursen på den."
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('ticker', e.target.value)}
          />
          <ListInput
            label="Typ"
            type="select"
            dropdown
            value={form.kind}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              set('kind', e.target.value as HoldingKind)
            }
          >
            {HOLDING_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </ListInput>
          <ListInput
            label="Antal"
            type="text"
            inputMode="decimal"
            placeholder="120"
            value={form.quantity}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('quantity', e.target.value)}
          />
          <ListInput
            label={`GAV per andel, ${form.currency}`}
            info={
              form.currency === 'SEK'
                ? undefined
                : `I ${form.currency}, inte i kronor. Visar banken kronor räknar du om med kursen du köpte för.`
            }
            type="text"
            inputMode="decimal"
            placeholder="248,50"
            value={form.avgCost}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('avgCost', e.target.value)}
          />
          <ListInput
            label={`Senaste kurs, ${form.currency} (valfritt)`}
            type="text"
            inputMode="decimal"
            placeholder="271,00"
            value={form.lastPrice}
            info="Hämtas automatiskt för det som är kopplat. Annars räknas innehavet till anskaffningsvärde."
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setForm((f) => ({ ...f, lastPrice: e.target.value, kursdag: '' }))
            }
          />
          <ListInput
            label="Valuta"
            type="select"
            dropdown
            value={form.currency}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              set('currency', e.target.value as Currency)
            }
          >
            {VALUTOR.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </ListInput>
          <ListInput
            label="Teman"
            type="text"
            placeholder="halvledare, USA, utdelning"
            value={form.tags}
            info="Kommaseparerat. Driver exponeringsvyn och marknadsbriefingen."
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('tags', e.target.value)}
          />
        </List>

        <div className="px-1 pb-4">
          <Kontoval
            label="Konto"
            tomt="Inget konto valt"
            value={form.kontoId}
            onChange={(id) => set('kontoId', id)}
          />
          {harCash && (
            <div className="mt-3 space-y-3">
              {fragaKop && (
                <Valj
                  label="Hur kom det dit?"
                  value={betalat}
                  onChange={(v) => setBetalat(v as typeof betalat)}
                  options={[
                    ['', 'Välj'],
                    ['cash', 'Köpt för cashen på kontot'],
                    ['fanns', 'Låg där redan, rör inte cashen'],
                  ]}
                />
              )}
              {kop && <Falt label="Köpdag" typ="date" value={kopdag} onChange={setKopdag} />}
              {kop && kostar !== undefined && kopdag && (
                <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                  {koptext(konto!, kostar, kopdag)}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="px-1 pb-4 [&>*]:mt-0">
          <Hinder text={hinder} />
          {misslyckades && <SparFel />}
        </div>

        <div className="flex gap-2 px-1 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button rounded outline onClick={onClose} className="flex-1">
            Avbryt
          </Button>
          <Button rounded onClick={() => void submit()} disabled={hinder !== null || sparar} className="btn-tron flex-[2]">
            {sparar ? 'Sparar…' : 'Spara'}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function koptext(konto: Konto, kostar: number, dag: string): string {
  const raknas = efterSaldot({ date: dag, skapad: new Date().toISOString() }, konto);
  return cashtext(raknas ? medBelopp(konto, konto.cash! - kostar) : konto, konto, raknas);
}

function Traffrad({
  namn,
  sub,
  varde,
  onClick,
}: {
  namn: string;
  sub: string;
  varde?: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left active:bg-white/[0.06]"
      >
        <span className="min-w-0">
          <span className="block text-[14px] text-white">{namn}</span>
          <span className="block truncate text-[11px] text-[var(--ink-3)]">{sub}</span>
        </span>
        {varde && <span className="tnum shrink-0 text-[13px] text-[var(--ink-2)]">{varde}</span>}
      </button>
    </li>
  );
}
