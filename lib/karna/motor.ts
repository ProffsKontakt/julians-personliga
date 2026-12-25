import { form, ordning, PUNKTER, utspritt, type Form } from './former';

/**
 * Rummet bakom appen: ett rutnätsgolv, damm och kärnan. Ren WebGL2 utan
 * bibliotek; three.js hade ensamt vägt mer än halva appen.
 *
 * Kärnan är heldragna linjer: varje bit är en smal remsa med mjuk kant. Prickar i rad
 * såg korniga ut så fort formen vreds och de hamnade olika tätt.
 *
 * Tre saker håller den billig på en telefon:
 *  - 60 bilder i sekunden medan kärnan syns, 30 när bara golvet gör det
 *  - den står stilla när fliken är dold eller ett ark täcker den
 *  - hinner telefonen inte med sänks först upplösningen, sedan antalet bilder.
 *    Den stannar aldrig: ett par hackiga bilder vid ett sidbyte hade annars
 *    släckt rörelsen tills appen laddades om
 */

const LINJE_VS = `#version 300 es
precision highp float;
// En bit av linjen, från punkt 0 till punkt 1, i formen den lämnar (a) och den den går till (b).
in vec4 a0, a1, b0, b1;
in vec2 s;
uniform vec2 vy, mitten, vrid;
uniform float m, t, radie, bredd, karna, styrka, svep, hal, energi;
out float ljus;
out vec2 plats2;
flat out vec3 matt;

float takt(float s) { return smoothstep(s * .45, s * .45 + .55, m); }

vec3 plats(vec4 a, vec4 b, float s) {
  float k = takt(s);
  float lyft = sin(3.14159 * k);
  vec3 p = mix(a.xyz, b.xyz, k);
  p *= 1. + lyft * (.12 + .3 * s) + .008 * sin(t * 1.1 + s * 6.) + energi * .07 * s;
  float v = vrid.x + lyft * (s - .5) * 1.6;
  p.xz = mat2(cos(v), sin(v), -sin(v), cos(v)) * p.xz;
  p.yz = mat2(cos(vrid.y), sin(vrid.y), -sin(vrid.y), cos(vrid.y)) * p.yz;
  return p;
}
float djup(vec3 p) { return 3.4 / (3.4 - min(p.z, 2.4)); }
vec2 skarm(vec3 p) { return mitten + p.xy * djup(p) * radie; }

void main() {
  bool slut = (gl_VertexID & 1) == 1;
  float sida = (gl_VertexID & 2) == 2 ? 1. : -1.;
  vec3 fran = plats(a0, b0, s.x), till = plats(a1, b1, s.y);
  vec3 p = slut ? till : fran;
  vec2 q0 = skarm(fran), q1 = skarm(till);
  vec2 r = q1 - q0;
  float langd = length(r);
  r = langd < 1e-4 ? vec2(1., 0.) : r / langd;

  // Samma bredd i båda ändarna, annars syns skarven mot nästa bit.
  float nara = smoothstep(-1., 1., p.z);
  matt = vec3(vec2(bredd, karna) * mix(.75, 1.2, smoothstep(-1., 1., fran.z)), langd);
  // Remsan går lite utanför ändarna, så att varje bit får rundade kanter.
  float ut = max(matt.x * .4, matt.y * 2.5);
  plats2 = vec2(slut ? langd + ut : -ut, sida * matt.x);
  vec2 q = q0 + r * plats2.x + vec2(-r.y, r.x) * plats2.y;
  gl_Position = vec4(q / vy * 2. - 1., 0., 1.);

  // Biten syns när dess ändar hör ihop. Sträcks den ut på vägen mellan två former tonar den bort.
  float ihop = mix(a0.w, b0.w, takt(s.x)) * (1. - smoothstep(.07, .2, distance(fran, till)));
  // På halva vägen är formen ingendera. Då får den lysa svagare.
  ihop *= 1. - .65 * sin(3.14159 * takt(s.x));
  float y0 = mix(slut ? a1.y : a0.y, slut ? b1.y : b0.y, m);
  float avst = (y0 - svep) * 5.;
  ljus = mix(.12, .85, nara * nara) + exp(-avst * avst) * .35 + energi * .25;
  // Ljuspulser som löper längs linjerna, med en svans efter sig.
  float gang = fract((float(gl_InstanceID) + (slut ? 1. : 0.)) / 1200. - t * .1);
  ljus += smoothstep(.8, .95, gang) * (1. - smoothstep(.95, 1., gang)) * mix(.2, .9, nara);
  ljus *= mix(1., smoothstep(.2, .95, length(p.xy * djup(p) * vec2(.72, 1.5))) * .8 + .2, hal);
  ljus *= styrka * ihop;
}`;

