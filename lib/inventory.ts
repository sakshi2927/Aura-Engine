export type InventoryItem = {
  id: number;
  sku: string;
  name: string;
  category: string;
  stock: number;
  price: number;
  warehouse: string;
  replenishmentScore: number;
};

export type InventoryFilters = {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  stockMax?: number;
  priceMin?: number;
  priceMax?: number;
  sortBy?: keyof InventoryItem;
  sortDir?: 'asc' | 'desc';
};

const categories = [
  'Electronics',
  'Apparel',
  'Home Goods',
  'Beauty',
  'Office Supplies',
  'Sports',
  'Automotive',
  'Grocery'
];

const warehouses = ['Omaha', 'Chicago', 'Minneapolis', 'St. Louis', 'Indianapolis'];
const adjectives = ['Wireless', 'Smart', 'Premium', 'Compact', 'Adaptive', 'Ultra', 'Pro', 'Essential'];
const nouns = ['Headphones', 'Router', 'Backpack', 'Monitor', 'Blender', 'Jacket', 'Keyboard', 'Speaker', 'Bottle', 'Desk Lamp'];

function seedValue(index: number) {
  const x = Math.sin(index * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export function generateInventory(count = 50000): InventoryItem[] {
  return Array.from({ length: count }, (_, index) => {
    const category = categories[index % categories.length];
    const adjective = adjectives[(index * 3) % adjectives.length];
    const noun = nouns[(index * 5) % nouns.length];
    const baseSeed = seedValue(index + 1);
    const stock = Math.floor(baseSeed * 180);
    const price = Number((18 + baseSeed * 720 + (index % 11) * 4.25).toFixed(2));

    return {
      id: index + 1,
      sku: `APX-${String(index + 1).padStart(6, '0')}`,
      name: `${adjective} ${category === 'Electronics' ? 'Product' : noun}`,
      category,
      stock,
      price,
      warehouse: warehouses[index % warehouses.length],
      replenishmentScore: Number(((100 - Math.min(stock, 100)) + baseSeed * 12).toFixed(1))
    };
  });
}

export const inventorySeed = generateInventory();

export function filterAndSortInventory(items: InventoryItem[], filters: InventoryFilters = {}) {
  const {
    search = '',
    category = 'all',
    stockMax,
    priceMin,
    priceMax,
    sortBy = 'sku',
    sortDir = 'asc'
  } = filters;

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = items.filter((item) => {
    const matchesSearch =
      !normalizedSearch ||
      [item.sku, item.name, item.category, item.warehouse].some((value) =>
        value.toLowerCase().includes(normalizedSearch)
      );

    const matchesCategory = category === 'all' || item.category === category;
    const matchesStock = typeof stockMax === 'number' ? item.stock <= stockMax : true;
    const matchesPriceMin = typeof priceMin === 'number' ? item.price >= priceMin : true;
    const matchesPriceMax = typeof priceMax === 'number' ? item.price <= priceMax : true;

    return matchesSearch && matchesCategory && matchesStock && matchesPriceMin && matchesPriceMax;
  });

  const sorted = [...filtered].sort((left, right) => {
    const leftValue = left[sortBy];
    const rightValue = right[sortBy];

    if (typeof leftValue === 'number' && typeof rightValue === 'number') {
      return sortDir === 'asc' ? leftValue - rightValue : rightValue - leftValue;
    }

    return sortDir === 'asc'
      ? String(leftValue).localeCompare(String(rightValue))
      : String(rightValue).localeCompare(String(leftValue));
  });

  return sorted;
}

export function buildInventoryResponse(items: InventoryItem[], filters: InventoryFilters = {}) {
  const sorted = filterAndSortInventory(items, filters);
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const limit = filters.limit && filters.limit > 0 ? filters.limit : 50;
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: sorted.slice(start, start + limit),
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages
    }
  };
}

export function buildDashboardSnapshot(items: InventoryItem[]) {
  const totalSku = items.length;
  const totalInventoryValue = items.reduce((sum, item) => sum + item.price * item.stock, 0);
  const outOfStockItems = items.filter((item) => item.stock === 0).length;

  const restockPriority = [...items]
    .sort((left, right) => left.stock - right.stock || right.replenishmentScore - left.replenishmentScore)
    .slice(0, 10)
    .map((item) => ({
      sku: item.sku,
      name: item.name,
      stock: item.stock
    }));

  const valuationByCategoryMap = new Map<string, number>();
  items.forEach((item) => {
    valuationByCategoryMap.set(item.category, (valuationByCategoryMap.get(item.category) ?? 0) + item.price * item.stock);
  });

  const valuationByCategory = Array.from(valuationByCategoryMap.entries()).map(([name, value]) => ({
    name,
    value: Number(value.toFixed(2))
  }));

  return {
    summary: {
      totalSku,
      totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
      outOfStockItems
    },
    restockPriority,
    valuationByCategory
  };
}

export function getInventoryCategories() {
  return categories;
}
