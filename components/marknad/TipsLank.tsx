import Link from 'next/link';
import { IconArrowRight, IconSparkle } from '@/components/icons';
import { GlassCard } from '@/components/ui';

/** Vägen till köptipsen. De är för stora för att bli en sjätte flik. */
export default function TipsLank() {
  return (
    <Link href="/kapital/tips" prefetch className="tryck block rounded-[22px]">
      <GlassCard accent className="flex items-center gap-3">
        <IconSparkle className="h-5 w-5 shrink-0 text-[var(--accent)]" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-white">Köptips</span>
          <span className="block text-[13px] leading-snug text-[var(--ink-2)]">
            Alla fonder och de största aktierna, sållade och poängsatta
          </span>
        </span>
        <IconArrowRight className="h-5 w-5 shrink-0 text-[var(--ink-3)]" />
      </GlassCard>
    </Link>
  );
}
