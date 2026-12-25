import Link from 'next/link';
import { IconArrowRight, IconChart, IconHex, IconSparkle, IconTrend } from '@/components/icons';
import { GlassCard } from '@/components/ui';

/** Vägen till köptipsen, analysen, algoritmen och handelstestet. De är för stora för att bli egna flikar. */
export default function TipsLank() {
  return (
    <div className="space-y-3">
      <Lank href="/kapital/analys" Icon={IconChart} rubrik="Analysera" text="Sålla bland aktier, fonder och krypto, öppna grafen och fråga om det är värt att köpa" />
      <Lank href="/kapital/tips" Icon={IconSparkle} rubrik="Köptips" text="Alla fonder och de största aktierna, sållade och poängsatta" />
      <Lank href="/kapital/algoritm" Icon={IconTrend} rubrik="Algoritmen" text="Ett simulerat konto på 2 000 dollar som Jarvis handlar med" />
      <Lank href="/kapital/simulering" Icon={IconHex} rubrik="Handelstest" text="En handelsregel testad bakåt till 1999, mot världsindex" />
    </div>
  );
}

function Lank({ href, Icon, rubrik, text }: { href: string; Icon: typeof IconChart; rubrik: string; text: string }) {
  return (
    <Link href={href} prefetch className="tryck block rounded-[22px]">
      <GlassCard accent className="flex items-center gap-3">
        <Icon className="h-5 w-5 shrink-0 text-[var(--accent)]" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-white">{rubrik}</span>
          <span className="block text-[13px] leading-snug text-[var(--ink-2)]">{text}</span>
        </span>
        <IconArrowRight className="h-5 w-5 shrink-0 text-[var(--ink-3)]" />
      </GlassCard>
    </Link>
  );
}
