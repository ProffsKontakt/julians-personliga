import { form, PUNKTER, utspritt, type Form } from './former';

/**
 * Rummet bakom appen: ett rutnätsgolv, damm och kärnan. Ren WebGL2 utan
 * bibliotek; three.js hade ensamt vägt mer än halva appen.
 *
 * Tre saker håller den billig på en telefon:
 *  - i vila ritas högst 30 bilder i sekunden, full takt bara när något händer
 *  - den står stilla när fliken är dold eller ett ark täcker den
 *  - hinner telefonen inte med sänks först upplösningen, sedan antalet bilder.
 *    Den stannar aldrig: ett par hackiga bilder vid ett sidbyte hade annars
 *    släckt rörelsen tills appen laddades om
 */

const PUNKT_VS = `#version 300 es
precision highp float;
in vec3 a; in vec3 b; in float s;
uniform vec2 vy, mitten, vrid;
uniform float m, t, radie, storlek, styrka, svep, hal, energi;
out float ljus;
void main() {
  float k = smoothstep(s * .45, s * .45 + .55, m);
  float lyft = sin(3.14159 * k);
  vec3 p = mix(a, b, k);
  float y0 = p.y;
  p *= 1. + lyft * (.2 + .5 * s) + .012 * sin(t * 1.3 + s * 40.) + energi * .07 * s;
  float v = vrid.x + lyft * (s - .5) * 2.4;
  p.xz = mat2(cos(v), sin(v), -sin(v), cos(v)) * p.xz;
  p.yz = mat2(cos(vrid.y), sin(vrid.y), -sin(vrid.y), cos(vrid.y)) * p.yz;
  float d = 3.4 / (3.4 - p.z);
  vec2 q = p.xy * d;
  // Aldrig pow() här: ett negativt tal i pow() är odefinierat, och blir det NaN
  // på en iPhone försvinner punkten.
  float avst = (y0 - svep) * 8.;
  float band = exp(-avst * avst);
  ljus = styrka * mix(.12, .85, smoothstep(-1., 1., p.z)) * (.65 + .5 * s);
  ljus += styrka * (band * .7 + energi * .3);
  // Signaler som löper längs formens linjer. Punkterna ligger i ordning längs dem.
  float gang = fract(float(gl_VertexID) / 1200. - t * .1);
  float signal = smoothstep(.93, 1., gang) * step(svep, 8.);
  ljus += styrka * signal * .95;
  ljus *= mix(1., smoothstep(.2, .95, length(q * vec2(.72, 1.5))) * .85 + .15, hal);
  vec2 px = mitten + q * radie;
  gl_Position = vec4(px / vy * 2. - 1., 0., 1.);
  gl_PointSize = storlek * d * (.75 + .5 * s) * (1. + band * .45 + signal * .8);
}`;

