'use client';

import type { Factor } from '@supabase/supabase-js';
import { Button } from 'konsta/react';
import { useCallback, useEffect, useState } from 'react';
import { IconCheck, IconWarning } from '@/components/icons';
import { RaderaKnapp } from '@/components/sparning';
import { GlassCard } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';

type Ny = { id: string; qr: string; hemlighet: string; uri: string };

/** Slår på, lägger till och tar bort tvåfaktor med en autentiseringsapp. */
export default function Tvafaktor() {
  const [faktorer, setFaktorer] = useState<Factor[] | null>(null);
  const [ny, setNy] = useState<Ny | null>(null);
  const [kod, setKod] = useState('');
  const [fel, setFel] = useState<string | null>(null);
  const [arbetar, setArbetar] = useState(false);

  const las = useCallback(async () => {
    const { data, error } = await supabaseBrowser().auth.mfa.listFactors();
    if (error) setFel(error.message);
    else setFaktorer(data.totp);
  }, []);
  useEffect(() => void las(), [las]);

  async function borja() {
    setArbetar(true);
    setFel(null);
    const mfa = supabaseBrowser().auth.mfa;
    // En påbörjad men aldrig bekräftad faktor går inte att återuppta.
    const { data: alla } = await mfa.listFactors();
    for (const f of alla?.all ?? []) {
      if (f.status !== 'verified') await mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await mfa.enroll({
      factorType: 'totp',
      issuer: 'Jarvis',
      friendlyName: `App ${new Date().toLocaleString('sv-SE')}`,
    });
    setArbetar(false);
    if (error) return setFel(error.message);
    setNy({ id: data.id, qr: data.totp.qr_code, hemlighet: data.totp.secret, uri: data.totp.uri });
  }

  async function bekrafta(e: React.FormEvent) {
    e.preventDefault();
    if (!ny) return;
    setArbetar(true);
    setFel(null);
    const auth = supabaseBrowser().auth;
    const { error } = await auth.mfa.challengeAndVerify({ factorId: ny.id, code: kod });
    if (error) {
      setFel('Koden stämde inte. Vänta in nästa och försök igen.');
    } else {
      // Sessioner från före tvåfaktorn har aldrig visat någon kod.
      await auth.signOut({ scope: 'others' });
      setNy(null);
      setKod('');
      await las();
    }
    setArbetar(false);
  }

  async function taBort(id: string) {
    const { error } = await supabaseBrowser().auth.mfa.unenroll({ factorId: id });
    if (error) {
      setFel(error.message);
      return false;
    }
    await las();
    return true;
  }

  return (
    <GlassCard>
      {faktorer?.length === 0 && !ny && (
        <p className="mb-3 text-[13px] leading-relaxed text-[var(--ink-2)]">
          Av. Den som kommer över ditt lösenord eller din mejl kommer åt allt här. Med tvåfaktor
          krävs även en kod från din telefon.
        </p>
      )}

      {faktorer !== null && faktorer.length > 0 && (
        <>
          <p className="flex items-center gap-2 text-[14px] text-white">
            <IconCheck className="w-5 h-5 text-[var(--accent)]" /> Tvåfaktor är på
          </p>
          <ul className="my-2 divide-y divide-[var(--hair)]">
            {faktorer.map((f) => (
              <li key={f.id} className="flex items-center justify-between py-1">
                <span className="text-[13px] text-[var(--ink-2)]">{f.friendly_name ?? 'App'}</span>
                <RaderaKnapp
                  etikett={`Ta bort ${f.friendly_name ?? 'faktorn'}`}
                  fraga={
                    faktorer.length === 1
                      ? 'Tvåfaktor stängs av helt. Då räcker lösenordet för att komma in.'
                      : 'Koderna från den här appen slutar fungera.'
                  }
                  onRadera={() => taBort(f.id)}
                />
              </li>
            ))}
          </ul>
          {faktorer.length === 1 && !ny && (
            <p className="mb-3 text-[13px] leading-relaxed text-[var(--ink-3)]">
              Lägg till en reserv på en annan enhet. Tappar du den enda är du utelåst tills du tar
              bort faktorn i Supabase.
            </p>
          )}
        </>
      )}

      {ny ? (
        <form onSubmit={bekrafta} className="flex flex-col gap-3">
          <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
            Skanna koden med din autentiseringsapp. Sitter du på telefonen: öppna appen direkt eller
            klistra in nyckeln.
          </p>
          <img src={ny.qr} alt="QR-kod för autentiseringsappen" className="mx-auto w-44 rounded-lg bg-white p-2" />
          <a href={ny.uri} className="text-center text-[14px] font-medium text-[var(--accent)]">
            Öppna i autentiseringsapp
          </a>
          <code className="well select-all break-all p-3 text-center text-[13px] text-white">
            {ny.hemlighet}
          </code>
          <KodFalt value={kod} onChange={setKod} />
          <Button rounded type="submit" disabled={kod.length !== 6 || arbetar} className="btn-tron">
            {arbetar ? 'Kontrollerar…' : 'Slå på'}
          </Button>
          <button type="button" onClick={() => setNy(null)} className="text-[13px] text-[var(--ink-2)]">
            Avbryt
          </button>
        </form>
      ) : (
        faktorer !== null && (
          <Button rounded outline={faktorer.length > 0} onClick={() => void borja()} disabled={arbetar}>
            {faktorer.length > 0 ? 'Lägg till reserv' : 'Slå på tvåfaktor'}
          </Button>
        )
      )}

      {fel && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-white/70">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" /> {fel}
        </p>
      )}
    </GlassCard>
  );
}

export function KodFalt({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      placeholder="6 siffror"
      aria-label="Tvåfaktorskod"
      className="field tnum px-4 py-3 text-center text-[20px] tracking-[0.3em]"
    />
  );
}
