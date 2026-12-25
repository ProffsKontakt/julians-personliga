'use client';

import {
  AreaSeries, CandlestickSeries, createChart, createSeriesMarkers, HistogramSeries, LineSeries, LineStyle, PriceScaleMode,
  type IChartApi, type ISeriesApi, type LineData, type SeriesType, type Time, type UTCTimestamp, type WhitespaceData,
} from 'lightweight-charts';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { lagg, type Upplosning } from '@/lib/teknik/ljus';
import { heikin, installt, verktyget, type Ljus, type Serie, type Verktyg } from '@/lib/teknik/verktyg';
import { num, pct } from '@/lib/utils';
import { kurstext } from './kurstext';
import { KURS, MOT, NED, RUTNAT, TEXT, VERKTYGSFARGER } from './farger';
import { PUNKTER, Ritlager, type Punkt, type Ritning, type Ritsort } from './ritning';

export type Slag = 'ljus' | 'heikin' | 'linje' | 'yta';
export interface Valt {
  id: string;
  p: Record<string, number>;
}
export interface Markering {
  i: number;
  kop: boolean;
}

const verktygsnamn = (v: Verktyg, p: Record<string, number>) =>
  `${v.namn}${v.falt.length ? ` ${v.falt.map((f) => p[f.nyckel].toLocaleString('sv-SE')).join(', ')}` : ''}`;

interface Raknat {
  v: Verktyg;
  p: Record<string, number>;
  linjer: { namn: string; stil?: string; farg: string; serie: Serie }[];
}