const LINJE_FS = `#version 300 es
precision highp float;
in float ljus;
in vec2 plats2;
flat in vec3 matt;
uniform vec3 farg; out vec4 ut;
void main() {
  float utanfor = max(max(-plats2.x, plats2.x - matt.z), 0.);
  float k = length(vec2(utanfor, plats2.y)) / matt.y;
  float h = length(vec2(utanfor * 2.5, plats2.y)) / matt.x;
  float inne = exp(-k * k);
  // Glöden når noll i kanten, annars syns remsans sida.
  float sken = max(exp(-h * h * 4.) - .0183, 0.);
  float a = min((inne + sken * .5) * ljus, 1.);
  ut = vec4(mix(farg, vec3(1.), inne * .65 * smoothstep(.45, 1.5, ljus)) * a, a);
}`;

const DAMM_VS = `#version 300 es
precision highp float;
in vec4 a;
uniform vec2 vy, mitten, vrid;
uniform float radie, storlek;
out float ljus;
void main() {
  vec3 p = a.xyz;
  p.xz = mat2(cos(vrid.x), sin(vrid.x), -sin(vrid.x), cos(vrid.x)) * p.xz;
  p.yz = mat2(cos(vrid.y), sin(vrid.y), -sin(vrid.y), cos(vrid.y)) * p.yz;
  float d = 3.4 / (3.4 - p.z);
  ljus = mix(.06, .4, smoothstep(-1., 1., p.z)) * (.5 + .5 * a.w);
  gl_Position = vec4((mitten + p.xy * d * radie) / vy * 2. - 1., 0., 1.);
  gl_PointSize = storlek * d * (.7 + .6 * a.w);
}`;

const DAMM_FS = `#version 300 es
precision mediump float;
in float ljus; uniform vec3 farg; out vec4 ut;
void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float a = max(exp(-r * r * 4.) - .0183, 0.) * ljus;
  ut = vec4(farg * a, a);
}`;

