'use client';

import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { IconSparkle, IconWarning } from '@/components/icons';
import { doman } from '@/components/marknad/Kallor';
import Omvarldsvy from '@/components/marknad/Omvarldsvy';
import TipsLank from '@/components/marknad/TipsLank';
import { GlassCard, SectionTitle } from '@/components/ui';
import { valuate } from '@/lib/analytics';
import { useStore } from '@/lib/store';

export default function Omvarld() {
  const { state, valutor, reload } = useStore();
  const [laddar, setLaddar] = useState(false);
  const [fel, setFel] = useState<{ text: string; brots: boolean } | null>(null);
  const bild = state.omvarldsbild;

  async function hamta() {
    setLaddar(true);
    setFel(null);
    const varden = valuate(state.holdings, valutor.kurser);
    const total = varden.reduce((a, v) => a + v.marketValue, 0) || 1;
    try {
      const res = await fetch('/api/kapital/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Andelar, aldrig kronor.
        body: JSON.stringify({
          holdings: varden.map(({ holding: h, marketValue }) => ({
            name: h.name,
            ticker: h.ticker,
            isin: h.isin,
            kind: h.kind,
            share: marketValue / total,
            currency: h.currency,
            tags: h.tags,
          })),
        }),
      });
      const svar = await res.json();
      if (svar.error) setFel({ text: svar.message, brots: false });
      else {
        await reload();
        if (!svar.sparad) {
          setFel({ text: 'Lägesbilden blev klar men gick inte att spara. Försök igen.', brots: false });
        }
      }
    } catch {
      setFel({
        text: 'Anslutningen bröts, men lägesbilden görs klar på servern. Titta efter den om en minut.',
        brots: true,
      });
    } finally {
      setLaddar(false);
    }
  }

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Omvärldsbild</SectionTitle>
      <GlassCard className="space-y-3">
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
          Fyra sökningar läser räntor, börser, dina innehav och politiken samtidigt. Sedan vägs
          allt ihop mot din portfölj: vad som driver, tre vägar framåt och vad du kan göra.
        </p>
        <Button rounded onClick={() => void hamta()} disabled={laddar} className="btn-tron">
          <span className="flex items-center gap-2">
            <IconSparkle className={`w-5 h-5 ${laddar ? 'animate-pulse' : ''}`} />
            {laddar ? 'Söker och analyserar…' : bild ? 'Hämta en ny' : 'Hämta lägesbild'}
          </span>
        </Button>
        {laddar && (
          <p className="text-[13px] text-[var(--ink-3)]">
            Det tar tre till fem minuter. Du kan låsa telefonen, den sparas när den är klar.
          </p>
        )}
      </GlassCard>

      {fel && (
        <GlassCard className="mt-3 flex items-start gap-3">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
          <div>
            <p className="text-[14px] leading-relaxed text-white/75">{fel.text}</p>
            {fel.brots && (
              <button
                type="button"
                onClick={() => void reload()}
                className="mt-2 text-[14px] font-medium text-[var(--accent)]"
              >
                Titta efter
              </button>
            )}
          </div>
        </GlassCard>
      )}

      {bild && (
        <>
          <SectionTitle>
            Lägesbild{' '}
            {new Date(bild.skapad).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Stockholm' })}
          </SectionTitle>
          {bild.avkortad && (
            <p className="px-1 pb-3 text-[13px] leading-relaxed text-[#ff6b4a]">
              En del hann inte bli klar. Det som står här är inte hela bilden.
            </p>
          )}
          {bild.innehall ? (
            <Omvarldsvy innehall={bild.innehall} kallor={bild.kallor} />
          ) : (
            <GlassCard>
              <Markdown text={bild.text} />
            </GlassCard>
          )}
          <div className="pt-3">
            <TipsLank />
          </div>

          {bild.kallor.length > 0 && (
            <>
              <SectionTitle>Källor</SectionTitle>
              <GlassCard className="!p-0 overflow-hidden">
                <ul className="divide-y divide-[var(--hair)]">
                  {bild.kallor.map((k) => (
                    <li key={k.url}>
                      <a
                        href={k.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block px-4 py-3 active:bg-white/[0.06]"
                      >
                        <span className="block truncate text-[14px] text-white">{k.titel}</span>
                        <span className="block truncate text-[12px] text-[var(--ink-3)]">
                          {doman(k.url)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            </>
          )}
        </>
      )}
    </Block>
  );
}

/**
 * Minimal markdown: rubriker, punktlistor, fet text, brödtext.
 * Bara för bilder från tiden innan de sparades i fasta delar.
 * Texten renderas aldrig som HTML — allt går genom React som ren text.
 */
function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');

  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith('## ')) {
          return (
            <h3
              key={i}
              className="pt-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-3)] first:pt-0"
            >
              {trimmed.slice(3)}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={i} className="text-[18px] font-semibold text-white">
              {trimmed.slice(2)}
            </h2>
          );
        }
        if (/^[-*]\s/.test(trimmed)) {
          return (
            <p key={i} className="flex gap-2 text-[14px] leading-relaxed text-white/75">
              <span className="text-[var(--ink-3)]">·</span>
              <span>{bold(trimmed.replace(/^[-*]\s/, ''))}</span>
            </p>
          );
        }
        return (
          <p key={i} className="text-[14px] leading-relaxed text-white/75">
            {bold(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

function bold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-semibold text-white">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}
