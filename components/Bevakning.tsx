'use client';

import { Block, Button } from 'konsta/react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState, GlassCard, Row, SectionTitle } from '@/components/ui';
import type { Holding } from '@/lib/types';
import { kr } from '@/lib/utils';

interface BevakningRad {
  bolagId: string;
  nastaRapport: { datum: string; typ: string; period: string | null; bekraftat: boolean } | null;
  insyn: { koper: number; saljer: number; nettoSek: number; vdNettoSek: number } | null;
  blankning: { andel: number; antalPositioner: number; senast: string | null } | null;
  fel: string | null;
}

const RAPPORTTYP: Record<string, string> = {
  INTERIM: 'Delårsrapport',
  YEAR_END: 'Bokslutskommuniké',
  ANNUAL_REPORT: 'Årsredovisning',
  DIVIDEND: 'Utdelning',
  AGM: 'Årsstämma',
};

/** Rapportkalender, insynshandel och blankning från BörsAPI. Inga kurser. */
export default function Bevakning({ holdings }: { holdings: Holding[] }) {
  const kopplade = useMemo(() => holdings.filter((h) => h.borsapiId), [holdings]);
  const ids = kopplade.map((h) => h.borsapiId).join(',');
  const [rader, setRader] = useState<BevakningRad[] | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [forsok, setForsok] = useState(0);

  // Kalender, insyn och blankning drar ingen kvot, så de hämtas direkt.
  useEffect(() => {
    if (!ids) return;
    let aktuell = true;
    setRader(null);
    setFel(null);
    void (async () => {
      try {
        const res = await fetch('/api/borsdata/bevakning', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bolagIds: ids.split(',') }),
        });
        const svar = await res.json();
        if (!aktuell) return;
        if (res.ok) setRader(svar.bevakningar);
        else setFel(svar.message);
      } catch {
        if (aktuell) setFel('Bolagsdata gick inte att hämta. Försök igen om en stund.');
      }
    })();
    return () => {
      aktuell = false;
    };
  }, [ids, forsok]);

  const perBolag = useMemo(
    () => new Map((rader ?? []).map((r) => [r.bolagId, r])),
    [rader],
  );

  if (kopplade.length === 0) {
    return (
      <Block className="!mt-6">
        <EmptyState
          title="Inga svenska aktier än"
          body="Här syns rapportdatum, insynshandel och blankning för de svenska bolag du äger direkt. Sök upp aktien när du lägger in den, så kopplas den. Fonder och utländska aktier täcks inte."
        />
      </Block>
    );
  }

  return (
    <Block className="!mt-0 space-y-0">
      {!rader && !fel && (
        <p className="px-1 pt-7 text-[14px] text-[var(--ink-3)]">Hämtar bolagsdata…</p>
      )}
      {fel && (
        <GlassCard className="mt-7 space-y-3">
          <p className="text-[14px] leading-relaxed text-white/75">{fel}</p>
          <Button rounded outline onClick={() => setForsok((n) => n + 1)}>
            Försök igen
          </Button>
        </GlassCard>
      )}

      {rader && (
        <>
          <SectionTitle>Vad händer i bolagen</SectionTitle>
          <div className="space-y-3">
            {kopplade.map((h) => {
              const rad = perBolag.get(h.borsapiId!);
              const netto = rad?.insyn?.nettoSek ?? 0;
              return (
                <GlassCard key={h.id} className="space-y-3">
                  <div>
                    <h3 className="text-[16px] font-semibold text-white">{h.name}</h3>
                    <p className="text-[12px] text-[var(--ink-3)]">
                      {[h.ticker, h.borsapiNamn !== h.name ? h.borsapiNamn : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  {rad?.fel && (
                    <p className="text-[12px] text-[#ff6b4a]">{rad.fel}</p>
                  )}

                  <div className="grid grid-cols-1 gap-2">
                    <Row
                      label="Nästa rapport"
                      sub={
                        rad?.nastaRapport
                          ? [
                              RAPPORTTYP[rad.nastaRapport.typ] ?? rad.nastaRapport.typ,
                              rad.nastaRapport.period,
                              rad.nastaRapport.bekraftat ? 'bekräftat' : 'preliminärt',
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : 'Inget datum publicerat'
                      }
                      value={rad?.nastaRapport?.datum ?? '–'}
                    />
                    <Row
                      label="Insynshandel, 90 dagar"
                      sub={
                        rad?.insyn
                          ? `${rad.insyn.koper} köp · ${rad.insyn.saljer} sälj${
                              rad.insyn.vdNettoSek
                                ? ` · VD netto ${kr(rad.insyn.vdNettoSek)}`
                                : ''
                            }`
                          : 'Ingen insynshandel registrerad'
                      }
                      value={
                        rad?.insyn ? (
                          <span
                            className={
                              netto > 0
                                ? 'text-[var(--accent)]'
                                : netto < 0
                                  ? 'text-[#ff6b4a]'
                                  : 'text-white/70'
                            }
                          >
                            {netto > 0 ? '+' : ''}
                            {kr(netto)}
                          </span>
                        ) : (
                          '–'
                        )
                      }
                    />
                    <Row
                      label="Blankat"
                      sub={
                        rad?.blankning && rad.blankning.antalPositioner > 0
                          ? `${rad.blankning.antalPositioner} aktiva positioner${
                              rad.blankning.senast ? ` · senast ${rad.blankning.senast}` : ''
                            }`
                          : 'Inga anmälda positioner över 0,5 %'
                      }
                      value={
                        rad?.blankning && rad.blankning.andel > 0
                          ? `${rad.blankning.andel.toFixed(2).replace('.', ',')} %`
                          : '–'
                      }
                    />
                  </div>
                </GlassCard>
              );
            })}
          </div>

          <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
            Insynshandel mäts över 90 dagar. Trettio dagar blir brus av en enskild transaktion,
            trehundrasextiofem jämnar ut allt som faktiskt säger något. Blankningsandelen räknar
            bara positioner över 0,5 %, eftersom det är där anmälningsplikten går.
          </p>
        </>
      )}
    </Block>
  );
}
