import { NextRequest, NextResponse } from 'next/server';
import { buildInventoryResponse, inventorySeed } from '@/lib/inventory';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const page = Number(searchParams.get('page') ?? '1');
  const limit = Number(searchParams.get('limit') ?? '50');
  const search = searchParams.get('search') ?? '';
  const category = searchParams.get('category') ?? 'all';
  const stockMax = searchParams.get('stockMax');
  const priceMin = searchParams.get('priceMin');
  const priceMax = searchParams.get('priceMax');
  const sortBy = (searchParams.get('sortBy') ?? 'sku') as 'sku' | 'name' | 'category' | 'stock' | 'price' | 'warehouse';
  const sortDir = searchParams.get('sortDir') === 'desc' ? 'desc' : 'asc';

  const result = buildInventoryResponse(inventorySeed, {
    page,
    limit,
    search,
    category,
    stockMax: stockMax ? Number(stockMax) : undefined,
    priceMin: priceMin ? Number(priceMin) : undefined,
    priceMax: priceMax ? Number(priceMax) : undefined,
    sortBy,
    sortDir
  });

  return NextResponse.json(result, {
    headers: {
      'Cache-Control': 'no-store'
    }
  });
}
