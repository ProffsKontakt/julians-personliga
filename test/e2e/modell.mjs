/*
 * Låtsasmodellen. Sökningarna får en strömmad text med en källa, och
 * sammanställningen får rätt form: köptips när frågan har kandidater, annars en
 * lägesbild. Det sista tipset gäller ett papper som inte finns.
 */
const usage = { input_tokens: 1, output_tokens: 1, server_tool_use: { web_search_requests: 5, web_fetch_requests: 0 } };
const UNDERLAG = 'Riksbanken höll styrräntan stilla och räknar med att den ligger kvar. '.repeat(8);

const lagesbild = {
  laget: 'Räntorna i USA stiger medan svensk inflation ligger under målet.',
  andrat: null,
  drivkrafter: [
    {
      rubrik: 'Amerikanska räntor över fyra procent', riktning: 'motvind', styrka: 'stor', orsak: 'Vinster långt fram blir mindre värda.',
      innehav: ['Testbolaget B'], prisat: 'En sänkning i vår är inräknad.', kallor: [1, 99],
    },
  ],
  scenarier: ['Mjuk landning', 'Räntan biter', 'Kreditoro'].map((namn, i) => ({
    namn, sannolikhet: ['troligast', 'mojligt', 'svans'][i], vad: 'Vinsterna håller.', portfoljen: 'Följer med uppåt.', tecken: 'Arbetslösheten.',
  })),
  innehav: [{ namn: 'Testbolaget B', lage: 'neutralt', varfor: 'Inget nytt.', bevaka: 'Rapporten.' }],
  handla: [{ vad: 'Behåll månadssparandet', varfor: 'Inget talar för att vänta.', nar: 'Nu', emot: 'Värderingen är hög.', kallor: [1] }],
  kalender: [
    { datum: '2099-01-27', handelse: 'Fed lämnar räntebesked', varfor: 'Styr teknikaktierna' },
    { datum: '2020-01-01', handelse: 'Gammal händelse', varfor: 'Ska aldrig synas' },
  ],
  osakert: ['Hur tullarna slår mot vinsterna.'],
};

const tips = (id, overtygelse) => ({
  id, overtygelse, tes: 'Bred, billig och fyller det som saknas.', skal: ['Avgiften är låg.'], roll: 'Ger spridning.', risker: ['Dollarn kan falla.'],
  andrar: 'Om avgiften höjs.', sa: 'Dela upp på tre månader.', andel: 60, kallor: [1, 7],
});

/**
 * Svaret på en fråga om ett papper: en mening före sökningen, som aldrig ska synas
 * i svaret, och sedan bedömningen. "långsamt" i frågan drar ut på det.
 */
async function pappersvar(fraga, res, e, svar) {
  const sist = fraga.messages.at(-1).content;
  const block = (index, content_block, ...deltan) => {
    e('content_block_start', { index, content_block });
    for (const delta of deltan) e('content_block_delta', { index, delta });
    e('content_block_stop', { index });
  };
  const text = (t) => ({ type: 'text_delta', text: t });
  e('message_start', { message: { ...svar, content: [], stop_reason: null } });
  block(0, { type: 'text', text: '' }, text('Jag söker efter mer.'));
  block(1, { type: 'server_tool_use', id: 's', name: 'web_search', input: {} });
  block(2, { type: 'web_search_tool_result', tool_use_id: 's', content: [] });
  if (sist.includes('långsamt')) await new Promise((klar) => setTimeout(klar, 2_500));
  const kalla = { type: 'web_search_result_location', url: 'https://example.com/a', title: 'En källa', cited_text: 'x', encrypted_index: 'y' };
  tillJarvis.set(sist.split(': ').at(-1), { messages: fraga.messages });
  const tidigare = fraga.messages.filter((m) => m.role === 'user').length - 2;
  const inledning = /bra investering/.test(sist) ? 'BEDÖMNING: Vänta\n\n' : '';
  block(3, { type: 'text', text: '' }, text(`${inledning}Vinsten räcker inte till **dagens kurs**`), { type: 'citations_delta', citation: kalla });
  block(4, { type: 'text', text: '' }, text(`.\n\n## Talar emot\n- Tidigare frågor: ${tidigare}\n- <b>Ingen kod</b> körs`));
  e('message_delta', { delta: { stop_reason: 'end_turn' }, usage });
  e('message_stop', {});
  res.end();
}

