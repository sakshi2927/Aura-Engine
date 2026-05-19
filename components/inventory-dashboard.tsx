'use client';

import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { InventoryItem } from '@/lib/inventory';

const categories = ['all', 'Electronics', 'Apparel', 'Home Goods', 'Beauty', 'Office Supplies', 'Sports', 'Automotive', 'Grocery'];

type InventoryResponse = {
  items: InventoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type DashboardResponse = {
  summary: {
    totalSku: number;
    totalInventoryValue: number;
    outOfStockItems: number;
  };
  restockPriority: Array<Pick<InventoryItem, 'sku' | 'name' | 'stock'>>;
  valuationByCategory: Array<{ name: string; value: number }>;
};

type QueryState = {
  page: number;
  limit: number;
  search: string;
  category: string;
  stockMax: number;
  priceMin: number;
  priceMax: number;
  sortBy: keyof InventoryItem;
  sortDir: 'asc' | 'desc';
};

const initialQuery: QueryState = {
  page: 1,
  limit: 50,
  search: '',
  category: 'all',
  stockMax: 180,
  priceMin: 0,
  priceMax: 900,
  sortBy: 'sku',
  sortDir: 'asc'
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function formatCurrencyExact(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function useDebouncedValue<T>(value: T, delay: number) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedValue(value), delay);
    return () => window.clearTimeout(timeout);
  }, [value, delay]);

  return debouncedValue;
}

