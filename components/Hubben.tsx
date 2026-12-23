'use client';

import { Button } from 'konsta/react';
import { useStore } from '@/lib/store';
import { RaderaKnapp } from './sparning';
import { GlassCard } from './ui';

const TID = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** Kopplingen till hubben för det aktiva bolaget. Är ett annat bolag kopplat visas ingenting. */
export default function Hubben() {
  const { state, activeCompany, hubben, synkaHubben, kopplaFranHubben } = useStore();
  if (!activeCompany) return null;
  const synkad = activeCompany.hubbSynkadAt;
  if (!synkad && state.companies.some((c) => c.hubbSynkadAt)) return null;

  const egna = (r: { companyId: string; ursprung?: string }) =>
    r.companyId === activeCompany.id && r.ursprung !== 'crm';
  const affarer = state.deals.filter(egna).length;
  const kostnader = state.fixedCosts.filter(egna).length;
  const dubbelt = [
    affarer > 0 && `${affarer} ${affarer === 1 ? 'affär' : 'affärer'}`,
    kostnader > 0 && `${kostnader} ${kostnader === 1 ? 'kostnad' : 'kostnader'}`,
  ].filter(Boolean);

  return (
    <GlassCard className="mt-3 !p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] text-white">{synkad ? 'Kopplad till hubben' : 'Hubben'}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--ink-3)]">
            {synkad
              ? `Hämtad ${TID.format(new Date(synkad))}`
              : `Hämtar affärer och månadskostnader till ${activeCompany.namn}.`}
          </p>
        </div>
        <Button
          rounded
          outline
          className="!w-auto shrink-0 !px-4"
          disabled={hubben.pagar}
          onClick={() => void synkaHubben(activeCompany.id)}
        >
          {hubben.pagar ? 'Hämtar…' : synkad ? 'Hämta nu' : 'Koppla'}
        </Button>
        {synkad && (
          <RaderaKnapp
            className="-mr-2 p-2"
            etikett="Koppla från hubben"
            efter="Du kan koppla igen när du vill."
            fraga="Alla affärer och kostnader från hubben försvinner härifrån. Hubben påverkas inte, och det du lagt in för hand är kvar."
            onRadera={() => kopplaFranHubben(activeCompany.id)}
          />
        )}
      </div>
      {hubben.fel && (
        <p role="alert" className="mt-2 text-[13px] leading-relaxed text-[#ff6b4a]">
          {hubben.fel}
        </p>
      )}
      {dubbelt.length > 0 && (
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
          Inlagt för hand: {dubbelt.join(' och ')}. Det räknas {synkad ? 'också' : 'även efter kopplingen'},
          så finns något av det i hubben räknas det dubbelt.
        </p>
      )}
    </GlassCard>
  );
}