const RUM_VS = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const RUM_FS = `#version 300 es
precision highp float;
uniform vec2 vy, mitten; uniform vec3 farg, slag;
uniform float t, resa, radie, horisont, styrka, sida;
out vec4 ut;
float slump(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  vec2 p = gl_FragCoord.xy;
  float a = 0.;
  // Skenet runt kärnan.
  float g = length((p - mitten) / radie);
  a += styrka * .2 * exp(-g * g * .75);
  float nat = 0.;
  float under = horisont - p.y;
  if (under > 0.) {
    float djup = horisont / under;
    vec2 w = vec2((p.x - vy.x * .5 + sida) / horisont * djup * 5., djup * 3.2 + resa);
    vec2 bredd = fwidth(w);
    vec2 l = 1. - min(abs(fract(w - .5) - .5) / (bredd * 1.1), 1.);
    float bort = exp(-djup * .24) * smoothstep(0., .1, under / horisont);
    nat = max(l.x, l.y) * bort;
    a += nat * .34;
    // Ljuspulser som löper längs rutnätets linjer.
    float bana = floor(w.x + .5);
    float fas = fract(w.y * .045 - t * (.05 + .07 * slump(bana)) + slump(bana + 7.));
    float puls = pow(fas, 26.) * step(.45, slump(bana + 3.));
    a += l.x * puls * 1.5 * bort + exp(-abs(fract(w.x - .5) - .5) * 9.) * puls * .22 * bort;
  }
  // Trycket: en våg från fingret som tänder golvet där den går fram.
  if (slag.z < 1.3) {
    float v = (length((p - slag.xy) * vec2(1., 1.5)) - slag.z * vy.y * .7) / (vy.y * .055);
    a += exp(-v * v) * (1. - slag.z / 1.3) * (.08 + nat * 1.8);
  }
  // Horisonten.
  float h = abs(p.y - horisont) / vy.y;
  float mot = 1. - pow(abs(p.x / vy.x - .5) * 2., 2.);
  a += (exp(-h * 420.) * .34 + exp(-h * 22.) * .09) * mot;
  // Brus, annars syns stegen i de svagaste toningarna.
  a += (slump(dot(p, vec2(.129, .782))) - .5) * .012;
  a = clamp(a, 0., 1.);
  ut = vec4(farg * a, a);
}`;

export interface Lage {
  form: Form;
  farg: readonly [number, number, number];
}

export interface Val {
  /** Rita en enda bild och rör ingenting. */
  stilla: boolean;
  /** Följ hur telefonen hålls. */
  lutning: boolean;
  vidSparsam: () => void;
}

export interface Motor {
  byt: (lage: Lage) => void;
  stang: () => void;
}

const DAMM = 110;
/** Upplösningen per punkt, bästa först. Aldrig under 1,5: då blir linjerna trappor. */
const TATHET = [2, 1.5];
/** Längsta steg klockan tar på en bild, i ms. */
const LANGST = 50;

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [typ, kalla] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(typ)!;
    gl.shaderSource(s, kalla);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || 'Skuggaren gick inte att bygga.');
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    u: (namn: string) => {
      if (!cache.has(namn)) cache.set(namn, gl.getUniformLocation(p, namn));
      return cache.get(namn)!;
    },
  };
}

