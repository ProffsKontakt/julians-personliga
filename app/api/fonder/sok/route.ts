import { after } from 'next/server';
import { sok, sparaArkivet } from '@/lib/fonder/kallor';
import { medInloggning } from '@/lib/fonder/svar';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return medInloggning(async () => {
    const q = new URL(request.url).searchParams.get('q')?.trim().slice(0, 80) ?? '';
    if (q.length < 2) return { traffar: [], fel: [] };
    after(sparaArkivet);
    return sok(q);
  });
}