export default function Graf({
  ljus,
  slag,
  log,
  upplosning,
  valda,
  mot,
  ritningar,
  ritar,
  onRitat,
  markeringar,
  namn,
}: {
  ljus: Ljus[];
  slag: Slag;
  log: boolean;
  upplosning: Upplosning;
  valda: Valt[];
  mot: { namn: string; ljus: Ljus[] } | null;
  ritningar: Ritning[];
  ritar: Ritsort | null;
  onRitat: (r: Ritning) => void;
  markeringar: Markering[];
  namn: string;
}) {
  const ram = useRef<HTMLDivElement>(null);
  const [graf, setGraf] = useState<IChartApi | null>(null);
  const [pekar, setPekar] = useState<number | null>(null);
  const [halv, setHalv] = useState<Punkt[]>([]);
  const klar = useRef<{ serie: ISeriesApi<SeriesType>; lager: Ritlager } | null>(null);
  const ner = useRef<{ x: number; y: number } | null>(null);

  const raknat = useMemo<Raknat[]>(() => {
    let paKurs = 0;
    return valda.flatMap(({ id, p: val }) => {
      const v = verktyget(id);
      if (!v) return [];
      const p = installt(v, val);
      const ut = v.rakna(ljus, p);
      const farg = v.plats === 'kurs' ? VERKTYGSFARGER[paKurs++ % VERKTYGSFARGER.length] : null;
      // I en egen ruta bär huvudlinjen accenten, och följeslagarna var sin färg.
      let nr = 0;
      const linjer = v.linjer.map((l) => ({
        namn: l.namn,
        stil: l.stil,
        serie: ut[l.nyckel],
        farg: farg ?? (l.stil === 'staplar' ? MOT : nr++ === 0 ? KURS : VERKTYGSFARGER[nr - 2]),
      }));
      return [{ v, p, linjer }];
    });
  }, [ljus, valda]);
  const motserie = useMemo(() => (mot ? lagg(ljus, mot.ljus) : null), [ljus, mot]);

  useEffect(() => {
    const g = createChart(ram.current!, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: TEXT,
        fontFamily: 'inherit',
        fontSize: 11,
        // Loggan sätter en egen stil som säkerhetsreglerna stoppar. Länken och texten står under grafen.
        attributionLogo: false,
        panes: { separatorColor: 'rgba(255,255,255,0.1)', separatorHoverColor: 'rgba(110,226,255,0.2)' },
      },
      grid: { vertLines: { color: RUTNAT }, horzLines: { color: RUTNAT } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, rightOffset: 4 },
      crosshair: {
        mode: 0,
        vertLine: { color: 'rgba(255,255,255,0.35)', labelBackgroundColor: '#1b2530' },
        horzLine: { color: 'rgba(255,255,255,0.35)', labelBackgroundColor: '#1b2530' },
      },
      // Ett finger uppåt eller nedåt rullar sidan, inte grafen.
      handleScroll: { vertTouchDrag: false },
      localization: { locale: 'sv-SE', priceFormatter: kurstext, percentageFormatter: (v: number) => pct(v, 1) },
    });
    g.subscribeCrosshairMove((x) => setPekar(x.time === undefined ? null : (x.logical ?? null)));
    setGraf(g);
    return () => {
      klar.current = null;
      setGraf(null);
      g.remove();
    };
  }, []);

  // Serierna byggs om när något av dem ändras. Den del man tittar på ligger kvar.
  const visad = useRef<Ljus[] | null>(null);
  useEffect(() => {
    if (!graf) return;
    const tid = (i: number) => (ljus[i].t / 1000) as UTCTimestamp;
    const punkter = (s: Serie): (LineData<Time> | WhitespaceData<Time>)[] =>
      s.map((v, i) => (v === null ? { time: tid(i) } : { time: tid(i), value: v }));
    const tyst = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
    const lage = visad.current === ljus ? graf.timeScale().getVisibleLogicalRange() : null;
    const lagda: ISeriesApi<SeriesType>[] = [];
    const lagg = (s: ISeriesApi<SeriesType>) => (lagda.push(s), s);

    const staplar = (slag === 'ljus' || slag === 'heikin') && !mot;
    let kurs: ISeriesApi<SeriesType>;
    if (staplar) {
      kurs = lagg(
        graf.addSeries(CandlestickSeries, {
          upColor: KURS, wickUpColor: KURS, downColor: NED, wickDownColor: NED, borderVisible: false, priceLineColor: MOT,
        }),
      );
      kurs.setData((slag === 'heikin' ? heikin(ljus) : ljus).map((x) => ({ time: (x.t / 1000) as UTCTimestamp, open: x.o, high: x.h, low: x.l, close: x.c })));
    } else {
      kurs = lagg(
        slag === 'yta' && !mot
          ? graf.addSeries(AreaSeries, { lineColor: KURS, topColor: 'rgba(10,166,196,0.32)', bottomColor: 'rgba(10,166,196,0)', lineWidth: 2, priceLineColor: MOT })
          : graf.addSeries(LineSeries, { color: KURS, lineWidth: 2, priceLineColor: MOT }),
      );
      kurs.setData(punkter(ljus.map((x) => x.c)));
    }
    if (motserie) lagg(graf.addSeries(LineSeries, { ...tyst, color: MOT, lineWidth: 2, lineStyle: LineStyle.Dashed })).setData(punkter(motserie));

    let ruta = 0;
    for (const { v, linjer } of raknat) {
      // I procent räknas varje linje från sin egen början, och då ligger verktygen fel mot kursen.
      if (v.plats === 'kurs' && mot) continue;
      const plats = v.plats === 'kurs' ? 0 : ++ruta;
      linjer.forEach((l, nr) => {
        const s =
          l.stil === 'staplar'
            ? graf.addSeries(HistogramSeries, { ...tyst, color: 'rgba(141,148,158,0.55)', base: 0 }, plats)
            : graf.addSeries(
                LineSeries,
                {
                  ...tyst,
                  color: l.farg,
                  lineWidth: v.plats === 'kurs' && linjer.length > 1 ? 1 : 2,
                  lineStyle: l.stil === 'streckad' ? LineStyle.Dashed : LineStyle.Solid,
                  ...(l.stil === 'prickar' ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 } : {}),
                },
                plats,
              );
        lagg(s).setData(punkter(l.serie));
        if (nr === 0 && plats > 0) {
          for (const n of v.nivaer ?? []) s.createPriceLine({ price: n, color: 'rgba(255,255,255,0.25)', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
        }
      });
    }
    graf.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3.4 : 1));
    graf.priceScale('right').applyOptions({ mode: mot ? PriceScaleMode.Percentage : log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
    graf.applyOptions({ timeScale: { timeVisible: upplosning === '10m' || upplosning === 'timme' } });

    const lager = new Ritlager(ljus, kurstext);
    kurs.attachPrimitive(lager);
    klar.current = { serie: kurs, lager };
    if (lage) graf.timeScale().setVisibleLogicalRange(lage);
    else graf.timeScale().setVisibleLogicalRange({ from: Math.max(0, ljus.length - Math.min(260, Math.max(90, ram.current!.clientWidth / 5))), to: ljus.length + 3 });
    visad.current = ljus;
    return () => {
      // Hela grafen kan redan vara borttagen.
      if (!klar.current) return;
      klar.current = null;
      for (const s of lagda.reverse()) graf.removeSeries(s);
    };
  }, [graf, ljus, slag, log, upplosning, raknat, mot, motserie]);

  useEffect(() => {
    const k = klar.current;
    if (!k) return;
    const m = createSeriesMarkers(
      k.serie,
      markeringar.map(({ i, kop }) => ({
        time: (ljus[i].t / 1000) as UTCTimestamp,
        position: kop ? 'belowBar' : 'aboveBar',
        shape: kop ? 'arrowUp' : 'arrowDown',
        color: kop ? '#ffffff' : NED,
        text: markeringar.length <= 24 ? (kop ? 'Köp' : 'Sälj') : undefined,
      })),
    );
    return () => {
      if (klar.current === k) m.detach();
    };
  }, [graf, ljus, slag, log, upplosning, raknat, mot, motserie, markeringar]);

  useEffect(() => {
    klar.current?.lager.satt(mot ? [] : [...ritningar, ...(halv.length && ritar ? [{ sort: 'trend' as const, p: halv }] : [])]);
  }, [graf, ljus, slag, log, upplosning, raknat, mot, motserie, ritningar, halv, ritar]);

  useEffect(() => setHalv([]), [ritar, ljus]);
  /*
   * Grafens egen klickhändelse sväljer det andra trycket om det kommer inom en halv sekund, och
   * det gör det när man drar en linje. Fingret följs därför här. Rörde det sig var det ett drag.
   */
  const tryck = (e: PointerEvent<HTMLDivElement>) => {
    const fran = ner.current;
    ner.current = null;
    if (!ritar || mot || !graf || !fran || Math.hypot(e.clientX - fran.x, e.clientY - fran.y) > 8) return;
    const r = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - r.top;
    const i = graf.timeScale().coordinateToLogical(e.clientX - r.left);
    const k = y < graf.panes()[0].getHeight() ? klar.current?.serie.coordinateToPrice(y) : null;
    if (i === null || k == null || k <= 0) return;
    const p = [...halv, { t: ljus[Math.min(ljus.length - 1, Math.max(0, Math.round(i)))].t, k }];
    if (p.length < PUNKTER[ritar]) return setHalv(p);
    setHalv([]);
    onRitat({ sort: ritar, p });
  };

  const i = pekar !== null && pekar >= 0 && pekar < ljus.length ? pekar : ljus.length - 1;
  const x = ljus[i];
  const fore = ljus[i - 1];
  const rutor = raknat.filter(({ v }) => v.plats === 'egen').length;
  const datum = new Date(x.t).toLocaleString('sv-SE', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
    ...(upplosning === '10m' || upplosning === 'timme' ? { hour: '2-digit', minute: '2-digit' } : {}),
  });

  return (
    <div>
      <div className="tnum min-h-[62px] space-y-1 px-1 pb-2 text-[12px] text-[var(--ink-2)]" data-testid="forklaring">
        <p className="flex flex-wrap gap-x-3 gap-y-0.5">
          <span className="text-white">{datum}</span>
          {x.h !== x.l && (
            <>
              <span>Öppning {kurstext(x.o)}</span>
              <span>Högst {kurstext(x.h)}</span>
              <span>Lägst {kurstext(x.l)}</span>
            </>
          )}
          <span className="text-white">{x.h === x.l ? 'Kurs' : 'Stängning'} {kurstext(x.c)}</span>
          {fore && <span className={x.c < fore.c ? 'text-[#ff6b4a]' : 'text-[var(--accent)]'}>{pct((x.c / fore.c - 1) * 100, 2)}</span>}
        </p>
        {mot && (
          <p className="flex flex-wrap gap-x-3">
            <Nyckel farg={KURS} text={namn} />
            <Nyckel farg={MOT} streckad text={`${mot.namn} ${motserie?.[i] == null ? '' : kurstext(motserie[i]!)}`} />
          </p>
        )}
        {raknat.map(({ v, p, linjer }, n) =>
          v.plats === 'kurs' && mot ? null : (
            <p key={n} className="flex flex-wrap gap-x-3">
              <span>{verktygsnamn(v, p)}</span>
              {linjer.map((l) => (
                <Nyckel key={l.namn} farg={l.farg} streckad={l.stil === 'streckad'} text={`${linjer.length > 1 ? `${l.namn} ` : ''}${l.serie[i] === null ? 'saknas' : kurstext(l.serie[i]!)}`} />
              ))}
            </p>
          ),
        )}
      </div>
      <div
        ref={ram}
        onPointerDown={(e) => (ner.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={tryck}
        onPointerCancel={() => (ner.current = null)}
        role="img"
        aria-label={`${namn}, ${ljus.length} staplar till ${datum}. Senast ${kurstext(ljus[ljus.length - 1].c)}.`}
        className={`w-full ${ritar ? 'cursor-crosshair' : ''}`}
        style={{ height: `calc(clamp(320px, 52svh, 560px) + ${rutor * 104}px)` }}
      />
    </div>
  );
}

function Nyckel({ farg, text, streckad }: { farg: string; text: string; streckad?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-white">
      <span aria-hidden className={`w-3.5 border-t-2 ${streckad ? 'border-dashed' : ''}`} style={{ borderColor: farg }} />
      {text}
    </span>
  );
}