/** Startar rummet. Kastar om WebGL2 saknas; då står den stilla CSS-bakgrunden kvar. */
export function starta(canvas: HTMLCanvasElement, forst: Lage, { stilla, lutning, vidSparsam }: Val): Motor {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  })!;
  if (!gl) throw new Error('WebGL2 saknas.');

  const linje = program(gl, LINJE_VS, LINJE_FS);
  const prick = program(gl, DAMM_VS, DAMM_FS);
  const rum = program(gl, RUM_VS, RUM_FS);

  const tur = ordning();

  const buffert = (data: Float32Array) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    return buf;
  };
  const attribut = (p: WebGLProgram, namn: string, antal: number, steg: number, fran: number, per: number) => {
    const plats = gl.getAttribLocation(p, namn);
    gl.enableVertexAttribArray(plats);
    gl.vertexAttribPointer(plats, antal, gl.FLOAT, false, steg, fran);
    gl.vertexAttribDivisor(plats, per);
  };

  // Kärnan samlar sig ur långa slingor när appen öppnas.
  let sikte = form(forst.form);
  let nu = stilla ? sikte : utspritt();
  const karnVao = gl.createVertexArray()!;
  gl.bindVertexArray(karnVao);
  const bufA = buffert(nu);
  for (const i of [0, 1]) attribut(linje.p, `a${i}`, 4, 16, i * 16, 1);
  const bufB = buffert(sikte);
  for (const i of [0, 1]) attribut(linje.p, `b${i}`, 4, 16, i * 16, 1);
  buffert(tur);
  attribut(linje.p, 's', 2, 4, 0, 1);

  const slump = (n: number) => Math.abs(Math.sin(n * 127.1 + 3.7) * 43758.5453) % 1;
  const dammVao = gl.createVertexArray()!;
  gl.bindVertexArray(dammVao);
  buffert(Float32Array.from({ length: DAMM * 4 }, (_, i) => (i % 4 === 3 ? slump(i) : slump(i) * 2 - 1)));
  attribut(prick.p, 'a', 4, 16, 0, 0);

  const rumVao = gl.createVertexArray()!;
  gl.bindVertexArray(rumVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const rumA = gl.getAttribLocation(rum.p, 'a');
  gl.enableVertexAttribArray(rumA);
  gl.vertexAttribPointer(rumA, 2, gl.FLOAT, false, 0, 0);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);

  let lage = forst;
  const farg = [...forst.farg];
  // Egen klocka. Är telefonen upptagen saktar rörelsen in i stället för att hoppa.
  let klocka = 0;
  let bytt = stilla ? -1e9 : 0;
  let bytestid = 2200;
  let skala = 1;
  let bredd = 0;
  let hojd = 0;
  let niva = 0;
  let sparsam = false;

  // Kärnans plats: ankarets mitt plus en rest som fjädrar ut när ankaret byts.
  let ankare: HTMLElement | null = null;
  let sida: Element | null = null;
  let x = 0;
  let y = 0;
  let r = 0;
  let synlig = 0;
  let rullat = 0;
  let resa = 0;
  let vridX = 0;
  let fart = 0;
  // Hur rummet lutar, i sidled och framåt, och vart fingret eller telefonen vill ha det.
  let lutaX = 0;
  let lutaY = 0;
  let malX = 0;
  let malY = 0;
  let gyroX = 0;
  let gyroY = 0;
  let slag = { x: 0, y: 0, tid: -1e9 };
  let svavare: [HTMLElement | SVGElement, string][] = [];
  let energi = 0;
  let ram = 0;
  let forra = 0;
  let ritad = 0;
  let langsam = 0;
  let bilder = 0;
  let dolt = false;
  let slut = false;

  function matt() {
    const dpr = Math.min(window.devicePixelRatio || 1, TATHET[niva]);
    bredd = canvas.clientWidth;
    hojd = canvas.clientHeight;
    skala = dpr;
    canvas.width = Math.round(bredd * dpr);
    canvas.height = Math.round(hojd * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  /** Telefonens och skrivbordets rubrikrad har var sitt ankare; bara det ena syns. */
  function hittaAnkare() {
    ankare = null;
    for (const el of document.querySelectorAll<HTMLElement>('[data-karna]')) {
      if (el.offsetWidth > 0) ankare = el;
    }
    sida = document.querySelector('.k-page');
    svavare = [...document.querySelectorAll<HTMLElement | SVGElement>('[data-svav]')].map((el) => [
      el,
      el.dataset.svav!,
    ]);
    dolt = document.querySelector('.k-sheet.-translate-y-full, .sidopanel[open]') !== null;
  }

  /** Hur långt punkterna kommit mot sin nya plats, 0 till 1. */
  const framme = () => (stilla ? 1 : Math.max(0, Math.min((klocka - bytt) / bytestid, 1)));

  function rita(dt: number) {
    const mjuk = (takt: number) => 1 - Math.exp(-dt * takt);
    for (let i = 0; i < 3; i++) farg[i] += (lage.farg[i] - farg[i]) * (stilla ? 1 : mjuk(5));

    const rull = sida?.scrollTop ?? 0;
    const steg = rull - rullat;
    rullat = rull;
    resa += dt * 0.22 + steg * 0.004;
    // Rullningen drar med sig kärnan, som ett hjul mot sidan.
    if (!stilla && Math.abs(steg) > 0.5 && Math.abs(steg) < 200) fart = Math.max(-5, Math.min(5, fart + steg * 0.012));

    if (ankare?.isConnected) {
      const ruta = ankare.getBoundingClientRect();
      // Den rullar långsammare än innehållet och ligger därför djupare in.
      const mx = ruta.left + ruta.width / 2;
      const my = ruta.top + ruta.height / 2 + rull * 0.45;
      const mr = Math.min(ruta.width, ruta.height) / 2;
      const forstaGang = r === 0;
      const f = stilla || forstaGang ? 1 : mjuk(klocka - bytt < 1400 ? 5.5 : 14);
      x += (mx - x) * f;
      y += (my - y) * f;
      r += (mr - r) * f;
      const mal = Number(ankare.dataset.karna || 1) * Math.max(0, 1 - rull / 520);
      synlig += (mal - synlig) * (stilla ? 1 : mjuk(6));
    } else {
      synlig += (0 - synlig) * (stilla ? 1 : mjuk(6));
    }

    fart *= Math.exp(-dt * 1.6);
    vridX += dt * (0.24 + fart);
    energi *= Math.exp(-dt * 2.6);
    const t = klocka / 1000;
    if (!stilla) {
      // Den står aldrig helt still: rummet vajar långsamt även när ingen rör det.
      lutaX += (Math.sin(t * 0.52) * 0.42 + malX + gyroX - lutaX) * mjuk(4.5);
      lutaY += (Math.sin(t * 0.37 + 1) * 0.36 + malY + gyroY - lutaY) * mjuk(4.5);
      for (const [el, djup] of svavare) {
        el.style.transform = `perspective(620px) rotateX(${(-lutaY * 9).toFixed(2)}deg) rotateY(${(lutaX * 11).toFixed(2)}deg) translateZ(${djup}px)`;
      }
    }

    const H = canvas.height;
    const mitt: [number, number] = [x * skala, H - y * skala];
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(rum.p);
    gl.bindVertexArray(rumVao);
    gl.uniform2f(rum.u('vy'), canvas.width, H);
    gl.uniform2f(rum.u('mitten'), ...mitt);
    gl.uniform3f(rum.u('farg'), farg[0], farg[1], farg[2]);
    gl.uniform1f(rum.u('t'), t);
    gl.uniform1f(rum.u('resa'), resa % 1000);
    gl.uniform1f(rum.u('radie'), Math.max(r, 1) * skala * 1.15);
    gl.uniform1f(rum.u('horisont'), H * 0.27);
    gl.uniform1f(rum.u('styrka'), synlig * (1 + energi * 0.7));
    gl.uniform1f(rum.u('sida'), lutaX * H * 0.05);
    gl.uniform3f(rum.u('slag'), slag.x * skala, H - slag.y * skala, Math.min((klocka - slag.tid) / 1000, 9));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(prick.p);
    gl.bindVertexArray(dammVao);
    gl.uniform2f(prick.u('vy'), canvas.width, H);
    gl.uniform3f(prick.u('farg'), farg[0], farg[1], farg[2]);
    gl.uniform2f(prick.u('mitten'), canvas.width / 2, H / 2 + rull * 0.12 * skala);
    gl.uniform2f(prick.u('vrid'), t * 0.02 + lutaX * 0.12, lutaY * 0.08);
    gl.uniform1f(prick.u('radie'), Math.max(bredd, hojd) * 0.62 * skala);
    gl.uniform1f(prick.u('storlek'), 3.6 * skala);
    gl.drawArrays(gl.POINTS, 0, DAMM);

    if (synlig > 0.01) {
      gl.useProgram(linje.p);
      gl.bindVertexArray(karnVao);
      gl.uniform2f(linje.u('vy'), canvas.width, H);
      gl.uniform3f(linje.u('farg'), farg[0], farg[1], farg[2]);
      gl.uniform1f(linje.u('t'), t);
      gl.uniform2f(linje.u('mitten'), ...mitt);
      gl.uniform2f(linje.u('vrid'), vridX + lutaX * 0.3, 0.3 + lutaY * 0.22);
      gl.uniform1f(linje.u('m'), framme());
      gl.uniform1f(linje.u('radie'), r * 0.84 * skala);
      // En stor form får bredare glöd än den lilla i rubriken.
      gl.uniform1f(linje.u('bredd'), Math.min(8, 3.2 + r * 0.026) * skala);
      gl.uniform1f(linje.u('karna'), Math.min(1.1, 0.72 + r * 0.0025) * skala);
      // Tonas in medan den samlar sig.
      gl.uniform1f(linje.u('styrka'), synlig * (stilla ? 1 : Math.min(klocka / 900, 1)));
      gl.uniform1f(linje.u('svep'), ((t * 0.42) % 2.6) * 1.2 - 1.5);
      gl.uniform1f(linje.u('hal'), ankare?.dataset.hal === undefined ? 0 : 1);
      gl.uniform1f(linje.u('energi'), energi);
      // Ljusast vinner: där två bitar möts eller viker sig blir det aldrig dubbelt ljus.
      gl.blendEquation(gl.MAX);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PUNKTER - 1);
      gl.blendEquation(gl.FUNC_ADD);
    }
  }

  function bild(tid: number) {
    ram = 0;
    if (slut) return;
    const mellan = tid - forra;
    forra = tid;
    if (bilder++ % 12 === 0) hittaAnkare();

    // Tolv millisekunder släpper igenom varje bild på 60 Hz och varannan på 120 Hz.
    if (!dolt && tid - ritad > (sparsam || (synlig < 0.05 && framme() === 1) ? 30 : 12)) {
      const steg = Math.min(tid - ritad, LANGST);
      klocka += steg;
      rita(steg / 1000);
      ritad = tid;
    }

    if (stilla) return;
    // Hinner den inte med: lägre upplösning, därefter färre bilder. Sidbytets
    // egna hack räknas inte, och ett enstaka långt uppehåll väger lagom.
    if (mellan < 400 && framme() === 1) langsam += (Math.min(mellan, 90) - langsam) * 0.03;
    if (!sparsam && langsam > 45 && bilder > 60) {
      langsam = 0;
      bilder = 1;
      if (niva < TATHET.length - 1) {
        niva++;
        matt();
      } else {
        sparsam = true;
        vidSparsam();
      }
    }
    begar();
  }

  function begar() {
    if (!ram && !slut && !document.hidden) ram = requestAnimationFrame(bild);
  }

  const vidStorlek = new ResizeObserver(() => {
    matt();
    if (stilla) bilder = 0;
    begar();
  });
  const vidSynlig = () => {
    forra = performance.now();
    // iOS kan ha slängt den bild som väntade när appen lades undan.
    cancelAnimationFrame(ram);
    ram = 0;
    begar();
  };
  const vidRull = () => {
    if (stilla) begar();
  };

  let grepp: { id: number; x: number; fran: number; tid: number } | null = null;
  const vidNer = (e: PointerEvent) => {
    energi = Math.min(energi + 0.45, 1);
    slag = { x: e.clientX, y: e.clientY, tid: klocka };
    const pa = e.target instanceof Element && e.target.closest('[data-karnyta]');
    if (pa) {
      grepp = { id: e.pointerId, x: e.clientX, fran: e.clientX, tid: performance.now() };
      energi = 1;
    }
  };
  const vidDrag = (e: PointerEvent) => {
    malX = (e.clientX / bredd - 0.5) * 1.6;
    malY = (e.clientY / hojd - 0.5) * 1.2;
    if (grepp?.id !== e.pointerId) return;
    fart = Math.max(-9, Math.min(9, fart + (e.clientX - grepp.x) * 0.045));
    grepp.x = e.clientX;
  };
  const vidSlapp = (e: PointerEvent) => {
    const g = grepp;
    if (g?.id === e.pointerId) {
      grepp = null;
      // Ett tryck på kärnan: den far isär och samlar sig igen.
      if (e.type === 'pointerup' && Math.abs(e.clientX - g.fran) < 8 && performance.now() - g.tid < 400 && framme() === 1) {
        lagg(sikte);
        bytestid = 1500;
        bytt = klocka;
      }
    }
    // Musen ligger kvar där den är, men fingret har lämnat skärmen.
    if (e.pointerType !== 'mouse') malX = malY = 0;
  };
  // Telefonens lutning mot hur den brukar hållas; vilan följer sakta efter.
  let vila: [number, number] | null = null;
  const vidLutning = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || e.beta === null) return;
    vila ??= [e.gamma, e.beta];
    vila[0] += (e.gamma - vila[0]) * 0.008;
    vila[1] += (e.beta - vila[1]) * 0.008;
    const klamp = (n: number) => Math.max(-1.3, Math.min(1.3, n / 16));
    gyroX = klamp(e.gamma - vila[0]);
    gyroY = klamp(e.beta - vila[1]);
  };
  const passiv = { passive: true } as const;

  /** Lägger formen punkterna utgår ifrån. */
  function lagg(fran: Float32Array) {
    nu = fran;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufA);
    gl.bufferData(gl.ARRAY_BUFFER, nu, gl.DYNAMIC_DRAW);
  }

  // Bygg de andra formerna i förväg, så att första flikbytet inte väntar på dem.
  const forvarm = setTimeout(() => {
    for (const f of ['klot', 'torn', 'mynt', 'kvitto', 'hantel', 'lampa'] as const) form(f);
  }, 800);

  matt();
  hittaAnkare();
  vidStorlek.observe(canvas);
  document.addEventListener('visibilitychange', vidSynlig);
  document.addEventListener('scroll', vidRull, { passive: true, capture: true });
  if (!stilla) {
    document.addEventListener('pointerdown', vidNer, passiv);
    document.addEventListener('pointermove', vidDrag, passiv);
    document.addEventListener('pointerup', vidSlapp, passiv);
    document.addEventListener('pointercancel', vidSlapp, passiv);
    if (lutning) window.addEventListener('deviceorientation', vidLutning, passiv);
  }
  begar();

  return {
    byt(nasta) {
      const nyForm = form(nasta.form);
      if (nyForm !== sikte) {
        // Avbryts ett byte halvvägs börjar nästa där punkterna är just nu.
        const m = framme();
        if (m < 1) {
          const har = new Float32Array(nu.length);
          for (let i = 0; i < PUNKTER; i++) {
            const k0 = Math.min(Math.max((m - tur[i] * 0.45) / 0.55, 0), 1);
            const k = k0 * k0 * (3 - 2 * k0);
            for (let j = i * 4; j < i * 4 + 4; j++) har[j] = nu[j] + (sikte[j] - nu[j]) * k;
          }
          lagg(har);
        } else {
          lagg(sikte);
        }
        sikte = nyForm;
        gl.bindBuffer(gl.ARRAY_BUFFER, bufB);
        gl.bufferData(gl.ARRAY_BUFFER, sikte, gl.DYNAMIC_DRAW);
      }
      bytt = klocka;
      bytestid = 1300;
      lage = nasta;
      bilder = 0;
      begar();
    },
    stang() {
      slut = true;
      cancelAnimationFrame(ram);
      clearTimeout(forvarm);
      vidStorlek.disconnect();
      document.removeEventListener('visibilitychange', vidSynlig);
      document.removeEventListener('scroll', vidRull, { capture: true });
      document.removeEventListener('pointerdown', vidNer);
      document.removeEventListener('pointermove', vidDrag);
      document.removeEventListener('pointerup', vidSlapp);
      document.removeEventListener('pointercancel', vidSlapp);
      window.removeEventListener('deviceorientation', vidLutning);
      for (const [el] of svavare) el.style.transform = '';
    },
  };
}