export const tillJarvis = new Map();
/** Namnen på de sökningar i algoritmen som ska svara utan en enda källa. */
export const tysta = new Set();
/** Frågorna i den breda granskningen, i den ordning de kom. */
export const breda = [];

/** Jarvis svarar med ett belopp som inte finns och ett som delas mitt i namnet. */
async function jarvissvar(fraga, res, e, svar) {
  const sist = fraga.messages.at(-1).content.split('\n\n').at(-1);
  tillJarvis.set(sist, { system: fraga.system, messages: fraga.messages });
  e('message_start', { message: { ...svar, content: [], stop_reason: null } });
  e('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  const manad = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit' }).format();
  const delar = [`Ni har sålt för {{bolag.${manad}`, '.ordervarde}} den här månaden.\n\n- **Trenden** är', ' för kort.\n- Påhittat: {{mal.hittepa}}'];
  // Innan första ordet kommer syns bara vad Jarvis gör. Det ska hinna synas i testet.
  if (sist.includes('långsamt')) await new Promise((klar) => setTimeout(klar, 600));
  for (const text of delar) {
    e('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    await new Promise((klar) => setTimeout(klar, sist.includes('långsamt') ? 900 : 30));
  }
  e('content_block_stop', { index: 0 });
  e('message_delta', { delta: { stop_reason: 'end_turn' }, usage });
  e('message_stop', {});
  res.end();
}

