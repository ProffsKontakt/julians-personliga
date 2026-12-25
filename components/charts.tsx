'use client';

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Diagram som inline-SVG. Inget chartbibliotek: det finns bara i handelsgrafen, components/graf/.
 *
 * Designregler som gäller här (och som är medvetna val, inte slarv):
 *
 *  - Varje segment och stapel är ALLTID direktmärkt med text.
 *  - Kategoristaplar bär EN färg — skärmens accent. Kategorierna är nominella
 *    (kött, mejeri, godis): att färga dem olika spenderar identitetskanalen på
 *    att upprepa det stapellängden redan visar. Femton färger var fel svar på
 *    rätt fråga; etiketten bär identiteten, längden bär storleken.
 *  - Ingen donut/paj. Vågräta staplar, sorterade fallande.
 *  - En skala per diagram. Aldrig två y-axlar.
 *  - Text bär textfärg, aldrig seriefärgen.
 *  - 2 px mellanrum mellan intilliggande fyllningar, 4 px rundade dataändar.
 *
 * TIER_COLORS är den enda äkta flerseriepaletten: en divergerande skala med
 * en kall och en varm pol och en neutral mitt. Validerad mot glasytan (#151A21) i
 * mörkt läge — alla tre i ljushetsbandet, kontrast ≥ 3:1, sämsta par
 * ΔE 12.5 (protanopi) och 17.9 (normalseende), alltså över golvet på 15.
 * Ändras den ska den valideras om.
 */
export const TIER_COLORS = {
  satsa: '#0aa6c4',
  neutral: '#666b73',
  'skar-ner': '#ff410d',
} as const;

const INK = 'var(--ink)';
const INK_DIM = 'var(--ink-3)';
/** Skärmens accent. Kategoristaplar och enkelseriediagram använder den. */
const ACCENT = 'var(--accent-fill)';
/** Jämförelselinjen. Neutral, som mitten i TIER_COLORS men ljusare för en tunn linje. */
const JAMFOR = '#8d949e';
/** Negativa värden. Egen färg — ett minustecken ensamt räcker inte. */
const NEGATIVE = '#ff6b4a';

/* ------------------------------------------------------------------ */
/* Vågräta staplar                                                     */
/* ------------------------------------------------------------------ */

export interface BarDatum {
  label: string;
  value: number;
  /** Dekorativ accent. Identiteten sitter i etiketten, inte i färgen. */
  color?: string;
  /** Sekundär text, t.ex. "12 rader". */
  meta?: string;
  formatted?: string;
}

export function BarList({
  data,
  max,
  emptyLabel = 'Ingen data än',
}: {
  data: BarDatum[];
  max?: number;
  emptyLabel?: string;
}) {
  if (data.length === 0) {
    return <p className="px-4 py-6 text-center text-[14px] text-[var(--ink-3)]">{emptyLabel}</p>;
  }
  const ceiling = max ?? Math.max(...data.map((d) => d.value), 1);

  return (
    <ul className="flex flex-col gap-3">
      {data.map((d) => {
        const share = ceiling > 0 ? Math.max(d.value / ceiling, 0) : 0;
        return (
          <li key={d.label}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[14px]" style={{ color: INK }}>
                {d.label}
              </span>
              <span className="tnum shrink-0 text-[14px] font-medium" style={{ color: INK }}>
                {d.formatted ?? d.value.toLocaleString('sv-SE')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div
                className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]"
                role="img"
                aria-label={`${d.label}: ${d.formatted ?? d.value}`}
              >
                <div
                  className="fyll h-full rounded-full transition-[width] duration-500 ease-out"
                  style={{
                    width: share > 0 ? `${Math.max(share * 100, 1.5)}%` : 0,
                    backgroundColor: d.color ?? ACCENT,
                  }}
                />
              </div>
              {d.meta && (
                <span className="tnum shrink-0 text-[11px]" style={{ color: INK_DIM }}>
                  {d.meta}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Måttstock: hur mycket av målet som är nått, med ett streck för tiden */
/* ------------------------------------------------------------------ */

export function Mattstock({ andel, streck, etikett }: { andel: number; streck?: number; etikett: string }) {
  const procent = (n: number) => `${Math.min(Math.max(n, 0), 1) * 100}%`;
  return (
    <div className="relative py-1.5" role="img" aria-label={etikett}>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className="fyll h-full rounded-full transition-[width] duration-500 ease-out"
          style={{ width: procent(andel), backgroundColor: ACCENT }}
        />
      </div>
      {streck !== undefined && (
        <span
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-white"
          style={{ left: procent(streck), boxShadow: '0 0 0 2px #151a21' }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Staplad andelsstapel (3 segment, alltid med legend)                 */
/* ------------------------------------------------------------------ */

export interface StackSegment {
  label: string;
  value: number;
  color: string;
}

export function StackedShare({
  segments,
  format,
}: {
  segments: StackSegment[];
  format: (n: number) => string;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  if (total <= 0) {
    return <p className="py-4 text-center text-[14px] text-[var(--ink-3)]">Ingen data än</p>;
  }
  const visible = segments.filter((s) => s.value > 0);

  return (
    <div className="flex flex-col gap-3">
      {/* 2 px mellanrum mellan fyllningar — gapet är en del av mark-specen. */}
      <div className="avtack flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {visible.map((s) => (
          <div
            key={s.label}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(s.value / total) * 100}%`, backgroundColor: s.color }}
            role="img"
            aria-label={`${s.label}: ${format(s.value)}`}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden
            />
            <span className="text-[12px]" style={{ color: INK_DIM }}>
              {s.label}
            </span>
            <span className="tnum text-[12px] font-medium" style={{ color: INK }}>
              {((s.value / total) * 100).toFixed(0)} %
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kolumndiagram (en serie)                                            */
/* ------------------------------------------------------------------ */

/**
 * Kolumndiagram, en serie, med nollinje.
 *
 * Negativa värden ritas nedåt från nollinjen och i varningsfärg. Tidigare
 * klampades alla staplar till minst 2 % höjd uppåt, vilket fick en
 * förlustmånad att se ut som en liten vinst — ett diagram som ljuger om
 * tecknet är värre än inget diagram.
 */
export function ColumnChart({
  data,
  format,
  height = 132,
  color = ACCENT,
  vald = data.length - 1,
  onValj,
}: {
  data: { label: string; value: number }[];
  format: (n: number) => string;
  height?: number;
  color?: string;
  /** Stapeln som visas när ingen pekas på. Den senaste om inget annat sägs. */
  vald?: number;
  onValj?: (i: number) => void;
}) {
  const [active, setActive] = useState<number | null>(null);

  if (data.length === 0) {
    return <p className="py-8 text-center text-[14px] text-[var(--ink-3)]">Ingen data än</p>;
  }

  const max = Math.max(...data.map((d) => d.value), 0);
  const min = Math.min(...data.map((d) => d.value), 0);
  const span = max - min || 1;
  const posH = (max / span) * height;
  const negH = height - posH;
  const harNegativa = min < 0;

  const shown = data[active ?? vald];
  // Två år av månader ska få plats på en telefon.
  const glapp = data.length > 14 ? 2 : 8;
  const bredd = data.length * 80;
  // Staplarna reser sig i tur och ordning, och hela raden är klar på samma tid.
  const vantan = (i: number) => `calc(var(--n, 0) * 55ms + ${Math.round(140 + (i / data.length) * 340)}ms)`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px]" style={{ color: INK_DIM }}>
          {shown.label}
        </span>
        <span
          className="tnum text-[15px] font-semibold"
          style={{ color: shown.value < 0 ? NEGATIVE : INK }}
        >
          {format(shown.value)}
        </span>
      </div>

      <div className="relative" style={{ height }}>
        {/* Nollinjen ritas bara när den faktiskt delar data. */}
        {harNegativa && (
          <div
            aria-hidden
            className="absolute right-0 left-0 h-px"
            style={{ top: posH, background: 'rgb(255 255 255 / 0.16)' }}
          />
        )}

        <div
          className="mx-auto flex h-full items-stretch"
          style={{ gap: glapp, maxWidth: bredd }}
        >
          {data.map((d, i) => {
            const isActive = i === (active ?? vald);
            const neg = d.value < 0;
            const andel = Math.abs(d.value) / span;
            return (
              <button
                key={d.label}
                type="button"
                className="group relative flex h-full flex-1 flex-col"
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={onValj && (() => onValj(i))}
                aria-label={`${d.label}: ${format(d.value)}`}
              >
                {/* Positiv halva: stapeln växer uppåt från nollinjen. */}
                <span className="flex w-full items-end" style={{ height: posH }}>
                  {!neg && (
                    <span
                      className="vax w-full origin-bottom rounded-t-[4px] transition-all duration-300"
                      style={{
                        animationDelay: vantan(i),
                        height: `${Math.max(andel * 100, 1)}%`,
                        backgroundColor: color,
                        opacity: isActive ? 1 : 0.45,
                      }}
                    />
                  )}
                </span>
                {/* Negativ halva: nedåt, i varningsfärg. */}
                <span className="flex w-full items-start" style={{ height: negH }}>
                  {neg && (
                    <span
                      className="vax w-full origin-top rounded-b-[4px] transition-all duration-300"
                      style={{
                        animationDelay: vantan(i),
                        height: `${Math.max(andel * 100, 1)}%`,
                        backgroundColor: NEGATIVE,
                        opacity: isActive ? 1 : 0.45,
                      }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mx-auto flex w-full justify-between" style={{ maxWidth: bredd }}>
        <span className="text-[11px]" style={{ color: INK_DIM }}>
          {data[0].label}
        </span>
        <span className="text-[11px]" style={{ color: INK_DIM }}>
          {data[data.length - 1].label}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Linjediagram (en serie)                                             */
/* ------------------------------------------------------------------ */

/** Jämna tal att lägga hjälplinjerna på, högst fyra. */
function jamnaSteg(min: number, max: number): number[] {
  const ra = (max - min) / 3 || 1;
  const tio = 10 ** Math.floor(Math.log10(ra));
  const steg = [1, 2, 2.5, 5, 10].map((n) => n * tio).find((n) => n >= ra)!;
  const ut: number[] = [];
  for (let v = Math.ceil(min / steg) * steg; v <= max + steg * 1e-6; v += steg) ut.push(Math.abs(v) < steg / 1e6 ? 0 : v);
  return ut;
}

/**
 * `ref` är en jämförelselinje i samma skala, till exempel det insatta mot värdet.
 * Den är grå och streckad, så att den aldrig läses som ännu en serie.
 * `t` är punktens tid. Utan den ligger punkterna lika långt ifrån varandra.
 */
export function LineChart({
  data,
  format,
  height = 150,
  color = ACCENT,
  namn,
}: {
  data: { label: string; value: number; ref?: number; t?: number }[];
  format: (n: number) => string;
  height?: number;
  color?: string;
  /** Namnen på linjen och jämförelsen. */
  namn?: [string, string];
}) {
  const ram = useRef<HTMLDivElement>(null);
  // Bredden mäts: en utdragen ritning gör punkten till en ellips och linjen ojämnt tjock.
  const [W, setW] = useState(320);
  const finns = data.length > 1;
  useLayoutEffect(() => {
    const el = ram.current;
    if (!el) return;
    const mat = () => setW(Math.max(200, el.clientWidth));
    mat();
    const vakt = new ResizeObserver(mat);
    vakt.observe(el);
    return () => vakt.disconnect();
  }, [finns]);
  const gradientId = useId();
  const [active, setActive] = useState<number | null>(null);

  if (data.length < 2) {
    return (
      <p className="py-8 text-center text-[14px] text-[var(--ink-3)]">
        Minst två datapunkter krävs för en kurva.
      </p>
    );
  }

  const H = W > 640 ? Math.round(height * 1.7) : height;
  const PAD = 14;
  const values = data.flatMap((d) => (d.ref === undefined ? [d.value] : [d.value, d.ref]));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const t = data.map((d, i) => d.t ?? i);
  const steg = jamnaSteg(min, max);
  // Talen står till höger om kurvan, aldrig på den.
  const kant = Math.max(...steg.map((v) => format(v).length)) * 6.2 + 8;
  const x = (i: number) => 6 + ((t[i] - t[0]) / (t[t.length - 1] - t[0])) * (W - 12 - kant);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);

  const bana = (varde: (d: (typeof data)[number]) => number) =>
    data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(varde(d)).toFixed(1)}`).join(' ');
  const line = bana((d) => d.value);
  const area = `${line} L${x(data.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;

  const shown = active !== null ? data[active] : data[data.length - 1];
  const shownIndex = active !== null ? active : data.length - 1;

  return (
    <div ref={ram} className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px]" style={{ color: INK_DIM }}>
          {shown.label}
        </span>
        <span className="tnum text-[15px] font-semibold" style={{ color: INK }}>
          {format(shown.value)}
        </span>
      </div>
      {namn && shown.ref !== undefined && (
        <div className="flex justify-between text-[12px]" style={{ color: INK_DIM }}>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ background: color }} />
            {namn[0]}
          </span>
          <span className="tnum flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: JAMFOR }} />
            {namn[1]} {format(shown.ref)}
          </span>
        </div>
      )}

      <svg
        width={W}
        height={H}
        className="avtack block max-w-full touch-pan-y"
        role="img"
        aria-label={`Utveckling från ${format(data[0].value)} till ${format(data[data.length - 1].value)}`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const rel = e.clientX - rect.left;
          setActive(t.reduce((basta, _, i) => (Math.abs(x(i) - rel) < Math.abs(x(basta) - rel) ? i : basta), 0));
        }}
        onPointerLeave={() => setActive(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.3" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>

        {steg.map((v) => (
          <g key={v}>
            <line x1={6} x2={W - kant} y1={y(v)} y2={y(v)} stroke="var(--hair)" strokeWidth="1" shapeRendering="crispEdges" />
            <text x={W} y={y(v) + 4} textAnchor="end" fontSize="11" fill={INK_DIM} className="tnum">
              {format(v)}
            </text>
          </g>
        ))}
        <path d={area} fill={`url(#${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {data.every((d) => d.ref !== undefined) && (
          <path
            d={bana((d) => d.ref!)}
            fill="none"
            stroke={JAMFOR}
            strokeWidth="2"
            strokeDasharray="5 4"
            />
        )}

        {/* Hårkors på den punkt som läses just nu. */}
        <line
          x1={x(shownIndex)}
          y1={PAD / 2}
          x2={x(shownIndex)}
          y2={H - PAD / 2}
          stroke="rgb(var(--accent-rgb) / 0.35)"
          strokeWidth="1"
        />
        {/* 2 px ring i ytans färg så markören läser även över linjen. */}
        <circle cx={x(shownIndex)} cy={y(shown.value)} r="6" fill="var(--page)" />
        <circle cx={x(shownIndex)} cy={y(shown.value)} r="4.5" fill={color} />
      </svg>

      <div className="flex justify-between">
        <span className="text-[11px]" style={{ color: INK_DIM }}>
          {data[0].label}
        </span>
        <span className="text-[11px]" style={{ color: INK_DIM }}>
          {data[data.length - 1].label}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reaktorn — nollpunktsmätare                                         */
/* ------------------------------------------------------------------ */

/**
 * Månadens täckningsbidrag mätt mot de fasta kostnaderna.
 *
 * Ringen ligger runt den levande kärnan, som inte betyder något. Ringen gör
 * det: den kodar en enda sak, och det är månadens viktigaste: hur långt täckningsbidraget räcker
 * mot de kostnader som löper oavsett. Hela varvet är nollpunkten. Allt
 * bortom den är vinst, och ritas som ett andra varv i en ljusare ton.
 *
 * Saknas fasta kostnader finns ingen nollpunkt att mäta mot. Då ritas ingen
 * mätare alls — en tom ring hade påstått att nollpunkten var noll.
 */
export function Reactor({
  tb,
  fasta,
  format,
  children,
}: {
  tb: number;
  fasta: number;
  format: (n: number) => string;
  /** Ligger i ringens mitt. */
  children?: ReactNode;
}) {
  const SWEEP = 75; // 270° av 360, uttryckt mot pathLength=100
  const har = fasta > 0;

  const andel = har ? Math.max(tb / fasta, 0) : 0;
  const primar = Math.min(andel, 1);
  const overskott = Math.max(andel - 1, 0);
  // Ett andra varv räcker till dubbla nollpunkten; däröver kapas ringen och
  // siffran får bära resten. Bättre en ärlig kapning än en ring som snurrar.
  const overskottVisat = Math.min(overskott, 1);

  const ring = (r: number, frac: number, stroke: string, width: number, klass?: string, opacity = 1) => (
    <circle
      key={width}
      strokeOpacity={opacity}
      className={klass}
      cx="120"
      cy="120"
      r={r}
      pathLength="100"
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={`${(SWEEP * frac).toFixed(2)} 100`}
      transform="rotate(135 120 120)"
    />
  );

  // Glöden är bredare, svagare varv under det skarpa. Ett suddfilter hade räknats om för varje
  // bild medan ringen växer, och det gör telefonens processor och inte grafikkretsen.
  const glod = (r: number, frac: number, stroke: string, width: number, klass: string) => [
    ...Array.from({ length: 9 }, (_, i) => ring(r, frac, stroke, width + 14 - i * 1.5, klass, 0.012 + i * i * 0.0012)),
    ring(r, frac, stroke, width, klass),
  ];

  return (
    <div className="flex flex-col items-center">
      <div data-karna="1" data-hal data-karnyta className="karnyta relative aspect-square w-full max-w-[330px]">
      <svg
        data-svav="0"
        viewBox="0 0 240 240"
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={
          har
            ? `Täckningsbidrag ${format(tb)} av ${format(fasta)} i fasta kostnader, ${(andel * 100).toFixed(0)} procent av nollpunkten`
            : `Täckningsbidrag ${format(tb)}. Inga fasta kostnader inlagda, så nollpunkten är okänd.`
        }
      >
        {/* Spår */}
        {har && ring(112, 1, 'rgb(255 255 255 / 0.1)', 3)}

        {har && (
          <>
            <g>{glod(112, primar, 'var(--accent)', 3, 'varv')}</g>
            {overskottVisat > 0 && <g>{glod(104, overskottVisat, 'var(--accent-hot)', 2, 'varv varv-tva')}</g>}
          </>
        )}

        {/* Nollpunktsmarkering: slutet av första varvet. */}
        {har && (
          <g transform="rotate(45 120 120)">
            <line
              x1="120"
              y1="2"
              x2="120"
              y2="20"
              stroke={INK_DIM}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )}
      </svg>
        {/* Siffran svävar framför ringen. <Rymd> vrider dem med kärnan. */}
        <div data-svav="32" className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </div>
      </div>

    </div>
  );
}
