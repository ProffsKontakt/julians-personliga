'use client';

import { Block, Button, Sheet } from 'konsta/react';
import { useMemo, useRef, useState } from 'react';
import { BarList, StackedShare, TIER_COLORS, ColumnChart } from '@/components/charts';
import { IconCamera, IconSparkle, IconWarning } from '@/components/icons';
import { OSAKER, ReceiptForm } from '@/components/ReceiptForm';
import Shell from '@/components/Shell';
import { RaderaKnapp } from '@/components/sparning';
import { Chip, EmptyState, GlassCard, Row, SectionTitle, StatTile, Tabs } from '@/components/ui';
import {
  buildInsights,
  flattenItems,
  rollupProducts,
  spendByCategory,
  spendByMonth,
  spendByTier,
} from '@/lib/analytics';
import { CATEGORY_META } from '@/lib/food';
import { prepareImage } from '@/lib/image';
import { franKvitto, franTolkning, tomtKvitto, type Kvittoutkast } from '@/lib/kvittoutkast';
import type { ParsedReceipt } from '@/lib/receipt-schema';
import { useStore } from '@/lib/store';
import type { Receipt, ReceiptItem } from '@/lib/types';
import { kr, monthLabel, num, today } from '@/lib/utils';

type View = 'oversikt' | 'varor' | 'kvitton';

