/**
 * Frågorna man kan trycka på under ett svar. Följdfrågorna skriver en liten modell,
 * de allmänna väljs här, så att de finns direkt och inte kostar något.
 */
export const AMNEN = ['foretag', 'kapital', 'kvitton', 'kraft', 'annat'] as const;
export type Amne = (typeof AMNEN)[number];
export interface Forslag {
  /** Vad svaret handlade om, så att de allmänna frågorna kan handla om något annat. */
  amne: Amne;
  fragor: string[];
}

export const ANTAL = 4;
const LANGST = 120;

const ALLMANNA: Record<Amne, string[]> = {
  annat: ['Hur ligger jag till?', 'Vad borde jag göra åt först?'],
  kapital: [
    'Hur går mina fonder?',
    'Vad är jag för beroende av?',
    'Vilken fond är svagast, och varför?',
    'Vad har hänt på marknaden den här veckan?',
    'Vilka bolag äger jag mest av genom fonderna?',
    'Betalar jag för mycket i fondavgifter?',
  ],
  foretag: [
    'Hur ser trenden ut i bolaget?',
    'Når vi målet i den här takten?',
    'Vad drar ner marginalen i bolaget?',
    'Vilken leadkälla går bäst?',
    'Hur tunga är de fasta kostnaderna?',
    'Hur ser säljpipelinen ut?',
  ],
  kvitton: ['Vart går matpengarna?', 'Äter jag dyrare än förra månaden?', 'Var kan jag spara på maten?', 'Vad köper jag oftast?'],
  kraft: ['Tränar jag mer eller mindre än förut?', 'Vad borde nästa pass vara?', 'Vad tränar jag för lite?', 'I vilken övning går det bäst?'],
};

const likadan = (f: string) => f.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Fyra frågor om något annat än svaret, en ur varje del i tur och ordning. */
export function allmannaFragor({
  sida,
  amne,
  finns,
  stallda,
}: {
  sida: string;
  /** `null` innan något är sagt. Då kommer sidans egna frågor först. */
  amne: Amne | null;
  /** Delar som har något inlagt. De andra används bara om det annars blir för få. */
  finns: Amne[];
  stallda: string[];
}): string[] {
  const redan = new Set(stallda.map(likadan));
  const dennaDel = AMNEN.find((a) => sida.startsWith(`/${a}`)) ?? 'annat';
  const delar = [dennaDel, ...(['annat', 'kapital', 'foretag', 'kvitton', 'kraft'] as const).filter((a) => a !== dennaDel)].filter((a) => a !== amne);
  const kvar = (a: Amne) => ALLMANNA[a].filter((f) => !redan.has(likadan(f)));
  const iTur = (amnen: Amne[]) => {
    const hogar = amnen.map(kvar);
    return Array.from({ length: Math.max(0, ...hogar.map((h) => h.length)) }, (_, i) => hogar.flatMap((h) => h[i] ?? [])).flat();
  };
  const medData = delar.filter((a) => a === 'annat' || a === dennaDel || finns.includes(a));
  return [
    ...new Set([...(amne === null ? kvar(dennaDel) : []), ...iTur(medData), ...iTur(delar.filter((a) => !medData.includes(a)))]),
  ].slice(0, ANTAL);
}

/** Modellens förslag. Ett belopp eller en upprepning tas bort hellre än visas. */
export function tvatta(r: { amne: Amne; fragor: string[] }, stallda: string[]): Forslag | null {
  const sedda = new Set(stallda.map(likadan));
  const fragor = r.fragor
    .map((f) => f.replace(/\s+/g, ' ').replace(/^(?:["”'\s-]|\d[.)]\s)+|["”'\s]+$/g, ''))
    .filter((f) => {
      const nyckel = likadan(f);
      if (!nyckel || f.length > LANGST || /[{}]/.test(f) || sedda.has(nyckel)) return false;
      sedda.add(nyckel);
      return true;
    })
    .slice(0, ANTAL);
  return fragor.length > 0 ? { amne: r.amne, fragor } : null;
}
