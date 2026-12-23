import { sok } from '@/lib/fonder/kallor';
import { medInloggning } from '@/lib/fonder/svar';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return medInloggning(async () => {
    const q = new URL(request.url).searchParams.get('q')?.trim().slice(0, 80) ?? '';
    return q.length < 2 ? { traffar: [], fel: [] } : sok(q);
  });
}