export default function KvittonPage() {
  const { state, ready, saveReceipt, removeReceipt, uploadImage } = useStore();
  const [view, setView] = useState<View>('oversikt');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ rubrik: string; avbryt: string; start: Kvittoutkast } | null>(
    null,
  );
  /** Bilden som inte gick att tolka. */
  const [otolkad, setOtolkad] = useState<Blob | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const receipts = state.receipts;
  const items = useMemo(() => flattenItems(receipts), [receipts]);
  const categories = useMemo(() => spendByCategory(items), [items]);
  const tiers = useMemo(() => spendByTier(items), [items]);
  const products = useMemo(() => rollupProducts(items), [items]);
  const months = useMemo(() => spendByMonth(receipts), [receipts]);
  const insights = useMemo(() => buildInsights(receipts), [receipts]);

  const totalSpend = receipts.reduce((a, r) => a + r.total, 0);
  const lowConfidence = items.filter((i) => (i.confidence ?? 1) < OSAKER).length;

  async function handleFile(file: File) {
    setError(null);
    setOtolkad(null);
    setBusy(true);
    try {
      const image = await prepareImage(file);
      setOtolkad(image.blob);
      const response = await fetch('/api/receipt/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: image.base64, mediaType: image.mediaType }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.message ?? 'Något gick fel vid tolkningen.');
        return;
      }

      // Bilden laddas upp direkt; kvittot sparas först när du godkänt raderna.
      const imageKey = await uploadImage(image.blob);
      setOtolkad(null);
      setForm({
        rubrik: 'Kontrollera kvittot',
        avbryt: 'Kasta',
        start: franTolkning(payload.receipt as ParsedReceipt, () => crypto.randomUUID(), imageKey),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunde inte läsa bilden.');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  /** Misslyckas tolkningen ska bilden följa med in i det handskrivna kvittot. */
  async function forHand(bild?: Blob) {
    setBusy(true);
    const imageKey = bild ? await uploadImage(bild) : undefined;
    setBusy(false);
    setError(null);
    setOtolkad(null);
    setForm({
      rubrik: 'Nytt kvitto',
      avbryt: 'Avbryt',
      start: tomtKvitto(crypto.randomUUID(), today(), imageKey),
    });
  }

  return (
    <Shell title="Kvitton" subtitle={ready ? `${receipts.length} inlästa` : 'Läser…'}>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      <Block className="!mt-3 !mb-0 space-y-3">
        <Button
          large
          rounded
          onClick={() => fileInput.current?.click()}
          disabled={busy}
          className="btn-tron"
        >
          <span className="flex items-center gap-2">
            {busy ? <IconSparkle className="w-5 h-5 animate-pulse" /> : <IconCamera className="w-5 h-5" />}
            {busy ? 'Läser kvittot…' : 'Skanna kvitto'}
          </span>
        </Button>

        {error && (
          <GlassCard className="flex items-start gap-3">
            <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
            <div>
              <p className="text-[14px] leading-relaxed text-white/80">{error}</p>
              {otolkad && (
                <button
                  onClick={() => void forHand(otolkad)}
                  className="mt-2 text-[14px] font-medium text-[var(--accent)]"
                >
                  Skriv in det för hand, med bilden
                </button>
              )}
            </div>
          </GlassCard>
        )}

        <button
          onClick={() => void forHand()}
          disabled={busy}
          className="w-full py-1 text-center text-[14px] font-medium text-[var(--accent)]"
        >
          Lägg in för hand
        </button>

        <Tabs
          value={view}
          onChange={setView}
          options={
            [
              ['oversikt', 'Översikt'],
            ['varor', 'Varor'],
            ['kvitton', 'Kvitton'],
            ] as const
          }
        />
      </Block>

      {receipts.length === 0 ? (
        <Block className="!mt-6">
          <EmptyState
            icon={<IconReceiptBig />}
            title="Inga kvitton än"
            body="Fota ett matkvitto så delar modellen upp det i varor, mängd, pris och kilopris. Efter tre–fyra kvitton börjar mönstren synas."
          />
        </Block>
      ) : view === 'oversikt' ? (
        <Overview
          totalSpend={totalSpend}
          receiptCount={receipts.length}
          itemCount={items.length}
          lowConfidence={lowConfidence}
          tiers={tiers}
          categories={categories}
          months={months}
          insights={insights}
        />
      ) : view === 'varor' ? (
        <Products products={products} />
      ) : (
        <ReceiptList
          receipts={receipts}
          onRemove={removeReceipt}
          onEdit={(r) => setForm({ rubrik: 'Ändra kvitto', avbryt: 'Avbryt', start: franKvitto(r) })}
        />
      )}

      {/* Inget onBackdropClick: ett feltryck bredvid arket kastade en tolkning
          som redan kostat pengar. Kasta är ett eget, uttalat val. */}
      <Sheet opened={form !== null} className="max-h-[92vh] overflow-auto pb-safe">
        {form && (
          <ReceiptForm
            key={form.start.id}
            {...form}
            // En uppladdad bild blir kvar i storage när man kastar. Medvetet:
            // hellre en föräldralös bild än ett kvitto som tappat sin.
            onClose={() => setForm(null)}
            onSave={async (r) => {
              if (!(await saveReceipt(r))) return false;
              setForm(null);
              return true;
            }}
          />
        )}
      </Sheet>
    </Shell>
  );
}

/* ------------------------------------------------------------------ */

function Overview({
  totalSpend,
  receiptCount,
  itemCount,
  lowConfidence,
  tiers,
  categories,
  months,
  insights,
}: {
  totalSpend: number;
  receiptCount: number;
  itemCount: number;
  lowConfidence: number;
  tiers: Record<'satsa' | 'neutral' | 'skar-ner', number>;
  categories: ReturnType<typeof spendByCategory>;
  months: ReturnType<typeof spendByMonth>;
  insights: ReturnType<typeof buildInsights>;
}) {
  const avgPerReceipt = receiptCount > 0 ? totalSpend / receiptCount : 0;

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Läget</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Totalt" value={kr(totalSpend)} hint={`${receiptCount} kvitton`} />
        <StatTile
          label="Snitt per kvitto"
          value={kr(avgPerReceipt)}
          hint={`${itemCount} varurader`}
        />
      </div>

      <SectionTitle>Vart pengarna går</SectionTitle>
      <GlassCard>
        <StackedShare
          segments={[
            { label: 'Satsa på', value: tiers.satsa, color: TIER_COLORS.satsa },
            { label: 'Neutralt', value: tiers.neutral, color: TIER_COLORS.neutral },
            { label: 'Skär ner', value: tiers['skar-ner'], color: TIER_COLORS['skar-ner'] },
          ]}
          format={(n) => kr(n)}
        />
      </GlassCard>

      {months.length >= 2 && (
        <>
          <SectionTitle>Per månad</SectionTitle>
          <GlassCard>
            <ColumnChart
              data={months.map((m) => ({ label: monthLabel(m.month), value: m.total }))}
              format={(n) => kr(n)}
            />
          </GlassCard>
        </>
      )}

      <SectionTitle>Kategorier</SectionTitle>
      <GlassCard>
        <BarList
          data={categories.slice(0, 10).map((c) => ({
            label: `${CATEGORY_META[c.category].icon} ${CATEGORY_META[c.category].label}`,
            value: c.total,
            formatted: kr(c.total),
            meta: `${(c.share * 100).toFixed(0)} %`,
          }))}
        />
      </GlassCard>

      {insights.length > 0 && (
        <>
          <SectionTitle>Slutsatser</SectionTitle>
          <div className="space-y-3">
            {insights.map((insight, i) => (
              <GlassCard key={i} className="space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-[16px] font-semibold leading-snug text-white">
                    {insight.title}
                  </h3>
                  {insight.amount !== undefined && (
                    <span className="tnum shrink-0 text-[15px] font-semibold text-white/70">
                      {kr(insight.amount)}
                    </span>
                  )}
                </div>
                <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{insight.body}</p>
              </GlassCard>
            ))}
          </div>
        </>
      )}

      {lowConfidence > 0 && (
        <>
          <SectionTitle>Kvalitet</SectionTitle>
          <GlassCard className="flex items-start gap-3">
            <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
            <p className="text-[14px] leading-relaxed text-white/70">
              {lowConfidence} varurader lästes med låg säkerhet. Siffrorna ovan är i den delen
              ungefärliga. Öppna kvittona märkta med osäkra rader under fliken Kvitton och rätta dem.
            </p>
          </GlassCard>
        </>
      )}
    </Block>
  );
}

function Products({ products }: { products: ReturnType<typeof rollupProducts> }) {
  const [sort, setSort] = useState<'spend' | 'kilo'>('spend');

  const sorted = useMemo(() => {
    if (sort === 'spend') return products;
    return [...products]
      .filter((p) => p.avgPricePerKg)
      .sort((a, b) => b.avgPricePerKg! - a.avgPricePerKg!);
  }, [products, sort]);

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle
        action={
          <button
            onClick={() => setSort(sort === 'spend' ? 'kilo' : 'spend')}
            className="text-[13px] font-medium text-[var(--accent)]"
          >
            {sort === 'spend' ? 'Sortera på kilopris' : 'Sortera på summa'}
          </button>
        }
      >
        {sort === 'spend' ? 'Mest pengar' : 'Dyrast per kilo'}
      </SectionTitle>

      <GlassCard className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--hair)]">
          {sorted.slice(0, 60).map((p) => (
            <li key={p.key}>
              <Row
                label={`${CATEGORY_META[p.category].icon} ${p.name}`}
                sub={[
                  `${p.purchases} köp`,
                  p.totalGrams > 0 ? `${num(p.totalGrams / 1000, 1)} kg` : null,
                  p.avgPricePerKg ? `${kr(p.avgPricePerKg)}/kg` : null,
                  p.minPricePerKg && p.maxPricePerKg && p.maxPricePerKg > p.minPricePerKg
                    ? `spann ${kr(p.minPricePerKg)}–${kr(p.maxPricePerKg)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={sort === 'spend' ? kr(p.total) : `${kr(p.avgPricePerKg ?? 0)}/kg`}
              />
            </li>
          ))}
        </ul>
      </GlassCard>

      {sort === 'kilo' && sorted.length === 0 && (
        <p className="px-4 py-6 text-center text-[14px] text-[var(--ink-3)]">
          Inga varor med känd vikt än. Kilopris kräver att förpackningsstorleken syns på kvittot.
        </p>
      )}
    </Block>
  );
}

function ReceiptList({
  receipts,
  onRemove,
  onEdit,
}: {
  receipts: Receipt[];
  onRemove: (r: Receipt) => Promise<boolean>;
  onEdit: (r: Receipt) => void;
}) {
  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Alla kvitton</SectionTitle>
      <div className="space-y-3">
        {receipts.map((receipt) => {
          const lineSum = receipt.items.reduce((a, i) => a + i.totalPrice, 0);
          const mismatch = Math.abs(lineSum - receipt.total) > 1;
          const osakra = receipt.items.filter((i) => (i.confidence ?? 1) < OSAKER).length;
          return (
            <GlassCard key={receipt.id} className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <button
                  onClick={() => onEdit(receipt)}
                  aria-label={`Öppna kvitto från ${receipt.store}`}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-[16px] font-semibold text-white">{receipt.store}</p>
                  <p className="text-[12px] text-[var(--ink-3)]">
                    {receipt.purchasedAt} · {receipt.items.length} varor
                    {receipt.source === 'manuell' ? ' · manuell' : ''}
                    {receipt.imageKey ? ' · bild' : ''}
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  <span className="tnum text-[16px] font-semibold text-white">
                    {kr(receipt.total)}
                  </span>
                  <RaderaKnapp
                    etikett={`Ta bort kvitto från ${receipt.store}`}
                    fraga={`Kvittot från ${receipt.store} på ${kr(receipt.total)} försvinner, med alla varor och bilden.`}
                    onRadera={() => onRemove(receipt)}
                    className="p-1.5"
                  />
                </div>
              </div>

              {mismatch && (
                <p className="text-[12px] text-[#ff6b4a]">
                  {receipt.items.length === 0
                    ? 'Inga varor inlagda, så kvittot saknas i kategorierna.'
                    : `Rader: ${kr(lineSum, true)} — avviker från totalen.`}
                </p>
              )}
              {osakra > 0 && (
                <p className="text-[12px] text-[#ff6b4a]">
                  {osakra} {osakra === 1 ? 'osäker rad' : 'osäkra rader'}. Tryck på kvittot för att rätta.
                </p>
              )}

              <div className="flex flex-wrap gap-1.5">
                {topCategories(receipt).map(([category, sum]) => (
                  <Chip key={category}>
                    {CATEGORY_META[category].icon} {kr(sum)}
                  </Chip>
                ))}
              </div>
            </GlassCard>
          );
        })}
      </div>
    </Block>
  );
}

function topCategories(receipt: Receipt) {
  const map = new Map<ReceiptItem['category'], number>();
  for (const item of receipt.items) {
    map.set(item.category, (map.get(item.category) ?? 0) + item.totalPrice);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
}

function IconReceiptBig() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-12 h-12"
      aria-hidden
    >
      <path d="M6 2.75h12a.75.75 0 0 1 .75.75v17.25l-2.6-1.6-2.6 1.6-2.55-1.6-2.55 1.6-2.6-1.6V3.5A.75.75 0 0 1 6 2.75Z" />
      <path d="M9 7.5h6M9 11h6M9 14.5h3.5" />
    </svg>
  );
}
