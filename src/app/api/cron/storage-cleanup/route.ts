import { drainStorageCleanup } from '@/features/recordings/storage-cleanup';

/** Daily (Vercel Cron): removes audio files of deleted recordings. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const removed = await drainStorageCleanup(1000);
  return Response.json({ removed });
}
