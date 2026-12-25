const VANTAN = 20_000;
const FORSOK = 15;

/**
 * En hel omgång från telefonen: först den breda granskningen, sedan sökningarna och besluten. Två anrop,
 * eftersom de inte ryms i ett. Går granskningen fel väljs aktierna på poäng i stället, och omgången säger det.
 * `vidSokning` anropas när servern tagit emot omgången. Därefter blir den klar även om appen stängs.
 */
export async function korOmgang(auto: boolean, vidSokning?: () => void): Promise<{ error?: string; message?: string }> {
  const kropp = JSON.stringify(auto ? { auto } : {});
  const fraga = (vag: string) => fetch(`/api/kapital/algoritm/${vag}`, { method: 'POST', body: kropp });
  // Svaret läses till slutet. Först då är granskningen sparad.
  await fraga('bredd').then((r) => r.text()).catch(() => {});
  for (let n = 0; ; n++) {
    const res = await fraga('omgang');
    // Granskningen kan pågå sedan appen var öppen sist, eller i en annan telefon.
    if (res.status === 409) {
      const ut = await res.json();
      if (ut.error !== 'pagar' || n >= FORSOK) return ut;
      await new Promise((klar) => setTimeout(klar, VANTAN));
      continue;
    }
    vidSokning?.();
    return res.json();
  }
}
