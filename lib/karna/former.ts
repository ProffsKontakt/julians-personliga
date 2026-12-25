/**
 * Kärnans former, en per skärm. Alla har lika många punkter, så att varje
 * punkt har en plats i nästa form när man byter flik.
 *
 * Punkterna ligger längs linjer (längdgrader, kanter, varv) och motorn drar en
 * heldragen linje genom dem. Fjärde talet säger om punkten hör ihop med nästa.
 * Formerna är bilder av skärmarna, inte av data. De föreställer aldrig en siffra.
 */
export const PUNKTER = 3600;

export type Form = 'klot' | 'torn' | 'mynt' | 'kvitto' | 'hantel' | 'lampa';
type P = [number, number, number];

const TAU = Math.PI * 2;

/** Fördelar punkterna över delarna efter vikt, exakt PUNKTER stycken. */
function bygg(delar: { vikt: number; punkt: (u: number, i: number, n: number) => P }[]): Float32Array {
  const ut = new Float32Array(PUNKTER * 4);
  const summa = delar.reduce((a, d) => a + d.vikt, 0);
  let fran = 0;
  let vikt = 0;
  for (const del of delar) {
    vikt += del.vikt;
    const till = Math.round((vikt / summa) * PUNKTER);
    const n = till - fran;
    // Sista punkten ligger på u = 1, så att varv sluts och kanter möts i hörnen.
    for (let i = 0; i < n; i++) ut.set([...del.punkt(n > 1 ? i / (n - 1) : 0, i, n), i < n - 1 ? 1 : 0], (fran + i) * 4);
    fran = till;
  }
  return ut;
}

/** En cirkel runt x, y eller z. */
function varv(axel: 'x' | 'y' | 'z', r: number, lage: number, x0 = 0, z0 = 0) {
  return (u: number): P => {
    const c = Math.cos(u * TAU) * r;
    const s = Math.sin(u * TAU) * r;
    if (axel === 'x') return [lage, c, s];
    if (axel === 'y') return [x0 + c, lage, z0 + s];
    return [c, s, lage];
  };
}

const linje = (a: P, b: P) => (u: number): P => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];

function klot(): Float32Array {
  const delar = [];
  // Breddgrader och längdgrader på ett skal.
  for (let i = 1; i < 12; i++) {
    const v = (i / 12) * Math.PI;
    delar.push({ vikt: Math.sin(v) * 1.5, punkt: varv('y', Math.sin(v) * 0.8, Math.cos(v) * 0.8) });
  }
  for (let i = 0; i < 9; i++) {
    const v = (i / 9) * Math.PI;
    delar.push({
      vikt: 1.35,
      punkt: (u: number): P => {
        const r = Math.sin(u * TAU) * 0.8;
        return [r * Math.cos(v), Math.cos(u * TAU) * 0.8, r * Math.sin(v)];
      },
    });
  }
  // Tre lutande banor utanför skalet.
  for (const [r, lutning, vrid] of [[0.98, 0.42, 0], [1.08, -0.62, 1.1], [1.18, 0.2, 2.3]]) {
    delar.push({
      vikt: 2.6,
      punkt: (u: number): P => {
        const x = Math.cos(u * TAU) * r;
        const z0 = Math.sin(u * TAU) * r;
        const y = z0 * Math.sin(lutning);
        const z = z0 * Math.cos(lutning);
        return [x * Math.cos(vrid) - z * Math.sin(vrid), y, x * Math.sin(vrid) + z * Math.cos(vrid)];
      },
    });
  }
  return bygg(delar);
}