export function InventoryDashboard() {
  const [query, setQuery] = useState(initialQuery);
  const debouncedSearch = useDebouncedValue(query.search, 500);
  const [inventory, setInventory] = useState<InventoryResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let aborted = false;

    async function loadDashboard() {
      try {
        const response = await fetch('/api/dashboard', { cache: 'no-store' });
        if (!response.ok) throw new Error('Failed to load dashboard');
        const data = (await response.json()) as DashboardResponse;
        if (!aborted) setDashboard(data);
      } catch {
        if (!aborted) setError('The dashboard data could not be loaded.');
      }
    }

    loadDashboard();
    return () => {
      aborted = true;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(query.limit),
      search: debouncedSearch,
      category: query.category,
      stockMax: String(query.stockMax),
      priceMin: String(query.priceMin),
      priceMax: String(query.priceMax),
      sortBy: query.sortBy,
      sortDir: query.sortDir
    });

    fetch(`/api/inventory?${params.toString()}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Failed to load inventory');
        return (await response.json()) as InventoryResponse;
      })
      .then((data) => {
        setInventory(data);
        setError(null);
      })
      .catch((fetchError) => {
        if (fetchError.name !== 'AbortError') {
          setError('The inventory table could not be loaded.');
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [query.page, query.limit, query.category, query.priceMax, query.priceMin, query.sortBy, query.sortDir, query.stockMax, debouncedSearch]);

  const rows = inventory?.items ?? [];
  const pagination = inventory?.pagination;

  const columnSortHandler = (column: keyof InventoryItem) => {
    setQuery((current) => ({
      ...current,
      page: 1,
      sortBy: column,
      sortDir: current.sortBy === column && current.sortDir === 'asc' ? 'desc' : 'asc'
    }));
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        page: '1',
        limit: '50000',
        search: debouncedSearch,
        category: query.category,
        stockMax: String(query.stockMax),
        priceMin: String(query.priceMin),
        priceMax: String(query.priceMax),
        sortBy: query.sortBy,
        sortDir: query.sortDir
      });

      let response: Response;
      try {
        response = await fetch(`/api/inventory?${params.toString()}`, { cache: 'no-store' });
      } catch (networkErr) {
        console.error('Network error while fetching CSV:', networkErr);
        setError('Network error: could not reach the server. Please check your connection.');
        return;
      }

      if (!response.ok) {
        let text = '';
        try {
          text = await response.text();
        } catch {}
        const msg = `Export failed: ${response.status} ${response.statusText}${text ? ` - ${text}` : ''}`;
        console.error(msg);
        setError(msg);
        return;
      }

      const data = (await response.json()) as InventoryResponse;
      const csvRows = [
        ['SKU', 'Name', 'Category', 'Warehouse', 'Stock', 'Price', 'Replenishment Score'],
        ...data.items.map((item) => [item.sku, item.name, item.category, item.warehouse, String(item.stock), item.price.toFixed(2), item.replenishmentScore.toFixed(1)])
      ];

      const csv = csvRows
        .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
        .join('\n');

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'aura-engine-inventory.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('Unexpected error during CSV export:', err);
      setError(err?.message ?? 'An unexpected error occurred during export.');
    } finally {
      setExporting(false);
    }
  };

  const lowStockChartData = dashboard?.restockPriority ?? [];
  const categoryPieData = dashboard?.valuationByCategory ?? [];

  const sortIndicator = useMemo(() => ({
    sku: query.sortBy === 'sku' ? query.sortDir : null,
    name: query.sortBy === 'name' ? query.sortDir : null,
    category: query.sortBy === 'category' ? query.sortDir : null,
    stock: query.sortBy === 'stock' ? query.sortDir : null,
    price: query.sortBy === 'price' ? query.sortDir : null,
    warehouse: query.sortBy === 'warehouse' ? query.sortDir : null
  }), [query.sortBy, query.sortDir]);

  return (
    <main className="min-h-screen px-4 py-6 text-slate-100 sm:px-6 lg:px-10">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6">
        <section className="glass-panel overflow-hidden p-6 lg:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl space-y-3">
              <p className="section-title" style={{ fontFamily: 'var(--font-heading)' }}>Apex Logistics</p>
              <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl" style={{ fontFamily: 'var(--font-heading)' }}>
                Aura Engine Inventory Command Center
              </h1>
              <p className="max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
                Search tens of thousands of SKUs without freezing the browser. Server-side pagination, live filters, analytics, and export tools are wired to the same data pipeline.
              </p>
            </div>
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 xl:w-[520px]">
              <MetricCard label="Total SKUs" value={dashboard ? dashboard.summary.totalSku.toLocaleString() : '—'} />
              <MetricCard label="Total Inventory Value" value={dashboard ? formatCurrencyExact(dashboard.summary.totalInventoryValue) : '—'} />
              <MetricCard label="Out of Stock Items" value={dashboard ? dashboard.summary.outOfStockItems.toLocaleString() : '—'} />
            </div>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <div className="glass-panel p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="section-title" style={{ fontFamily: 'var(--font-heading)' }}>Risk Assessment</p>
                <h2 className="mt-1 text-2xl font-semibold text-white" style={{ fontFamily: 'var(--font-heading)' }}>Top 10 Restock Priority</h2>
              </div>
            </div>
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lowStockChartData} layout="vertical" margin={{ top: 5, right: 24, left: 24, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="4 4" stroke="rgba(148,163,184,0.16)" />
                  <XAxis type="number" stroke="#94a3b8" />
                  <YAxis type="category" dataKey="sku" stroke="#94a3b8" width={110} tick={{ fontSize: 12 }} />
                  <Tooltip contentStyle={{ background: '#09111f', border: '1px solid rgba(148,163,184,0.18)', borderRadius: 16 }} />
                  <Bar dataKey="stock" fill="#6ee7ff" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-panel p-6">
            <div className="mb-5">
              <p className="section-title" style={{ fontFamily: 'var(--font-heading)' }}>Portfolio Distribution</p>
              <h2 className="mt-1 text-2xl font-semibold text-white" style={{ fontFamily: 'var(--font-heading)' }}>Inventory Valuation by Category</h2>
            </div>
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categoryPieData} dataKey="value" nameKey="name" innerRadius={72} outerRadius={118} paddingAngle={4}>
                    {categoryPieData.map((entry, index) => (
                      <Cell key={entry.name} fill={PALETTE[index % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    formatter={(value: number) => formatCurrency(value)} 
                    contentStyle={{ 
                      background: 'rgba(6, 182, 212, 0.95)', 
                      border: '2px solid #06b6d4', 
                      borderRadius: 16,
                      color: '#09111f',
                      fontWeight: 600
                    }} 
                    labelStyle={{ color: '#09111f', fontWeight: 600 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="glass-panel overflow-hidden p-4 sm:p-6">
          <div className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="section-title" style={{ fontFamily: 'var(--font-heading)' }}>Enterprise Data Grid</p>
              <h2 className="mt-1 text-2xl font-semibold text-white" style={{ fontFamily: 'var(--font-heading)' }}>All Inventory</h2>
              <p className="mt-1 text-sm text-slate-400">Page size is fixed at 50 items. Search is debounced for 500ms to reduce API chatter.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button onClick={exportCsv} disabled={exporting} className="rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-60">
                {exporting ? 'Preparing CSV...' : 'Export to CSV'}
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-5">
            <label className="lg:col-span-2">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Search</span>
              <input
                value={query.search}
                onChange={(event) => setQuery((current) => ({ ...current, page: 1, search: event.target.value }))}
                placeholder="Wireless Headphones"
                className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/15"
              />
            </label>

            <label>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Category</span>
              <select
                value={query.category}
                onChange={(event) => setQuery((current) => ({ ...current, page: 1, category: event.target.value }))}
                className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/15"
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category === 'all' ? 'All Categories' : category}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Stock Max</span>
              <input
                type="range"
                min={0}
                max={180}
                value={query.stockMax}
                onChange={(event) => setQuery((current) => ({ ...current, page: 1, stockMax: Number(event.target.value) }))}
                className="w-full"
              />
              <div className="mt-2 text-sm text-slate-300">{query.stockMax} items or fewer</div>
            </label>

            <label>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Price Range</span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={query.priceMin}
                  onChange={(event) => setQuery((current) => ({ ...current, page: 1, priceMin: Number(event.target.value) }))}
                  className="rounded-2xl border border-white/10 bg-slate-950/60 px-3 py-3 text-sm text-white outline-none focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/15"
                />
                <input
                  type="number"
                  min={0}
                  value={query.priceMax}
                  onChange={(event) => setQuery((current) => ({ ...current, page: 1, priceMax: Number(event.target.value) }))}
                  className="rounded-2xl border border-white/10 bg-slate-950/60 px-3 py-3 text-sm text-white outline-none focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/15"
                />
              </div>
            </label>
          </div>

          <div className="mt-5 overflow-hidden rounded-3xl border border-white/10">
            <div className="max-h-[720px] overflow-auto">
              <table className="min-w-full border-separate border-spacing-0">
                <thead className="sticky top-0 z-10 bg-slate-950/95 backdrop-blur">
                  <tr>
                    {[
                      ['sku', 'SKU'],
                      ['name', 'Product'],
                      ['category', 'Category'],
                      ['warehouse', 'Warehouse'],
                      ['stock', 'Stock'],
                      ['price', 'Price']
                    ].map(([column, label]) => (
                      <th key={column} className="border-b border-white/10 px-4 py-4 text-left text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                        <button className="flex items-center gap-2 transition hover:text-white" onClick={() => columnSortHandler(column as keyof InventoryItem)}>
                          <span>{label}</span>
                          <span className="text-[10px] text-cyan-200">
                            {sortIndicator[column as keyof typeof sortIndicator] === 'asc' ? '▲' : sortIndicator[column as keyof typeof sortIndicator] === 'desc' ? '▼' : '•'}
                          </span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading && !rows.length ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-20 text-center text-slate-400">
                        Loading inventory records...
                      </td>
                    </tr>
                  ) : rows.length ? (
                    rows.map((item) => (
                      <tr key={item.id} className="border-t border-white/5 transition hover:bg-white/4">
                        <td className="px-4 py-4 text-sm text-white">{item.sku}</td>
                        <td className="px-4 py-4 text-sm text-slate-200">{item.name}</td>
                        <td className="px-4 py-4 text-sm text-slate-300">{item.category}</td>
                        <td className="px-4 py-4 text-sm text-slate-300">{item.warehouse}</td>
                        <td className="px-4 py-4 text-sm font-semibold text-white">{item.stock}</td>
                        <td className="px-4 py-4 text-sm text-cyan-100">{formatCurrencyExact(item.price)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-4 py-20 text-center text-slate-400">
                        No inventory matched the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-5 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
            <div className="text-sm text-slate-400">
              {pagination ? (
                <>
                  Showing <span className="text-white">{rows.length}</span> of <span className="text-white">{pagination.total.toLocaleString()}</span> matching records
                </>
              ) : (
                'Loading match count...'
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setQuery((current) => ({ ...current, page: Math.max(1, current.page - 1) }))}
                disabled={!pagination || pagination.page === 1}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <span className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200">
                Page {pagination?.page ?? 1} of {pagination?.totalPages ?? 1}
              </span>
              <button
                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
                disabled={!pagination || pagination.page >= pagination.totalPages}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      </div>
    </main>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  const [showFullValue, setShowFullValue] = useState(false);

  return (
    <div 
      className="relative rounded-2xl border border-white/10 bg-slate-950/35 p-4 cursor-pointer transition hover:bg-slate-950/50 hover:border-cyan-300/30"
      onClick={() => setShowFullValue(!showFullValue)}
      title="Click to see full amount"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">{label}</p>
      <p className="mt-2 truncate text-sm font-semibold leading-tight tabular-nums text-white sm:text-base lg:text-lg xl:text-xl">
        {value}
      </p>
      
      {showFullValue && (
        <div className="absolute bottom-full left-0 mb-2 z-50 w-max max-w-xs rounded-2xl border border-cyan-300/50 bg-slate-900/95 backdrop-blur p-4 shadow-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400 mb-1">{label}</p>
          <p className="text-lg font-semibold tabular-nums text-cyan-200">{value}</p>
        </div>
      )}
    </div>
  );
}

const PALETTE = ['#6ee7ff', '#7c3aed', '#22c55e', '#f59e0b', '#f43f5e', '#38bdf8', '#eab308', '#14b8a6'];
