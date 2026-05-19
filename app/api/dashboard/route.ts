import { NextResponse } from 'next/server';
import { buildDashboardSnapshot, inventorySeed } from '@/lib/inventory';

export const dynamic = 'force-dynamic';

export async function GET() {
  const snapshot = buildDashboardSnapshot(inventorySeed);

  return NextResponse.json(snapshot, {
    headers: {
      'Cache-Control': 'no-store'
    }
  });
}