function torn(): Float32Array {
  const delar = [];
  const hus = [
    [-0.62, -0.3, 0.2, 0.95],
    [-0.18, 0.05, 0.24, 1.75],
    [0.34, -0.28, 0.2, 1.3],
    [0.68, 0.22, 0.17, 0.8],
    [0.12, 0.6, 0.18, 0.6],
    [-0.56, 0.42, 0.16, 0.7],
  ];
  for (const [x, z, b, h] of hus) {
    const horn: [number, number][] = [[x - b, z - b], [x + b, z - b], [x + b, z + b], [x - b, z + b]];
    const golv = -0.9;
    const vaningar = Math.round(h / 0.13);
    for (let k = 0; k < 4; k++) {
      const [ax, az] = horn[k];
      const [bx, bz] = horn[(k + 1) % 4];
      delar.push({ vikt: h, punkt: linje([ax, golv, az], [ax, golv + h, az]) });
      for (let v = 0; v <= vaningar; v++) {
        const y = golv + (v / vaningar) * h;
        delar.push({ vikt: b * (v === vaningar ? 1.8 : 0.75), punkt: linje([ax, y, az], [bx, y, bz]) });
      }
    }
  }
  return bygg(delar);
}

function mynt(): Float32Array {
  const delar = [];
  for (const [x, z, antal] of [[-0.62, 0.12, 5], [0.02, -0.22, 9], [0.62, 0.14, 13]]) {
    for (let i = 0; i <= antal; i++) {
      const y = -0.85 + i * 0.125;
      delar.push({ vikt: i === antal ? 2 : 1, punkt: varv('y', 0.3, y, x, z) });
    }
    delar.push({ vikt: 0.9, punkt: varv('y', 0.19, -0.85 + antal * 0.125, x, z) });
  }
  return bygg(delar);
}

function kvitto(): Float32Array {
  const delar = [];
  // Papperet böljar; hela arket följer samma våg.
  const vag = (x: number, y: number) => Math.sin(y * 2.6 + 0.4) * 0.2 + x * 0.12;
  const pa = (f: (u: number) => [number, number]) => (u: number): P => {
    const [x, y] = f(u);
    return [x, y, vag(x, y)];
  };
  const b = 0.56;
  const tagg = (u: number) => Math.abs(((u * 5) % 1) - 0.5) * 0.2;
  delar.push({ vikt: 3, punkt: pa((u) => [-b, -0.95 + u * 1.9]) });
  delar.push({ vikt: 3, punkt: pa((u) => [b, -0.95 + u * 1.9]) });
  delar.push({ vikt: 2, punkt: pa((u) => [-b + u * 2 * b, 0.95 + tagg(u)]) });
  delar.push({ vikt: 2, punkt: pa((u) => [-b + u * 2 * b, -0.95 - tagg(u)]) });
  delar.push({ vikt: 1.6, punkt: pa((u) => [-0.26 + u * 0.52, 0.72]) });
  for (let i = 0; i < 9; i++) {
    const y = 0.46 - i * 0.135;
    const langd = 0.34 + ((i * 7) % 5) * 0.065;
    delar.push({ vikt: 0.9, punkt: pa((u) => [-0.42 + u * langd, y]) });
    delar.push({ vikt: 0.4, punkt: pa((u) => [0.26 + u * 0.16, y]) });
  }
  // Själva ytan, som glesa trådar.
  for (let i = 0; i < 22; i++) {
    const y = -0.9 + (i / 21) * 1.8;
    delar.push({ vikt: 0.55, punkt: pa((u) => [-b + u * 2 * b, y]) });
  }
  return bygg(delar);
}

function hantel(): Float32Array {
  const delar = [];
  for (const sida of [-1, 1]) {
    for (const [x, r, vikt] of [[0.42, 0.62, 2.6], [0.56, 0.62, 2.6], [0.64, 0.46, 1.8], [0.76, 0.46, 1.8], [0.83, 0.28, 1], [0.92, 0.28, 1]]) {
      delar.push({ vikt, punkt: varv('x', r, x * sida) });
      delar.push({ vikt: vikt * 0.45, punkt: varv('x', r * 0.62, x * sida) });
    }
    // Skivornas kanter.
    for (let k = 0; k < 20; k++) {
      const v = (k / 20) * TAU;
      const c = Math.cos(v) * 0.62;
      const s = Math.sin(v) * 0.62;
      delar.push({ vikt: 0.22, punkt: linje([0.42 * sida, c, s], [0.56 * sida, c, s]) });
    }
  }
  for (let k = 0; k < 10; k++) {
    const v = (k / 10) * TAU;
    const c = Math.cos(v) * 0.09;
    const s = Math.sin(v) * 0.09;
    delar.push({ vikt: 0.55, punkt: linje([-1.05, c, s], [1.05, c, s]) });
  }
  for (let k = 0; k < 9; k++) delar.push({ vikt: 0.22, punkt: varv('x', 0.1, -0.32 + k * 0.08) });
  return bygg(delar);
}

