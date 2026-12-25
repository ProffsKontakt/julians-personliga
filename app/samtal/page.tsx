'use client';

import { Block } from 'konsta/react';
import Bibliotek from '@/components/jarvis/Bibliotek';
import Shell from '@/components/Shell';

export default function SamtalPage() {
  return (
    <Shell title="Samtal" subtitle="Allt du frågat Jarvis om">
      <Block className="!mt-3 !mb-0 !px-4 lg:!px-0">
        <Bibliotek />
      </Block>
    </Shell>
  );
}