const PUNKT_FS = `#version 300 es
precision mediump float;
in float ljus; uniform vec3 farg; out vec4 ut;
void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float a = (exp(-r * r * 5.) - .007) * ljus;
  if (a <= .004) discard;
  // Ljusast i mitten, dit färgen brinner ut mot vitt.
  ut = vec4(mix(farg, vec3(1.), exp(-r * r * 14.) * .55) * a, a);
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

const DAMM = 220;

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

  const punkt = program(gl, PUNKT_VS, PUNKT_FS);
  const rum = program(gl, RUM_VS, RUM_FS);

  const slump = new Float32Array(PUNKTER);
  for (let i = 0; i < PUNKTER; i++) slump[i] = Math.abs(Math.sin(i * 127.1) * 43758.5453) % 1;

  const attribut = (vao: WebGLVertexArrayObject, namn: string, data: Float32Array, n: number) => {
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const plats = gl.getAttribLocation(punkt.p, namn);
    gl.enableVertexAttribArray(plats);
    gl.vertexAttribPointer(plats, n, gl.FLOAT, false, 0, 0);
    return buf;
  };

  // Kärnan samlar sig ur dammet när appen öppnas.
  let sikte = form(forst.form);
  let nu = stilla ? sikte : utspritt(slump);
  const karnVao = gl.createVertexArray()!;
  const bufA = attribut(karnVao, 'a', nu, 3);
  const bufB = attribut(karnVao, 'b', sikte, 3);
  attribut(karnVao, 's', slump, 1);

  const damm = new Float32Array(DAMM * 3);
  for (let i = 0; i < damm.length; i++) damm[i] = slump[(i * 7) % PUNKTER] * 2 - 1;
  const dammVao = gl.createVertexArray()!;
  attribut(dammVao, 'a', damm, 3);
  attribut(dammVao, 'b', damm, 3);
  attribut(dammVao, 's', slump.subarray(0, DAMM), 1);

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
  let bytt = stilla ? -1e9 : performance.now();
  let bytestid = 2000;
  let skala = 1;
  let bredd = 0;
  let hojd = 0;
  let maxDpr = 2;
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
  let aktivTill = 0;
  let ram = 0;
  let forra = 0;
  let ritad = 0;
  let langsam = 0;
  let bilder = 0;
  let dolt = false;
  let slut = false;

  function matt() {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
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
  const framme = (tid: number) => (stilla ? 1 : Math.max(0, Math.min((tid - bytt) / bytestid, 1)));

  function rita(nuTid: number, dt: number) {
    const mjuk = (takt: number) => 1 - Math.exp(-dt * takt);
    for (let i = 0; i < 3; i++) farg[i] += (lage.farg[i] - farg[i]) * (stilla ? 1 : mjuk(5));

    const rull = sida?.scrollTop ?? 0;
    const steg = rull - rullat;
    rullat = rull;
    resa += dt * 0.22 + steg * 0.004;
    if (Math.abs(steg) > 0.5) {
      aktivTill = nuTid + 400;
      // Rullningen drar med sig kärnan, som ett hjul mot sidan.
      if (!stilla && Math.abs(steg) < 200) fart = Math.max(-5, Math.min(5, fart + steg * 0.012));
    }

    if (ankare?.isConnected) {
      const ruta = ankare.getBoundingClientRect();
      // Den rullar långsammare än innehållet och ligger därför djupare in.
      const mx = ruta.left + ruta.width / 2;
      const my = ruta.top + ruta.height / 2 + rull * 0.45;
      const mr = Math.min(ruta.width, ruta.height) / 2;
      const forstaGang = r === 0;
      const f = stilla || forstaGang ? 1 : mjuk(nuTid - bytt < 1400 ? 5.5 : 14);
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
    const t = nuTid / 1000;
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
    gl.uniform3f(rum.u('slag'), slag.x * skala, H - slag.y * skala, Math.min((nuTid - slag.tid) / 1000, 9));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(punkt.p);
    gl.uniform2f(punkt.u('vy'), canvas.width, H);
    gl.uniform3f(punkt.u('farg'), farg[0], farg[1], farg[2]);
    gl.uniform1f(punkt.u('t'), t);

    gl.bindVertexArray(dammVao);
    gl.uniform2f(punkt.u('mitten'), canvas.width / 2, H / 2 + rull * 0.12 * skala);
    gl.uniform2f(punkt.u('vrid'), t * 0.02 + lutaX * 0.12, lutaY * 0.08);
    gl.uniform1f(punkt.u('m'), 0);
    gl.uniform1f(punkt.u('radie'), Math.max(bredd, hojd) * 0.62 * skala);
    gl.uniform1f(punkt.u('storlek'), 3.2 * skala);
    gl.uniform1f(punkt.u('styrka'), 0.5);
    gl.uniform1f(punkt.u('svep'), 9);
    gl.uniform1f(punkt.u('hal'), 0);
    gl.uniform1f(punkt.u('energi'), 0);
    gl.drawArrays(gl.POINTS, 0, DAMM);

    if (synlig > 0.01) {
      gl.bindVertexArray(karnVao);
      gl.uniform2f(punkt.u('mitten'), ...mitt);
      gl.uniform2f(punkt.u('vrid'), vridX + lutaX * 0.3, 0.3 + lutaY * 0.22);
      gl.uniform1f(punkt.u('m'), framme(nuTid));
      gl.uniform1f(punkt.u('radie'), r * 0.84 * skala);
      gl.uniform1f(punkt.u('storlek'), Math.min(4.4, 2 + r * 0.017) * skala);
      gl.uniform1f(punkt.u('styrka'), synlig * 0.8);
      gl.uniform1f(punkt.u('svep'), ((t * 0.42) % 2.6) * 1.2 - 1.5);
      gl.uniform1f(punkt.u('hal'), ankare?.dataset.hal === undefined ? 0 : 1);
      gl.uniform1f(punkt.u('energi'), energi);
      gl.drawArrays(gl.POINTS, 0, PUNKTER);
    }
  }

  function bild(tid: number) {
    ram = 0;
    if (slut) return;
    const mellan = tid - forra;
    forra = tid;
    if (bilder++ % 12 === 0) hittaAnkare();

    const vantar = tid > aktivTill && tid - bytt > bytestid + 200 && tid - slag.tid > 1300 && energi < 0.03 && Math.abs(fart) < 0.05;
    if (!dolt && tid - ritad > (sparsam ? 60 : vantar ? 30 : 0)) {
      rita(tid, Math.min((tid - ritad) / 1000, 0.1));
      ritad = tid;
    }

    if (stilla) return;
    // Hinner den inte med: lägre upplösning, därefter färre bilder. Sidbytets
    // egna hack räknas inte, och ett enstaka långt uppehåll väger lagom.
    if (mellan < 400 && tid - bytt > bytestid + 200) langsam += (Math.min(mellan, 90) - langsam) * 0.03;
    if (!sparsam && langsam > 45 && bilder > 60) {
      langsam = 0;
      bilder = 1;
      if (maxDpr > 1) {
        maxDpr = 1;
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
    slag = { x: e.clientX, y: e.clientY, tid: performance.now() };
    const pa = e.target instanceof Element && e.target.closest('[data-karnyta]');
    if (pa) {
      grepp = { id: e.pointerId, x: e.clientX, fran: e.clientX, tid: slag.tid };
      energi = 1;
    }
  };
  const vidDrag = (e: PointerEvent) => {
    malX = (e.clientX / bredd - 0.5) * 1.6;
    malY = (e.clientY / hojd - 0.5) * 1.2;
    aktivTill = performance.now() + 300;
    if (grepp?.id !== e.pointerId) return;
    fart = Math.max(-9, Math.min(9, fart + (e.clientX - grepp.x) * 0.045));
    grepp.x = e.clientX;
  };
  const vidSlapp = (e: PointerEvent) => {
    const g = grepp;
    if (g?.id === e.pointerId) {
      grepp = null;
      const nu = performance.now();
      // Ett tryck på kärnan: den far isär och samlar sig igen.
      if (e.type === 'pointerup' && Math.abs(e.clientX - g.fran) < 8 && nu - g.tid < 400 && framme(nu) === 1) {
        lagg(sikte);
        bytestid = 1500;
        bytt = nu;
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
    const x1 = klamp(e.gamma - vila[0]);
    const y1 = klamp(e.beta - vila[1]);
    if (Math.abs(x1 - gyroX) + Math.abs(y1 - gyroY) > 0.02) aktivTill = performance.now() + 200;
    gyroX = x1;
    gyroY = y1;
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
        const m = framme(performance.now());
        if (m < 1) {
          const har = new Float32Array(nu.length);
          for (let i = 0; i < PUNKTER; i++) {
            const k0 = Math.min(Math.max((m - slump[i] * 0.45) / 0.55, 0), 1);
            const k = k0 * k0 * (3 - 2 * k0);
            for (let j = i * 3; j < i * 3 + 3; j++) har[j] = nu[j] + (sikte[j] - nu[j]) * k;
          }
          lagg(har);
        } else {
          lagg(sikte);
        }
        sikte = nyForm;
        gl.bindBuffer(gl.ARRAY_BUFFER, bufB);
        gl.bufferData(gl.ARRAY_BUFFER, sikte, gl.DYNAMIC_DRAW);
      }
      bytt = performance.now();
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