/** En glödlampa: glaset som ett varv i taget, glödtråden inuti och sockelns gängor. */
function lampa(): Float32Array {
  const delar = [];
  const mitt = 0.28;
  const r = 0.66;
  // Glaset är ett klot som smalnar av mot sockeln. v = 0 är toppen.
  const profil = (v: number): [number, number] => {
    const y = mitt + Math.cos(v) * r;
    const x = Math.sin(v) * r;
    if (v < 2.1) return [x, y];
    const u = (v - 2.1) / (Math.PI - 2.1);
    const [x0, y0] = [Math.sin(2.1) * r, mitt + Math.cos(2.1) * r];
    return [x0 + (0.24 - x0) * (u * u * (3 - 2 * u)), y0 + (-0.55 - y0) * u];
  };
  for (let i = 0; i < 9; i++) {
    const v = (i / 9) * TAU;
    delar.push({
      vikt: 1.7,
      punkt: (u: number): P => {
        const [x, y] = profil(u * Math.PI);
        return [x * Math.cos(v), y, x * Math.sin(v)];
      },
    });
  }
  for (let i = 1; i < 10; i++) {
    const [x, y] = profil((i / 9) * Math.PI);
    delar.push({ vikt: 0.4 + x * 1.5, punkt: varv('y', x, y) });
  }
  // Glödtråden: en spiral mellan två stöd.
  for (const s of [-1, 1]) delar.push({ vikt: 0.7, punkt: linje([0.08 * s, -0.55, 0], [0.22 * s, 0.22, 0]) });
  delar.push({
    vikt: 2.6,
    punkt: (u: number): P => [-0.22 + u * 0.44, 0.22 + Math.sin(u * TAU * 7) * 0.07, Math.cos(u * TAU * 7) * 0.07],
  });
  for (let i = 0; i < 5; i++) delar.push({ vikt: 1, punkt: varv('y', 0.25, -0.62 - i * 0.075) });
  delar.push({ vikt: 0.6, punkt: varv('y', 0.13, -1) });
  return bygg(delar);
}

const BYGGARE: Record<Form, () => Float32Array> = { klot, torn, mynt, kvitto, hantel, lampa };
const klara = new Map<Form, Float32Array>();

export function form(namn: Form): Float32Array {
  let f = klara.get(namn);
  if (!f) klara.set(namn, (f = BYGGARE[namn]()));
  return f;
}

/**
 * Var punkt i ordningen ger sig av, 0 till 1. Talet ändras långsamt längs linjen: då flyger
 * hela strängar till nästa form. Slumpades det skulle linjen slitas i prickar på vägen.
 */
export function ordning(): Float32Array {
  return Float32Array.from({ length: PUNKTER }, (_, i) => 0.5 + 0.5 * Math.sin(i * 0.0071 + 2 * Math.sin(i * 0.0023)));
}

/** Långa slingor utanför formen. Där börjar kärnan innan den samlar sig. */
export function utspritt(): Float32Array {
  const ut = new Float32Array(PUNKTER * 4);
  for (let i = 0; i < PUNKTER; i++) {
    const u = i / PUNKTER;
    const v = u * TAU * 11;
    const r = 2 + 0.7 * Math.sin(u * TAU * 3 + 1);
    ut.set([Math.cos(v) * r, 1.3 * Math.sin(u * TAU * 2.5) + 0.5 * Math.sin(v * 0.5), Math.sin(v) * r * 0.6, 1], i * 4);
  }
  return ut;
}
