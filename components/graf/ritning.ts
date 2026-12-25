import type { IChartApi, ISeriesApi, ISeriesPrimitive, IPrimitivePaneView, SeriesAttachedParameter, SeriesType, Time } from 'lightweight-charts';
import type { Ljus } from '@/lib/teknik/verktyg';
import { RITAT } from './farger';

/** Strecken man ritar själv. De sparas som tid och kurs, så att de ligger rätt i varje upplösning. */
export type Ritsort = 'trend' | 'niva' | 'fib';
export interface Punkt {
  t: number;
  k: number;
}
export interface Ritning {
  sort: Ritsort;
  p: Punkt[];
}
export const RITNAMN: Record<Ritsort, string> = { trend: 'Trendlinje', niva: 'Nivå', fib: 'Fibonacci' };
export const PUNKTER: Record<Ritsort, number> = { trend: 2, niva: 1, fib: 2 };
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

/** Lagret som ritas ovanpå kursen, i samma koordinater. */
export class Ritlager implements ISeriesPrimitive<Time> {
  private graf: IChartApi | null = null;
  private serie: ISeriesApi<SeriesType> | null = null;
  private rita: (() => void) | null = null;
  private ritningar: Ritning[] = [];
  constructor(
    private ljus: Ljus[],
    private format: (v: number) => string,
  ) {}

  attached({ chart, series, requestUpdate }: SeriesAttachedParameter<Time>) {
    this.graf = chart as IChartApi;
    this.serie = series as ISeriesApi<SeriesType>;
    this.rita = requestUpdate;
  }
  detached() {
    this.graf = this.serie = this.rita = null;
  }
  satt(r: Ritning[]) {
    this.ritningar = r;
    this.rita?.();
  }

  private xy({ t, k }: Punkt): [number, number] | null {
    // Stapeln som var igång då. Punkten kan komma från en annan upplösning.
    let [a, b] = [0, this.ljus.length - 1];
    while (a < b) {
      const m = Math.ceil((a + b) / 2);
      if (this.ljus[m].t <= t) a = m;
      else b = m - 1;
    }
    const x = this.graf?.timeScale().logicalToCoordinate(a as never);
    const y = this.serie?.priceToCoordinate(k);
    return x == null || y == null ? null : [x, y];
  }

  private readonly vyer: IPrimitivePaneView[] = [
    {
      renderer: () => ({
        draw: (yta) =>
          yta.useMediaCoordinateSpace(({ context: c, mediaSize: { width } }) => {
            c.font = '11px system-ui, sans-serif';
            c.lineWidth = 1.5;
            c.strokeStyle = c.fillStyle = RITAT;
            const linje = (x1: number, y1: number, x2: number, y2: number) => {
              c.beginPath();
              c.moveTo(x1, y1);
              c.lineTo(x2, y2);
              c.stroke();
            };
            for (const r of this.ritningar) {
              const p = r.p.flatMap((q) => {
                const s = this.xy(q);
                return s ? [s] : [];
              });
              if (p.length < r.p.length) continue;
              for (const [x, y] of p) {
                c.beginPath();
                c.arc(x, y, 3, 0, Math.PI * 2);
                c.fill();
              }
              if (r.sort === 'niva') {
                linje(0, p[0][1], width, p[0][1]);
                c.fillText(this.format(r.p[0].k), 6, p[0][1] - 5);
              }
              if (p.length < 2) continue;
              if (r.sort === 'trend') linje(...p[0], ...p[1]);
              if (r.sort === 'fib') {
                const fran = Math.min(p[0][0], p[1][0]);
                for (const f of FIB) {
                  const k = r.p[1].k + (r.p[0].k - r.p[1].k) * f;
                  const y = this.serie!.priceToCoordinate(k);
                  if (y === null) continue;
                  c.globalAlpha = f === 0 || f === 1 ? 1 : 0.6;
                  linje(fran, y, width, y);
                  c.fillText(`${(f * 100).toLocaleString('sv-SE')} %  ${this.format(k)}`, fran + 6, y - 4);
                }
                c.globalAlpha = 1;
              }
            }
          }),
      }),
    },
  ];
  paneViews() {
    return this.vyer;
  }
}