export function modell(fraga, res) {
  const svar = { id: 'm', type: 'message', role: 'assistant', model: 'x', usage };
  // Söker modellen genom egen kod följer inga källor med. Därför får det aldrig stå kvar som förval.
  if (fraga.tools?.some((t) => t.name === 'web_search' && t.allowed_callers?.join() !== 'direct')) return void res.writeHead(400).end('{}');
  if (fraga.stream) {
    res.setHeader('content-type', 'text/event-stream');
    const e = (type, o) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
    const kalla = { type: 'web_search_result_location', url: 'https://example.com/a', title: 'En källa', cited_text: 'x', encrypted_index: 'y' };
    if (String(fraga.system).includes('BEDÖMNING')) return void pappersvar(fraga, res, e, svar);
    if (String(fraga.system).startsWith('Du är Jarvis')) return void jarvissvar(fraga, res, e, svar);
    // Källan säger något om vart och ett av bolagen i frågan.
    const sokt = JSON.stringify(fraga.messages);
    kalla.cited_text = [...sokt.matchAll(/- id \d+ · (.*?) · /g)].map((m) => `${m[1]} växte.`).join(' ');
    const tyst = tysta.has('nyheterna') && sokt.includes('viktigaste om\\nkryptomarknaden');
    e('message_start', { message: { ...svar, content: [], stop_reason: null } });
    e('content_block_start', { index: 0, content_block: { type: 'text', text: '', citations: [] } });
    e('content_block_delta', { index: 0, delta: { type: 'text_delta', text: UNDERLAG } });
    if (!tyst) e('content_block_delta', { index: 0, delta: { type: 'citations_delta', citation: kalla } });
    e('content_block_stop', { index: 0 });
    e('message_delta', { delta: { stop_reason: 'end_turn' }, usage });
    e('message_stop', {});
    return res.end();
  }
  if (String(fraga.system).startsWith('Du betygsätter aktier')) {
    const fick = fraga.messages[0].content;
    breda.push({ model: fraga.model, system: fraga.system, fick });
    // Lägre id ger högre betyg, med lite olika svar varje gång. Bolag 30 glöms alltid bort.
    const betyg = [...fick.matchAll(/^- id (\d+) · /gm)].filter((m) => m[1] !== '5029').map((m) => ({ id: m[1], sannolikhet: 75 - (Number(m[1]) - 5000) + (breda.length % 3) }));
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ ...svar, content: [{ type: 'text', text: JSON.stringify({ betyg }) }], stop_reason: 'end_turn' }));
  }
  if (String(fraga.system).startsWith('Du föreslår')) {
    const fick = fraga.messages[0].content;
    tillJarvis.set(`förslag:${fick.match(/Frågat hittills:\n(?:- .*\n)*- (.*)\n/)?.[1]}`, { model: fraga.model, messages: fraga.messages });
    if (fick.includes('utan förslag')) return void res.writeHead(400).end('{}');
    // Den tredje är ett belopp och ska aldrig visas.
    const ut = { amne: 'foretag', fraga1: 'Varför vände marginalen?', fraga2: '2. Vad kan vi göra åt den?', fraga3: 'Når vi {{mal.ordervarde}}?', fraga4: 'Hur säker är siffran?', fraga5: 'Hur såg det ut i våras?', fraga6: 'Vad händer om det fortsätter?' };
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ ...svar, content: [{ type: 'text', text: JSON.stringify(ut) }], stop_reason: 'end_turn' }));
  }
  if (String(fraga.system).startsWith('Du sköter ett simulerat')) {
    const fick = fraga.messages[0].content;
    const agt = fick.match(/^- id (\d+) · .* av kontot/m)?.[1];
    const aktier = [...fick.matchAll(/^- id (\d+) · .* poäng/gm)].map((m) => m[1]);
    const aktie = aktier[0];
    const stammas = [...(fick.split('# Att stämma av\n')[1]?.split('\n# ')[0] ?? '').matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
    const kop = (id, o) => ({
      id, andel: 15, stopp: 12, tes: 'Marknaden underskattar hur länge efterfrågan håller i sig efter rapporten.', skal: ['Ordrarna växte.', 'Marginalen steg.'],
      fel: 'Om ordrarna krymper i nästa rapport.', dagar: 90, overtygelse: 'medel', kallor: [1], ...o,
    });
    const ut = {
      // Den sista aktien får inget betyg, och ett papper som inte finns får ett.
      betyg: [...aktier.slice(0, -1).map((id, i) => ({ id, sannolikhet: 70 - i, skal: i % 2 ? 'rapport' : 'trend' })), { id: '123456789', sannolikhet: 90, skal: 'nyhet' }],
      facit: stammas.map((nr) => ({ nr, utfall: 'slog_in', varfor: 'Ordrarna växte som väntat.', lardom: 'Köp först när ordrarna är bekräftade.' })),
      laget: 'Räntorna faller och börserna stiger.', lardom: null, avstod: [{ namn: 'Guld', varfor: 'Har redan stigit.' }],
      salj: agt ? [{ id: agt, varfor: 'Tesen har slagit in.' }] : [],
      kop: agt ? [kop(aktier.at(-1))] : [kop(aktie), kop('384747', { andel: 50 }), kop('BTC', { kallor: [] }), kop('123456789')],
    };
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ ...svar, content: [{ type: 'text', text: JSON.stringify(ut) }], stop_reason: 'end_turn' }));
  }
  const ids = [...fraga.messages[0].content.matchAll(/^- id (\d+) · /gm)].map((m) => m[1]);
  const ut =
    ids.length > 0
      ? { sammanfattning: 'Portföljen lutar tungt mot ett bolag.', tips: [tips(ids[0], 'hog'), tips('999999999', 'lag')], avstod: [{ namn: 'Fond 9', varfor: 'Dyr.' }] }
      : lagesbild;
  res.setHeader('content-type', 'application/json');
  return res.end(JSON.stringify({ ...svar, content: [{ type: 'text', text: JSON.stringify(ut) }], stop_reason: 'end_turn' }));
}
