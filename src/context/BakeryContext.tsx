import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BakerySettings,
  BakeryState,
  BatchStatus,
  CashClosing,
  CreditItemDetail,
  CreditRecord,
  Ingredient,
  InventoryMovement,
  LedgerEntry,
  MeasureUnit,
  PaymentMethod,
  Product,
  ProductionBatch,
  RecipeFormula,
  RecipeItem,
  Sale,
  SupplyCatalogItem,
} from '../types';
import {
  createSeedState,
  DEFAULT_EXCHANGE_RATE,
  SEED_INGREDIENTS,
  SEED_PRODUCTS,
} from '../data/seed';
import {
  computeFormulaCostSummary,
  convertUnit,
  findLinkedFormulaForProduct,
  formatRateMoney,
  generateId,
  getBulkWeightDefaultKg,
  getSupplyUsdPerKg,
  getTodayISO,
  getUnitGroup,
  isBulkWeightUnit,
  paymentMethodLabel,
  roundMoney2,
  roundQty,
} from '../utils/format';

const STORAGE_KEY = 'obrador_bakery_state_v1';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'warning' | 'error' | 'info';
}

export interface BatchIngredientPreview {
  ingredientId: string;
  ingredientName: string;
  needed: number;
  neededInStockUnit: number;
  recipeUnit: MeasureUnit;
  stockUnit: MeasureUnit;
  currentStock: number;
  remainingAfter: number;
  cost: number;
  sufficient: boolean;
}

interface BakeryContextValue {
  state: BakeryState;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;

  // Derived calculators
  getPackSize: (product: Product) => number;
  getIngredientsCost: (product: Product) => number;
  getOverheadCost: (product: Product) => number;
  getRecipeCost: (product: Product) => number;
  getUnitCost: (product: Product) => number;
  getPackCost: (product: Product) => number;
  getBasePriceUsd: (product: Product) => number;
  getProductMargin: (product: Product) => { profit: number; marginPct: number };
  getAvailableStockToday: (productId: string) => {
    produced: number;
    sold: number;
    waste: number;
    leftover: number;
    available: number;
    availableUnits: number;
  };
  previewBatchIngredients: (
    productId: string,
    quantityProduced: number
  ) => {
    items: BatchIngredientPreview[];
    ingredientsCost: number;
    overheadPct: number;
    overheadCost: number;
    totalCost: number;
    hasShortage: boolean;
  };
  formatDualMoney: (amount: number) => { primary: string; secondary?: string };

  // Ingredients
  addIngredient: (data: Omit<Ingredient, 'id' | 'updatedAt'>) => void;
  updateIngredient: (id: string, data: Partial<Omit<Ingredient, 'id'>>) => void;
  deleteIngredient: (id: string) => void;
  restockIngredient: (id: string, quantityAdded: number, newUnitCost?: number, reason?: string) => void;

  // Products / Recipes
  addProduct: (data: Omit<Product, 'id'>) => void;
  updateProduct: (id: string, data: Partial<Omit<Product, 'id'>>) => void;
  deleteProduct: (id: string) => void;

  // Standalone Recipe Formulas (Informative only — never alters product prices or production)
  addRecipeFormula: (data: Omit<RecipeFormula, 'id' | 'updatedAt'>) => RecipeFormula;
  updateRecipeFormula: (id: string, data: Partial<Omit<RecipeFormula, 'id'>>) => void;
  deleteRecipeFormula: (id: string) => void;

  // Standalone Supply Catalog (Informative cost-per-kg / cost-per-g breakdown)
  addSupplyCatalogItem: (data: Omit<SupplyCatalogItem, 'id' | 'updatedAt'>) => SupplyCatalogItem;
  updateSupplyCatalogItem: (id: string, data: Partial<Omit<SupplyCatalogItem, 'id'>>) => void;
  deleteSupplyCatalogItem: (id: string) => void;

  // Production
  registerBatch: (input: {
    productId: string;
    quantityProduced: number;
    date: string;
    baker?: string;
    notes?: string;
    status?: BatchStatus;
  }) => { ok: boolean; warning?: string };
  updateBatch: (
    id: string,
    data: Partial<Pick<ProductionBatch, 'waste' | 'leftover' | 'status' | 'notes' | 'baker'>>
  ) => void;
  deleteBatch: (id: string, returnIngredients: boolean) => void;

  // Sales & Cash
  registerSale: (input: {
    items: Array<{ productId: string; quantity: number; useWholesale?: boolean }>;
    paymentMethod: PaymentMethod;
    amountReceived?: number;
    reference?: string;
    customerName?: string;
    customerPhone?: string;
    notes?: string;
  }) => Sale | null;
  voidSale: (id: string) => void;
  registerCashClosing: (input: {
    date: string;
    openingCash: number;
    countedCash: number;
    notes?: string;
    responsible?: string;
  }) => CashClosing;

  // Balance & Credits (Fiado)
  addLedgerEntry: (input: {
    date: string;
    concept: string;
    type: 'debe' | 'haber';
    amountUsd: number;
    notes?: string;
  }) => void;
  deleteLedgerEntry: (id: string) => void;
  addCreditRecord: (input: {
    customerName: string;
    customerPhone: string;
    breadSummary: string;
    amountUsd: number;
    date?: string;
    notes?: string;
  }) => void;
  markCreditPaid: (
    id: string,
    paidMethod?: 'efectivo' | 'pago_movil' | 'punto'
  ) => void;
  deleteCreditRecord: (id: string) => void;

  // Settings & Data
  updateDailyRate: (newRate: number) => void;
  bulkUpdatePricesAndRate: (
    newRate: number,
    productUpdates: Array<{ id: string; price: number; wholesalePrice?: number | null }>
  ) => void;
  updateSettings: (partial: Partial<BakerySettings>) => void;
  startFromZero: () => void;
  resetDemoData: () => void;
  importBackupJSON: (json: string) => boolean;
}

const BakeryContext = createContext<BakeryContextValue | null>(null);

function roundUsd6(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

function normalizeCustomerName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function mergeBreadSummaries(baseSummary: string, addedSummary: string): string {
  const combinedCounts = new Map<string, { name: string; qty: number }>();
  const freeform: string[] = [];
  const parts = `${baseSummary}, ${addedSummary}`
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const match = part.match(/^(\d+(?:[.,]\d+)?)\s*[×x]\s*(.+)$/i);
    if (match) {
      const qty = parseFloat(match[1].replace(',', '.'));
      const itemName = match[2].trim();
      const key = itemName.toLowerCase();
      if (Number.isFinite(qty) && qty > 0 && itemName) {
        const cur = combinedCounts.get(key);
        if (cur) {
          cur.qty = Math.round((cur.qty + qty) * 1000) / 1000;
        } else {
          combinedCounts.set(key, { name: itemName, qty });
        }
        continue;
      }
    }
    freeform.push(part);
  }
  const mergedItems = Array.from(combinedCounts.values()).map(
    (v) => `${v.qty}× ${v.name}`
  );
  return [...mergedItems, ...freeform].join(', ');
}

function mergeCreditItems(
  baseItems: CreditItemDetail[] = [],
  addedItems: CreditItemDetail[] = []
): CreditItemDetail[] {
  const map = new Map<string, CreditItemDetail>();
  for (const item of [...baseItems, ...addedItems]) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;
    const key = item.productId
      ? `pid:${item.productId}`
      : `name:${cleanName.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.quantity = Math.round((existing.quantity + item.quantity) * 1000) / 1000;
      existing.amountUsd = roundUsd6(existing.amountUsd + item.amountUsd);
    } else {
      map.set(key, {
        ...(item.productId ? { productId: item.productId } : {}),
        name: cleanName,
        quantity: item.quantity,
        amountUsd: roundUsd6(item.amountUsd),
      });
    }
  }
  return Array.from(map.values());
}

function parseManualCreditItem(
  breadSummary: string,
  amountUsd: number
): CreditItemDetail {
  const trimmed = breadSummary.trim();
  const match = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*[×x]\s*(.+)$/i);
  if (match && !trimmed.includes(',')) {
    const qty = parseFloat(match[1].replace(',', '.'));
    const name = match[2].trim();
    if (Number.isFinite(qty) && qty > 0 && name) {
      return { name, quantity: qty, amountUsd: roundUsd6(amountUsd) };
    }
  }
  return { name: trimmed, quantity: 0, amountUsd: roundUsd6(amountUsd) };
}

function recoverCreditItems(
  credit: CreditRecord,
  sales: Sale[] = []
): CreditItemDetail[] {
  if (credit.items && credit.items.length > 0) return credit.items;
  const salesMap = new Map(sales.map((s) => [s.id, s]));
  const entries =
    credit.saleEntries && credit.saleEntries.length > 0
      ? credit.saleEntries
      : credit.saleId
      ? [{ saleId: credit.saleId, breadSummary: credit.breadSummary, amountUsd: credit.amountUsd, date: credit.date }]
      : [];

  let collected: CreditItemDetail[] = [];
  for (const entry of entries) {
    if (entry.items && entry.items.length > 0) {
      collected = mergeCreditItems(collected, entry.items);
      continue;
    }
    const matchedSale = salesMap.get(entry.saleId);
    if (matchedSale) {
      const saleItems: CreditItemDetail[] = matchedSale.items.map((i) => ({
        productId: i.productId,
        name: i.productName,
        quantity: i.quantity,
        amountUsd: i.subtotal,
      }));
      collected = mergeCreditItems(collected, saleItems);
    }
  }
  return collected;
}

function consolidatePendingCredits(
  credits: CreditRecord[] = [],
  sales: Sale[] = []
): CreditRecord[] {
  const result: CreditRecord[] = [];
  const pendingIndexByName = new Map<string, number>();

  for (const rawCredit of credits) {
    const recoveredItems = recoverCreditItems(rawCredit, sales);
    const c: CreditRecord =
      recoveredItems.length > 0 ? { ...rawCredit, items: recoveredItems } : rawCredit;

    if (c.status !== 'pendiente') {
      result.push(c);
      continue;
    }
    const key = normalizeCustomerName(c.customerName || '');
    const existingIdx = pendingIndexByName.get(key);
    if (existingIdx === undefined) {
      pendingIndexByName.set(key, result.length);
      result.push(c);
    } else {
      const target = result[existingIdx];
      const targetEntries =
        target.saleEntries && target.saleEntries.length > 0
          ? target.saleEntries
          : target.saleId
          ? [
              {
                saleId: target.saleId,
                breadSummary: target.breadSummary,
                items: target.items,
                amountUsd: target.amountUsd,
                date: target.date,
              },
            ]
          : [];
      const currentEntries =
        c.saleEntries && c.saleEntries.length > 0
          ? c.saleEntries
          : c.saleId
          ? [
              {
                saleId: c.saleId,
                breadSummary: c.breadSummary,
                items: c.items,
                amountUsd: c.amountUsd,
                date: c.date,
              },
            ]
          : [];
      const latestIsNewer = c.createdAt.localeCompare(target.createdAt) >= 0;
      const mergedItems = mergeCreditItems(target.items || [], c.items || []);
      result[existingIdx] = {
        ...target,
        date: latestIsNewer ? c.date : target.date,
        createdAt: latestIsNewer ? c.createdAt : target.createdAt,
        customerPhone: target.customerPhone || c.customerPhone,
        breadSummary: mergeBreadSummaries(target.breadSummary, c.breadSummary),
        ...(mergedItems.length > 0 ? { items: mergedItems } : {}),
        amountUsd: roundUsd6(target.amountUsd + c.amountUsd),
        saleEntries: [...targetEntries, ...currentEntries],
        notes: [target.notes, c.notes].filter(Boolean).join(', ') || undefined,
      };
    }
  }
  return result;
}

function migrateCatalogV7(parsed: BakeryState): BakeryState {
  const existingMap = new Map(parsed.products.map((p) => [p.id, p]));
  const seedIds = new Set(SEED_PRODUCTS.map((p) => p.id));
  const legacyRemovedIds = new Set(['prod-dulce', 'prod-cachito', 'prod-pampinita']);
  const referencedIds = new Set<string>();
  for (const b of parsed.batches || []) referencedIds.add(b.productId);
  for (const s of parsed.sales || []) {
    for (const it of s.items || []) referencedIds.add(it.productId);
  }

  const migratedSeedProducts: Product[] = SEED_PRODUCTS.map((seedProd) => {
    const prevProd =
      existingMap.get(seedProd.id) ||
      (seedProd.id === 'prod-pinita' ? existingMap.get('prod-pampinita') : undefined);
    if (!prevProd) return seedProd;
    return {
      ...seedProd,
      imageUrl: prevProd.imageUrl || seedProd.imageUrl,
      ingredients:
        prevProd.ingredients && prevProd.ingredients.length > 0
          ? prevProd.ingredients
          : seedProd.ingredients,
    };
  });

  const extraProducts = parsed.products.filter((p) => {
    if (seedIds.has(p.id)) return false;
    if (legacyRemovedIds.has(p.id)) return referencedIds.has(p.id);
    return true;
  });

  return {
    ...parsed,
    products: [...migratedSeedProducts, ...extraProducts],
    settings: {
      ...parsed.settings,
      enableSecondaryCurrency: true,
      secondarySymbol: parsed.settings?.secondarySymbol || 'Bs.',
      exchangeRate: DEFAULT_EXCHANGE_RATE,
      rateUpdatedAt: new Date().toISOString(),
      catalogVersion: 7,
    },
  };
}

function loadInitialState(): BakeryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BakeryState;
      if (parsed && Array.isArray(parsed.ingredients) && Array.isArray(parsed.products)) {
        const version = parsed.settings?.catalogVersion ?? 0;
        const baseState = version < 7 ? migrateCatalogV7(parsed) : parsed;
        if (Array.isArray(baseState.credits) && baseState.credits.length > 0) {
          return {
            ...baseState,
            credits: consolidatePendingCredits(baseState.credits, baseState.sales || []),
          };
        }
        return baseState;
      }
    }
  } catch {
    // Fallback
  }
  return createSeedState();
}

export const BakeryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<BakeryState>(loadInitialState);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'success') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const getRecipeCostForItems = useCallback(
    (items: RecipeItem[], ingredientsList: Ingredient[]) => {
      let total = 0;
      for (const item of items) {
        const ing = ingredientsList.find((i) => i.id === item.ingredientId);
        if (!ing) continue;
        const qtyInStockUnit = convertUnit(item.quantity, item.unit, ing.unit, ing.sackKg);
        total += qtyInStockUnit * ing.unitCost;
      }
      return Math.round(total * 1000) / 1000;
    },
    []
  );

  const getIngredientsCost = useCallback(
    (product: Product) => getRecipeCostForItems(product.ingredients || [], state.ingredients),
    [getRecipeCostForItems, state.ingredients]
  );

  const getOverheadCost = useCallback(
    (product: Product) => {
      const base = getIngredientsCost(product);
      const pct = typeof product.overheadPct === 'number' ? Math.max(0, product.overheadPct) : 30;
      return Math.round(base * (pct / 100) * 1000) / 1000;
    },
    [getIngredientsCost]
  );

  const getRecipeCost = useCallback(
    (product: Product) => {
      const base = getIngredientsCost(product);
      const overhead = getOverheadCost(product);
      return Math.round((base + overhead) * 1000) / 1000;
    },
    [getIngredientsCost, getOverheadCost]
  );

  const getPackSize = useCallback((product: Product) => {
    const raw = typeof product.packSize === 'number' ? product.packSize : 1;
    return Math.max(1, Math.round(raw || 1));
  }, []);

  const getUnitCost = useCallback(
    (product: Product) => {
      const total = getRecipeCost(product);
      const yieldSafe = Math.max(1, product.yieldUnits || 1);
      return total / yieldSafe;
    },
    [getRecipeCost]
  );

  const getPackCost = useCallback(
    (product: Product) => getUnitCost(product) * getPackSize(product),
    [getPackSize, getUnitCost]
  );

  const getBasePriceUsd = useCallback(
    (product: Product) => {
      const linked = findLinkedFormulaForProduct(
        product,
        state.recipeFormulas || []
      );
      if (linked && linked.items.length > 0 && linked.yieldCount > 0) {
        const { perUnitUsd } = computeFormulaCostSummary(
          linked,
          state.supplyCatalog || []
        );
        if (typeof perUnitUsd === 'number' && Number.isFinite(perUnitUsd) && perUnitUsd >= 0) {
          return roundUsd6(perUnitUsd);
        }
      }
      return typeof product.basePriceUsd === 'number' &&
        Number.isFinite(product.basePriceUsd) &&
        product.basePriceUsd >= 0
        ? product.basePriceUsd
        : getPackCost(product);
    },
    [getPackCost, state.recipeFormulas, state.supplyCatalog]
  );

  const getProductMargin = useCallback(
    (product: Product) => {
      const pc = getBasePriceUsd(product);
      const profit = product.price - pc;
      const marginPct = product.price > 0 ? (profit / product.price) * 100 : 0;
      return { profit, marginPct };
    },
    [getBasePriceUsd]
  );

  const getAvailableStockToday = useCallback(
    (productId: string) => {
      const today = getTodayISO();
      const prod = state.products.find((p) => p.id === productId);
      const packSize = prod ? getPackSize(prod) : 1;
      let produced = 0;
      let waste = 0;
      let leftover = 0;
      for (const b of state.batches) {
        if (b.date === today && b.productId === productId) {
          produced += b.quantityProduced;
          waste += b.waste;
          leftover += b.leftover;
        }
      }
      let sold = 0;
      for (const s of state.sales) {
        if (s.date === today && s.status === 'completada') {
          for (const item of s.items) {
            if (item.productId === productId) {
              sold += item.quantity;
            }
          }
        }
      }
      const availableUnits = Math.max(0, produced - sold * packSize - waste - leftover);
      const available = Math.floor(availableUnits / packSize);
      return { produced, sold, waste, leftover, available, availableUnits };
    },
    [getPackSize, state.batches, state.products, state.sales]
  );

  const previewBatchIngredients = useCallback(
    (productId: string, quantityProduced: number) => {
      const product = state.products.find((p) => p.id === productId);
      if (!product || quantityProduced <= 0) {
        return {
          items: [],
          ingredientsCost: 0,
          overheadPct: 0,
          overheadCost: 0,
          totalCost: 0,
          hasShortage: false,
        };
      }
      const factor = quantityProduced / Math.max(1, product.yieldUnits || 1);
      let ingredientsCost = 0;
      let hasShortage = false;

      const items: BatchIngredientPreview[] = (product.ingredients || [])
        .map((ri) => {
          const ing = state.ingredients.find((i) => i.id === ri.ingredientId);
          if (!ing) return null;
          const needed = roundQty(ri.quantity * factor);
          const neededInStockUnit = roundQty(convertUnit(needed, ri.unit, ing.unit, ing.sackKg));
          let remainingAfter: number;
          if (isBulkWeightUnit(ing.unit)) {
            const effPackKg =
              ing.sackKg && ing.sackKg > 0 ? ing.sackKg : getBulkWeightDefaultKg(ing.unit);
            const currentKg = ing.stock * effPackKg;
            const neededKg = convertUnit(needed, ri.unit, 'kg', effPackKg);
            remainingAfter = roundQty((currentKg - neededKg) / effPackKg);
          } else {
            remainingAfter = roundQty(ing.stock - neededInStockUnit);
          }
          const cost = Math.round(neededInStockUnit * ing.unitCost * 100) / 100;
          const sufficient = ing.stock + 0.000001 >= neededInStockUnit;
          if (!sufficient) hasShortage = true;
          ingredientsCost += cost;
          return {
            ingredientId: ing.id,
            ingredientName: ing.name,
            needed,
            neededInStockUnit,
            recipeUnit: ri.unit,
            stockUnit: ing.unit,
            currentStock: ing.stock,
            remainingAfter,
            cost,
            sufficient,
          };
        })
        .filter((x): x is BatchIngredientPreview => x !== null);

      const overheadPct =
        typeof product.overheadPct === 'number' ? Math.max(0, product.overheadPct) : 30;
      const roundedIngredientsCost = Math.round(ingredientsCost * 100) / 100;
      const overheadCost = Math.round(roundedIngredientsCost * (overheadPct / 100) * 100) / 100;
      const totalCost = Math.round((roundedIngredientsCost + overheadCost) * 100) / 100;

      return {
        items,
        ingredientsCost: roundedIngredientsCost,
        overheadPct,
        overheadCost,
        totalCost,
        hasShortage,
      };
    },
    [state.ingredients, state.products]
  );

  const formatDualMoney = useCallback(
    (amount: number) => {
      const usdSym = state.settings.currencySymbol || '$';
      const bsSym = state.settings.secondarySymbol || 'Bs.';
      const rate =
        state.settings.exchangeRate && state.settings.exchangeRate > 0
          ? state.settings.exchangeRate
          : 60;
      const safe = Number.isFinite(amount) ? amount : 0;
      const bsRounded = roundMoney2(safe * rate);
      const usdRounded = roundMoney2(safe);
      const primary = `${bsSym} ${bsRounded.toLocaleString('es-VE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
      const secondary = `${usdSym} ${usdRounded.toLocaleString('es-VE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
      return { primary, secondary };
    },
    [state.settings]
  );

  // Ingredients
  const addIngredient = useCallback(
    (data: Omit<Ingredient, 'id' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      const newIng: Ingredient = {
        ...data,
        id: generateId('ing'),
        stock: roundQty(Math.max(0, data.stock)),
        minStock: roundQty(Math.max(0, data.minStock)),
        unitCost: Math.max(0, data.unitCost),
        sackKg: isBulkWeightUnit(data.unit)
          ? Number.isFinite(data.sackKg) && (data.sackKg as number) > 0
            ? roundQty(data.sackKg as number)
            : getBulkWeightDefaultKg(data.unit)
          : undefined,
        updatedAt: now,
      };
      const mov: InventoryMovement | null =
        newIng.stock > 0
          ? {
              id: generateId('mov'),
              ingredientId: newIng.id,
              ingredientName: newIng.name,
              type: 'entrada',
              quantityDelta: newIng.stock,
              unit: newIng.unit,
              balanceAfter: newIng.stock,
              reason: 'Inventario inicial al registrar insumo',
              createdAt: now,
            }
          : null;
      setState((prev) => ({
        ...prev,
        ingredients: [newIng, ...prev.ingredients],
        movements: mov ? [mov, ...prev.movements] : prev.movements,
      }));
      pushToast(`Insumo "${newIng.name}" agregado.`, 'success');
    },
    [pushToast]
  );

  const updateIngredient = useCallback(
    (id: string, data: Partial<Omit<Ingredient, 'id'>>) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const current = prev.ingredients.find((i) => i.id === id);
        if (!current) return prev;
        const nextStock =
          data.stock !== undefined ? roundQty(Math.max(0, data.stock)) : current.stock;
        const delta = roundQty(nextStock - current.stock);
        const nextUnit = data.unit ?? current.unit;
        const rawSackKg = data.sackKg !== undefined ? data.sackKg : current.sackKg;
        const updated: Ingredient = {
          ...current,
          ...data,
          stock: nextStock,
          sackKg: isBulkWeightUnit(nextUnit)
            ? Number.isFinite(rawSackKg) && (rawSackKg as number) > 0
              ? roundQty(rawSackKg as number)
              : getBulkWeightDefaultKg(nextUnit)
            : undefined,
          updatedAt: now,
        };
        const newMovs =
          delta !== 0
            ? [
                {
                  id: generateId('mov'),
                  ingredientId: id,
                  ingredientName: updated.name,
                  type: 'ajuste' as const,
                  quantityDelta: delta,
                  unit: updated.unit,
                  balanceAfter: nextStock,
                  reason: 'Ajuste manual desde inventario',
                  createdAt: now,
                },
                ...prev.movements,
              ]
            : prev.movements;
        return {
          ...prev,
          ingredients: prev.ingredients.map((i) => (i.id === id ? updated : i)),
          movements: newMovs,
        };
      });
      pushToast('Insumo actualizado.', 'success');
    },
    [pushToast]
  );

  const deleteIngredient = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        ingredients: prev.ingredients.filter((i) => i.id !== id),
      }));
      pushToast('Insumo eliminado.', 'info');
    },
    [pushToast]
  );

  const restockIngredient = useCallback(
    (id: string, quantityAdded: number, newUnitCost?: number, reason?: string) => {
      if (quantityAdded <= 0) return;
      const now = new Date().toISOString();
      setState((prev) => {
        const ing = prev.ingredients.find((i) => i.id === id);
        if (!ing) return prev;
        const nextStock = roundQty(ing.stock + quantityAdded);
        const updated: Ingredient = {
          ...ing,
          stock: nextStock,
          unitCost:
            newUnitCost !== undefined && newUnitCost >= 0
              ? newUnitCost
              : ing.unitCost,
          updatedAt: now,
        };
        const mov: InventoryMovement = {
          id: generateId('mov'),
          ingredientId: id,
          ingredientName: ing.name,
          type: 'entrada',
          quantityDelta: roundQty(quantityAdded),
          unit: ing.unit,
          balanceAfter: nextStock,
          reason: reason?.trim() || 'Reposición de inventario',
          createdAt: now,
        };
        return {
          ...prev,
          ingredients: prev.ingredients.map((i) => (i.id === id ? updated : i)),
          movements: [mov, ...prev.movements],
        };
      });
      pushToast('Reposición registrada en inventario.', 'success');
    },
    [pushToast]
  );

  // Products / Recipes
  const addProduct = useCallback(
    (data: Omit<Product, 'id'>) => {
      const cleanWholesale =
        typeof data.wholesalePrice === 'number' &&
        Number.isFinite(data.wholesalePrice) &&
        data.wholesalePrice > 0
          ? roundUsd6(data.wholesalePrice)
          : undefined;
      const cleanBase =
        typeof data.basePriceUsd === 'number' &&
        Number.isFinite(data.basePriceUsd) &&
        data.basePriceUsd >= 0
          ? roundUsd6(data.basePriceUsd)
          : undefined;
      const product: Product = {
        ...data,
        id: generateId('prod'),
        yieldUnits: Math.max(1, Math.round(data.yieldUnits || 1)),
        packSize: Math.max(1, Math.round(data.packSize || 1)),
        price: roundUsd6(Math.max(0, data.price)),
        wholesalePrice: cleanWholesale,
        basePriceUsd: cleanBase,
        overheadPct:
          typeof data.overheadPct === 'number' && Number.isFinite(data.overheadPct)
            ? Math.max(0, data.overheadPct)
            : 30,
        ingredients: data.ingredients || [],
      };
      setState((prev) => ({
        ...prev,
        products: [...prev.products, product],
      }));
      pushToast(`Receta "${product.name}" creada.`, 'success');
    },
    [pushToast]
  );

  const updateProduct = useCallback(
    (id: string, data: Partial<Omit<Product, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        products: prev.products.map((p) => {
          if (p.id !== id) return p;
          const nextPrice =
            data.price !== undefined ? roundUsd6(Math.max(0, data.price)) : p.price;
          const nextWholesale =
            'wholesalePrice' in data
              ? typeof data.wholesalePrice === 'number' &&
                Number.isFinite(data.wholesalePrice) &&
                data.wholesalePrice > 0
                ? roundUsd6(data.wholesalePrice)
                : undefined
              : p.wholesalePrice;
          const nextBase =
            'basePriceUsd' in data
              ? typeof data.basePriceUsd === 'number' &&
                Number.isFinite(data.basePriceUsd) &&
                data.basePriceUsd >= 0
                ? roundUsd6(data.basePriceUsd)
                : undefined
              : p.basePriceUsd;
          return {
            ...p,
            ...data,
            price: nextPrice,
            wholesalePrice: nextWholesale,
            basePriceUsd: nextBase,
            ...(data.packSize !== undefined
              ? {
                  packSize: Math.max(1, Math.round(data.packSize || 1)),
                }
              : {}),
            ...(data.overheadPct !== undefined
              ? {
                  overheadPct: Number.isFinite(data.overheadPct)
                    ? Math.max(0, data.overheadPct)
                    : 30,
                }
              : {}),
          };
        }),
      }));
      pushToast('Receta actualizada.', 'success');
    },
    [pushToast]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
      }));
      pushToast('Producto eliminado.', 'info');
    },
    [pushToast]
  );

  // Production with automatic recipe ingredient deduction
  const registerBatch = useCallback(
    (input: {
      productId: string;
      quantityProduced: number;
      date: string;
      baker?: string;
      notes?: string;
      status?: BatchStatus;
    }) => {
      const product = state.products.find((p) => p.id === input.productId);
      if (!product || input.quantityProduced <= 0) {
        return { ok: false, warning: 'Selecciona un producto y una cantidad válida.' };
      }
      const preview = previewBatchIngredients(product.id, input.quantityProduced);
      const ps = getPackSize(product);
      const packsCount = input.quantityProduced / ps;
      const baseTotalUsd = roundUsd6(getBasePriceUsd(product) * packsCount);
      const now = new Date().toISOString();
      const batchId = generateId('bat');

      const newBatch: ProductionBatch = {
        id: batchId,
        productId: product.id,
        productName: product.name,
        quantityProduced: Math.round(input.quantityProduced),
        waste: 0,
        leftover: 0,
        date: input.date || getTodayISO(),
        createdAt: now,
        baker: input.baker?.trim() || undefined,
        status: input.status || 'en_venta',
        notes: input.notes?.trim() || undefined,
        deductedIngredients: preview.items.map((it) => ({
          ingredientId: it.ingredientId,
          ingredientName: it.ingredientName,
          quantity: it.needed,
          unit: it.recipeUnit,
          cost: it.cost,
        })),
        totalCost: baseTotalUsd,
      };

      setState((prev) => {
        const nextIngredients = prev.ingredients.map((ing) => {
          const ded = preview.items.find((x) => x.ingredientId === ing.id);
          if (!ded) return ing;
          let nextStock: number;
          if (isBulkWeightUnit(ing.unit)) {
            const effPackKg =
              ing.sackKg && ing.sackKg > 0 ? ing.sackKg : getBulkWeightDefaultKg(ing.unit);
            const currentKg = ing.stock * effPackKg;
            const neededKg = convertUnit(ded.needed, ded.recipeUnit, 'kg', effPackKg);
            nextStock = roundQty(Math.max(0, currentKg - neededKg) / effPackKg);
          } else {
            nextStock = roundQty(Math.max(0, ing.stock - ded.neededInStockUnit));
          }
          return {
            ...ing,
            stock: nextStock,
            updatedAt: now,
          };
        });

        const packsLabel = Number.isInteger(packsCount) ? String(packsCount) : packsCount.toFixed(1);
        const qtyDesc =
          ps > 1
            ? `${packsLabel} paq. (${newBatch.quantityProduced} panes)`
            : `${newBatch.quantityProduced} und`;

        const newMovs: InventoryMovement[] = preview.items.map((ded) => {
          const updatedIng = nextIngredients.find((i) => i.id === ded.ingredientId);
          return {
            id: generateId('mov'),
            ingredientId: ded.ingredientId,
            ingredientName: ded.ingredientName,
            type: 'produccion',
            quantityDelta: -ded.neededInStockUnit,
            unit: ded.stockUnit,
            balanceAfter: updatedIng ? updatedIng.stock : 0,
            reason: `Producción ${product.name} · ${qtyDesc}`,
            createdAt: now,
            referenceId: batchId,
          };
        });

        return {
          ...prev,
          ingredients: nextIngredients,
          batches: [newBatch, ...prev.batches],
          movements: [...newMovs, ...prev.movements],
        };
      });

      const toastPacksLabel = Number.isInteger(packsCount) ? String(packsCount) : packsCount.toFixed(1);
      const toastSummary =
        ps > 1
          ? `${toastPacksLabel} paq. de ${product.name}`
          : `${newBatch.quantityProduced} ${product.name}`;

      pushToast(`Producción de ${toastSummary} registrada.`, 'success');
      return { ok: true };
    },
    [getBasePriceUsd, getPackSize, previewBatchIngredients, pushToast, state.products]
  );

  const updateBatch = useCallback(
    (
      id: string,
      data: Partial<Pick<ProductionBatch, 'waste' | 'leftover' | 'status' | 'notes' | 'baker'>>
    ) => {
      setState((prev) => ({
        ...prev,
        batches: prev.batches.map((b) =>
          b.id === id
            ? {
                ...b,
                ...data,
                waste: data.waste !== undefined ? Math.max(0, Math.round(data.waste)) : b.waste,
                leftover:
                  data.leftover !== undefined ? Math.max(0, Math.round(data.leftover)) : b.leftover,
              }
            : b
        ),
      }));
      pushToast('Lote actualizado.', 'success');
    },
    [pushToast]
  );

  const deleteBatch = useCallback(
    (id: string, returnIngredients: boolean) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const batch = prev.batches.find((b) => b.id === id);
        if (!batch) return prev;
        let nextIngredients = prev.ingredients;
        let nextMovements = prev.movements;

        if (returnIngredients && batch.deductedIngredients.length > 0) {
          const addedMovs: InventoryMovement[] = [];
          nextIngredients = prev.ingredients.map((ing) => {
            const ded = batch.deductedIngredients.find((d) => d.ingredientId === ing.id);
            if (!ded) return ing;
            const qtyStock = roundQty(convertUnit(ded.quantity, ded.unit, ing.unit, ing.sackKg));
            let newBal: number;
            if (isBulkWeightUnit(ing.unit)) {
              const effPackKg =
                ing.sackKg && ing.sackKg > 0 ? ing.sackKg : getBulkWeightDefaultKg(ing.unit);
              const currentKg = ing.stock * effPackKg;
              const returnKg = convertUnit(ded.quantity, ded.unit, 'kg', effPackKg);
              newBal = roundQty((currentKg + returnKg) / effPackKg);
            } else {
              newBal = roundQty(ing.stock + qtyStock);
            }
            addedMovs.push({
              id: generateId('mov'),
              ingredientId: ing.id,
              ingredientName: ing.name,
              type: 'reversion',
              quantityDelta: qtyStock,
              unit: ing.unit,
              balanceAfter: newBal,
              reason: `Reversión lote eliminado: ${batch.productName}`,
              createdAt: now,
              referenceId: batch.id,
            });
            return { ...ing, stock: newBal, updatedAt: now };
          });
          nextMovements = [...addedMovs, ...prev.movements];
        }

        return {
          ...prev,
          ingredients: nextIngredients,
          batches: prev.batches.filter((b) => b.id !== id),
          movements: nextMovements,
        };
      });
      pushToast(
        returnIngredients
          ? 'Lote eliminado e insumos devueltos al inventario.'
          : 'Lote eliminado.',
        'info'
      );
    },
    [pushToast]
  );

  // Sales & Cash
  const registerSale = useCallback(
    (input: {
      items: Array<{ productId: string; quantity: number; useWholesale?: boolean }>;
      paymentMethod: PaymentMethod;
      amountReceived?: number;
      reference?: string;
      customerName?: string;
      customerPhone?: string;
      notes?: string;
    }) => {
      if (input.items.length === 0) return null;
      const builtItems = input.items
        .map((line) => {
          const prod = state.products.find((p) => p.id === line.productId);
          if (!prod || line.quantity <= 0) return null;
          const pc = getBasePriceUsd(prod);
          const hasWholesale =
            typeof prod.wholesalePrice === 'number' && prod.wholesalePrice > 0;
          const appliedWholesale = Boolean(line.useWholesale && hasWholesale);
          const unitPrice = appliedWholesale ? prod.wholesalePrice! : prod.price;
          return {
            productId: prod.id,
            productName: prod.name,
            quantity: Math.round(line.quantity),
            unitPrice,
            unitCost: roundUsd6(pc),
            subtotal: roundUsd6(unitPrice * line.quantity),
            ...(appliedWholesale ? { isWholesale: true } : {}),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (builtItems.length === 0) return null;

      const total = roundUsd6(builtItems.reduce((s, i) => s + i.subtotal, 0));
      const totalCost = roundUsd6(
        builtItems.reduce((s, i) => s + i.unitCost * i.quantity, 0)
      );
      const ticketNum = state.sales.length + 101;
      const nowIso = new Date().toISOString();
      const saleDate = getTodayISO();
      const sale: Sale = {
        id: generateId('sale'),
        ticketNumber: `#${ticketNum}`,
        date: saleDate,
        createdAt: nowIso,
        items: builtItems,
        total,
        totalCost,
        paymentMethod: input.paymentMethod,
        amountReceived:
          input.paymentMethod === 'efectivo' && input.amountReceived !== undefined
            ? roundUsd6(input.amountReceived)
            : undefined,
        change:
          input.paymentMethod === 'efectivo' && input.amountReceived !== undefined
            ? Math.max(0, roundUsd6(input.amountReceived - total))
            : undefined,
        reference: input.reference?.trim() || undefined,
        customerName: input.customerName?.trim() || undefined,
        customerPhone: input.customerPhone?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        status: 'completada',
      };

      const breadSummary = builtItems
        .map((i) => `${i.quantity}× ${i.productName}`)
        .join(', ');
      const saleCreditItems: CreditItemDetail[] = builtItems.map((i) => ({
        productId: i.productId,
        name: i.productName,
        quantity: i.quantity,
        amountUsd: roundUsd6(i.subtotal),
      }));

      const cleanCustomerName = input.customerName?.trim() || 'Cliente sin nombre';
      const cleanCustomerPhone = input.customerPhone?.trim() || '';

      let mergedIntoExisting = false;
      if (input.paymentMethod === 'fiado') {
        const targetKey = normalizeCustomerName(cleanCustomerName);
        mergedIntoExisting = (state.credits || []).some(
          (c) =>
            c.status === 'pendiente' &&
            normalizeCustomerName(c.customerName) === targetKey
        );
      }

      setState((prev) => {
        if (input.paymentMethod === 'fiado') {
          const targetKey = normalizeCustomerName(cleanCustomerName);
          const existingPending = (prev.credits || []).find(
            (c) =>
              c.status === 'pendiente' &&
              normalizeCustomerName(c.customerName) === targetKey
          );

          if (existingPending) {
            const existingItems = recoverCreditItems(existingPending, prev.sales);
            const prevEntries =
              existingPending.saleEntries && existingPending.saleEntries.length > 0
                ? existingPending.saleEntries
                : existingPending.saleId
                ? [
                    {
                      saleId: existingPending.saleId,
                      breadSummary: existingPending.breadSummary,
                      items: existingItems,
                      amountUsd: existingPending.amountUsd,
                      date: existingPending.date,
                    },
                  ]
                : [];
            const nextEntries = [
              ...prevEntries,
              {
                saleId: sale.id,
                breadSummary,
                items: saleCreditItems,
                amountUsd: total,
                date: saleDate,
                ticketNumber: sale.ticketNumber,
              },
            ];
            const updatedNotes = existingPending.notes
              ? `${existingPending.notes}, ${sale.ticketNumber}`
              : `Tickets ${sale.ticketNumber}`;

            return {
              ...prev,
              sales: [sale, ...prev.sales],
              credits: (prev.credits || []).map((c) =>
                c.id === existingPending.id
                  ? {
                      ...c,
                      date: saleDate,
                      createdAt: nowIso,
                      customerPhone: c.customerPhone || cleanCustomerPhone,
                      breadSummary: mergeBreadSummaries(c.breadSummary, breadSummary),
                      items: mergeCreditItems(existingItems, saleCreditItems),
                      amountUsd: roundUsd6(c.amountUsd + total),
                      saleEntries: nextEntries,
                      notes: updatedNotes,
                    }
                  : c
              ),
            };
          }

          const credit: CreditRecord = {
            id: generateId('cred'),
            date: saleDate,
            createdAt: nowIso,
            customerName: cleanCustomerName,
            customerPhone: cleanCustomerPhone,
            breadSummary,
            items: saleCreditItems,
            amountUsd: total,
            status: 'pendiente',
            saleId: sale.id,
            saleEntries: [
              {
                saleId: sale.id,
                breadSummary,
                items: saleCreditItems,
                amountUsd: total,
                date: saleDate,
                ticketNumber: sale.ticketNumber,
              },
            ],
            notes: `Ticket ${sale.ticketNumber}`,
          };
          return {
            ...prev,
            sales: [sale, ...prev.sales],
            credits: [credit, ...(prev.credits || [])],
          };
        }

        const ledgerEntry: LedgerEntry = {
          id: generateId('led'),
          date: saleDate,
          createdAt: nowIso,
          concept: `Venta ${sale.ticketNumber} (${paymentMethodLabel(input.paymentMethod)}) · ${breadSummary}`,
          type: 'debe',
          amountUsd: total,
          source: 'venta',
          referenceId: sale.id,
        };
        return {
          ...prev,
          sales: [sale, ...prev.sales],
          ledgerEntries: [ledgerEntry, ...(prev.ledgerEntries || [])],
        };
      });
      pushToast(
        input.paymentMethod === 'fiado'
          ? mergedIntoExisting
            ? `Fiado ${sale.ticketNumber} sumado a la cuenta pendiente de ${cleanCustomerName}.`
            : `Fiado ${sale.ticketNumber} registrado en Balance.`
          : `Venta ${sale.ticketNumber} registrada.`,
        'success'
      );
      return sale;
    },
    [getBasePriceUsd, pushToast, state.credits, state.products, state.sales.length]
  );

  const voidSale = useCallback(
    (id: string) => {
      setState((prev) => {
        const nextCredits: CreditRecord[] = [];
        for (const c of prev.credits || []) {
          if (c.status === 'pagado') {
            nextCredits.push(c);
            continue;
          }
          if (c.saleEntries && c.saleEntries.some((e) => e.saleId === id)) {
            const removed = c.saleEntries.find((e) => e.saleId === id)!;
            const remainingEntries = c.saleEntries.filter((e) => e.saleId !== id);
            const remainingUsd = roundUsd6(Math.max(0, c.amountUsd - removed.amountUsd));
            if (remainingEntries.length === 0 && remainingUsd <= 0.001) {
              continue;
            }
            const rebuiltSummary =
              remainingEntries.length > 0
                ? remainingEntries.map((e) => e.breadSummary).reduce(
                    (acc, s) => (acc ? mergeBreadSummaries(acc, s) : s),
                    ''
                  )
                : c.breadSummary;
            const rebuiltItems = remainingEntries.reduce<CreditItemDetail[]>(
              (acc, entry) => {
                if (entry.items && entry.items.length > 0) {
                  return mergeCreditItems(acc, entry.items);
                }
                const matched = prev.sales.find((s) => s.id === entry.saleId);
                if (matched) {
                  return mergeCreditItems(
                    acc,
                    matched.items.map((i) => ({
                      productId: i.productId,
                      name: i.productName,
                      quantity: i.quantity,
                      amountUsd: i.subtotal,
                    }))
                  );
                }
                return acc;
              },
              []
            );
            nextCredits.push({
              ...c,
              amountUsd: remainingUsd,
              breadSummary: rebuiltSummary,
              items: rebuiltItems.length > 0 ? rebuiltItems : undefined,
              saleEntries: remainingEntries,
              saleId: remainingEntries[0]?.saleId,
            });
            continue;
          }
          if (c.saleId === id) {
            continue;
          }
          nextCredits.push(c);
        }

        return {
          ...prev,
          sales: prev.sales.map((s) =>
            s.id === id ? { ...s, status: 'anulada' as const } : s
          ),
          ledgerEntries: (prev.ledgerEntries || []).filter((e) => e.referenceId !== id),
          credits: nextCredits,
        };
      });
      pushToast('Venta anulada.', 'info');
    },
    [pushToast]
  );

  const registerCashClosing = useCallback(
    (input: {
      date: string;
      openingCash: number;
      countedCash: number;
      notes?: string;
      responsible?: string;
    }) => {
      const targetSales = state.sales.filter(
        (s) => s.date === input.date && s.status === 'completada'
      );
      const salesCash = roundUsd6(
        targetSales
          .filter((s) => s.paymentMethod === 'efectivo')
          .reduce((sum, s) => sum + s.total, 0)
      );
      const salesPagoMovil = roundUsd6(
        targetSales
          .filter((s) => s.paymentMethod === 'pago_movil')
          .reduce((sum, s) => sum + s.total, 0)
      );
      const salesPunto = roundUsd6(
        targetSales
          .filter((s) => s.paymentMethod === 'punto')
          .reduce((sum, s) => sum + s.total, 0)
      );
      const totalSales = roundUsd6(salesCash + salesPagoMovil + salesPunto);
      const expectedCash = roundUsd6(input.openingCash + salesCash);
      const difference = roundUsd6(input.countedCash - expectedCash);

      const closing: CashClosing = {
        id: generateId('close'),
        date: input.date,
        closedAt: new Date().toISOString(),
        openingCash: input.openingCash,
        salesCash,
        salesPagoMovil,
        salesPunto,
        totalSales,
        salesCount: targetSales.length,
        expectedCash,
        countedCash: input.countedCash,
        difference,
        notes: input.notes?.trim() || undefined,
        responsible: input.responsible?.trim() || undefined,
      };

      setState((prev) => ({
        ...prev,
        closings: [closing, ...prev.closings],
      }));
      pushToast(`Cierre de caja guardado (${closing.date}).`, 'success');
      return closing;
    },
    [pushToast, state.sales]
  );

  // Settings & backup
  const updateDailyRate = useCallback(
    (newRate: number) => {
      if (!Number.isFinite(newRate) || newRate <= 0) return;
      const rounded = roundUsd6(newRate);
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          enableSecondaryCurrency: true,
          secondarySymbol: prev.settings.secondarySymbol || 'Bs.',
          exchangeRate: rounded,
          rateUpdatedAt: new Date().toISOString(),
        },
      }));
      pushToast(
        `Tasa actualizada a ${formatRateMoney(rounded, state.settings.secondarySymbol || 'Bs.')}.`,
        'success'
      );
    },
    [pushToast, state.settings.secondarySymbol]
  );

  const bulkUpdatePricesAndRate = useCallback(
    (
      newRate: number,
      productUpdates: Array<{ id: string; price: number; wholesalePrice?: number | null }>
    ) => {
      if (!Number.isFinite(newRate) || newRate <= 0) return;
      const roundedRate = roundUsd6(newRate);
      const updateMap = new Map(productUpdates.map((u) => [u.id, u]));
      setState((prev) => ({
        ...prev,
        products: prev.products.map((p) => {
          const upd = updateMap.get(p.id);
          if (!upd) return p;
          const nextPrice = roundUsd6(Math.max(0, upd.price));
          const nextWholesale =
            'wholesalePrice' in upd
              ? typeof upd.wholesalePrice === 'number' &&
                Number.isFinite(upd.wholesalePrice) &&
                upd.wholesalePrice > 0
                ? roundUsd6(upd.wholesalePrice)
                : undefined
              : p.wholesalePrice;
          return {
            ...p,
            price: nextPrice,
            wholesalePrice: nextWholesale,
          };
        }),
        settings: {
          ...prev.settings,
          enableSecondaryCurrency: true,
          secondarySymbol: prev.settings.secondarySymbol || 'Bs.',
          exchangeRate: roundedRate,
          rateUpdatedAt: new Date().toISOString(),
        },
      }));
      pushToast('Tasa y precios ($ / Bs.) actualizados en toda la app.', 'success');
    },
    [pushToast]
  );

  const updateSettings = useCallback(
    (partial: Partial<BakerySettings>) => {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...partial,
          ...(partial.exchangeRate !== undefined
            ? { rateUpdatedAt: new Date().toISOString() }
            : {}),
        },
      }));
      pushToast('Configuración guardada.', 'success');
    },
    [pushToast]
  );

  // Balance & Credits (Fiado)
  const addLedgerEntry = useCallback(
    (input: {
      date: string;
      concept: string;
      type: 'debe' | 'haber';
      amountUsd: number;
      notes?: string;
    }) => {
      const cleanConcept = input.concept.trim();
      if (!cleanConcept || !Number.isFinite(input.amountUsd) || input.amountUsd <= 0) return;
      const entry: LedgerEntry = {
        id: generateId('led'),
        date: input.date || getTodayISO(),
        createdAt: new Date().toISOString(),
        concept: cleanConcept,
        type: input.type,
        amountUsd: roundUsd6(input.amountUsd),
        source: 'manual',
        notes: input.notes?.trim() || undefined,
      };
      setState((prev) => ({
        ...prev,
        ledgerEntries: [entry, ...(prev.ledgerEntries || [])],
      }));
      pushToast('Movimiento registrado en Balance.', 'success');
    },
    [pushToast]
  );

  const deleteLedgerEntry = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        ledgerEntries: (prev.ledgerEntries || []).filter((e) => e.id !== id),
      }));
      pushToast('Movimiento eliminado del balance.', 'info');
    },
    [pushToast]
  );

  const addCreditRecord = useCallback(
    (input: {
      customerName: string;
      customerPhone: string;
      breadSummary: string;
      amountUsd: number;
      date?: string;
      notes?: string;
    }) => {
      const cleanName = input.customerName.trim();
      const cleanBread = input.breadSummary.trim();
      const cleanPhone = input.customerPhone.trim();
      if (!cleanName || !cleanBread || !Number.isFinite(input.amountUsd) || input.amountUsd <= 0) {
        return;
      }
      const targetKey = normalizeCustomerName(cleanName);
      const nowIso = new Date().toISOString();
      const entryDate = input.date || getTodayISO();
      const existedPending = (state.credits || []).some(
        (c) => c.status === 'pendiente' && normalizeCustomerName(c.customerName) === targetKey
      );

      const manualItem = parseManualCreditItem(cleanBread, input.amountUsd);

      setState((prev) => {
        const existingPending = (prev.credits || []).find(
          (c) => c.status === 'pendiente' && normalizeCustomerName(c.customerName) === targetKey
        );
        if (existingPending) {
          const existingItems =
            existingPending.items && existingPending.items.length > 0
              ? existingPending.items
              : [parseManualCreditItem(existingPending.breadSummary, existingPending.amountUsd)];
          return {
            ...prev,
            credits: (prev.credits || []).map((c) =>
              c.id === existingPending.id
                ? {
                    ...c,
                    date: entryDate,
                    createdAt: nowIso,
                    customerPhone: c.customerPhone || cleanPhone,
                    breadSummary: mergeBreadSummaries(c.breadSummary, cleanBread),
                    items: mergeCreditItems(existingItems, [manualItem]),
                    amountUsd: roundUsd6(c.amountUsd + input.amountUsd),
                    notes: input.notes?.trim()
                      ? c.notes
                        ? `${c.notes}, ${input.notes.trim()}`
                        : input.notes.trim()
                      : c.notes,
                  }
                : c
            ),
          };
        }

        const credit: CreditRecord = {
          id: generateId('cred'),
          date: entryDate,
          createdAt: nowIso,
          customerName: cleanName,
          customerPhone: cleanPhone,
          breadSummary: cleanBread,
          items: [manualItem],
          amountUsd: roundUsd6(input.amountUsd),
          status: 'pendiente',
          notes: input.notes?.trim() || undefined,
        };
        return {
          ...prev,
          credits: [credit, ...(prev.credits || [])],
        };
      });
      pushToast(
        existedPending
          ? `Fiado sumado a la cuenta pendiente de ${cleanName}.`
          : `Fiado de ${cleanName} agregado.`,
        'success'
      );
    },
    [pushToast, state.credits]
  );

  const markCreditPaid = useCallback(
    (id: string, paidMethod: 'efectivo' | 'pago_movil' | 'punto' = 'efectivo') => {
      const nowIso = new Date().toISOString();
      const todayStr = getTodayISO();
      setState((prev) => {
        const target = (prev.credits || []).find((c) => c.id === id);
        if (!target || target.status === 'pagado') return prev;
        const nextCredits = (prev.credits || []).map((c) =>
          c.id === id
            ? { ...c, status: 'pagado' as const, paidAt: nowIso, paidMethod }
            : c
        );
        const ledgerEntry: LedgerEntry = {
          id: generateId('led'),
          date: todayStr,
          createdAt: nowIso,
          concept: `Pago fiado (${paymentMethodLabel(paidMethod)}): ${target.customerName} · ${target.breadSummary}`,
          type: 'debe',
          amountUsd: target.amountUsd,
          source: 'fiado_pagado',
          referenceId: target.id,
        };
        return {
          ...prev,
          credits: nextCredits,
          ledgerEntries: [ledgerEntry, ...(prev.ledgerEntries || [])],
        };
      });
      pushToast('Fiado marcado como pagado e ingresado al Balance.', 'success');
    },
    [pushToast]
  );

  const deleteCreditRecord = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        credits: (prev.credits || []).filter((c) => c.id !== id),
      }));
      pushToast('Registro de fiado eliminado.', 'info');
    },
    [pushToast]
  );

  const addRecipeFormula = useCallback(
    (data: Omit<RecipeFormula, 'id' | 'updatedAt'>): RecipeFormula => {
      const now = new Date().toISOString();
      const formula: RecipeFormula = {
        ...data,
        id: generateId('frm'),
        name: data.name.trim(),
        yieldCount: Math.max(0, Number(data.yieldCount) || 0),
        yieldLabel: data.yieldLabel?.trim() || 'panes',
        notes: data.notes?.trim() || undefined,
        items: data.items || [],
        updatedAt: now,
      };
      setState((prev) => ({
        ...prev,
        recipeFormulas: [formula, ...(prev.recipeFormulas || [])],
      }));
      pushToast(`Receta de "${formula.name}" guardada.`, 'success');
      return formula;
    },
    [pushToast]
  );

  const updateRecipeFormula = useCallback(
    (id: string, data: Partial<Omit<RecipeFormula, 'id'>>) => {
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        recipeFormulas: (prev.recipeFormulas || []).map((f) =>
          f.id === id
            ? {
                ...f,
                ...data,
                ...(data.name !== undefined ? { name: data.name.trim() } : {}),
                updatedAt: now,
              }
            : f
        ),
      }));
    },
    []
  );

  const deleteRecipeFormula = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        recipeFormulas: (prev.recipeFormulas || []).filter((f) => f.id !== id),
      }));
      pushToast('Receta de insumos eliminada.', 'info');
    },
    [pushToast]
  );

  const addSupplyCatalogItem = useCallback(
    (data: Omit<SupplyCatalogItem, 'id' | 'updatedAt'>): SupplyCatalogItem => {
      const now = new Date().toISOString();
      const item: SupplyCatalogItem = {
        ...data,
        id: generateId('sup'),
        name: data.name.trim(),
        weightValue: Math.max(0.0001, Number(data.weightValue) || 0),
        packagePriceUsd: roundUsd6(Math.max(0, Number(data.packagePriceUsd) || 0)),
        notes: data.notes?.trim() || undefined,
        updatedAt: now,
      };
      const usdPerKg = roundUsd6(getSupplyUsdPerKg(item));
      const normName = item.name.toLowerCase();
      let syncedFormulasCount = 0;

      setState((prev) => {
        const nextFormulas = (prev.recipeFormulas || []).map((formula) => {
          let changed = false;
          const nextItems = formula.items.map((fi) => {
            if (
              !fi.manualPrice &&
              !fi.supplyItemId &&
              getUnitGroup(fi.unit) === 'weight' &&
              fi.ingredientName.trim().toLowerCase() === normName
            ) {
              changed = true;
              return {
                ...fi,
                supplyItemId: item.id,
                priceMode: 'per_unit' as const,
                priceUnit: 'kg' as const,
                unitPriceUsd: usdPerKg,
              };
            }
            return fi;
          });
          if (changed) {
            syncedFormulasCount += 1;
            return { ...formula, items: nextItems, updatedAt: now };
          }
          return formula;
        });

        return {
          ...prev,
          supplyCatalog: [item, ...(prev.supplyCatalog || [])],
          recipeFormulas: nextFormulas,
        };
      });

      if (syncedFormulasCount > 0) {
        pushToast(
          `Producto "${item.name}" guardado y vinculado con ${syncedFormulasCount} receta(s).`,
          'success'
        );
      } else {
        pushToast(`Producto "${item.name}" guardado.`, 'success');
      }
      return item;
    },
    [pushToast]
  );

  const updateSupplyCatalogItem = useCallback(
    (id: string, data: Partial<Omit<SupplyCatalogItem, 'id'>>) => {
      const now = new Date().toISOString();
      let updatedCount = 0;
      let updatedName = '';

      setState((prev) => {
        let updatedSupply: SupplyCatalogItem | undefined;
        const nextSupplyCatalog = (prev.supplyCatalog || []).map((item) => {
          if (item.id !== id) return item;
          updatedSupply = {
            ...item,
            ...data,
            ...(data.name !== undefined ? { name: data.name.trim() } : {}),
            ...(data.packagePriceUsd !== undefined
              ? { packagePriceUsd: roundUsd6(Math.max(0, Number(data.packagePriceUsd) || 0)) }
              : {}),
            ...(data.notes !== undefined
              ? { notes: data.notes?.trim() || undefined }
              : {}),
            updatedAt: now,
          };
          return updatedSupply;
        });

        if (!updatedSupply) return prev;
        updatedName = updatedSupply.name;
        const usdPerKg = roundUsd6(getSupplyUsdPerKg(updatedSupply));
        const normName = updatedSupply.name.trim().toLowerCase();

        const nextFormulas = (prev.recipeFormulas || []).map((formula) => {
          let changed = false;
          const nextItems = formula.items.map((fi) => {
            const matchesById = fi.supplyItemId === id;
            const matchesByName =
              !fi.manualPrice &&
              !fi.supplyItemId &&
              fi.ingredientName.trim().toLowerCase() === normName;
            if ((matchesById || matchesByName) && getUnitGroup(fi.unit) === 'weight') {
              changed = true;
              return {
                ...fi,
                supplyItemId: id,
                manualPrice: false,
                priceMode: 'per_unit' as const,
                priceUnit: 'kg' as const,
                unitPriceUsd: usdPerKg,
              };
            }
            return fi;
          });
          if (changed) {
            updatedCount += 1;
            return { ...formula, items: nextItems, updatedAt: now };
          }
          return formula;
        });

        return {
          ...prev,
          supplyCatalog: nextSupplyCatalog,
          recipeFormulas: nextFormulas,
        };
      });

      if (updatedCount > 0) {
        pushToast(
          `Producto "${updatedName || 'insumo'}" actualizado (${updatedCount} receta(s) actualizadas).`,
          'success'
        );
      } else {
        pushToast('Producto actualizado.', 'success');
      }
    },
    [pushToast]
  );

  const deleteSupplyCatalogItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        supplyCatalog: (prev.supplyCatalog || []).filter((item) => item.id !== id),
        recipeFormulas: (prev.recipeFormulas || []).map((formula) => ({
          ...formula,
          items: formula.items.map((fi) =>
            fi.supplyItemId === id ? { ...fi, supplyItemId: undefined } : fi
          ),
        })),
      }));
      pushToast('Producto eliminado.', 'info');
    },
    [pushToast]
  );

  const startFromZero = useCallback(() => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((ing) => ({
        ...ing,
        stock: 0,
        updatedAt: now,
      })),
      batches: [],
      sales: [],
      closings: [],
      movements: [],
      ledgerEntries: [],
      credits: [],
      settings: {
        ...prev.settings,
        defaultOpeningCash: 0,
        catalogVersion: 7,
      },
    }));
    pushToast('App reiniciada en cero. Lista para iniciar tu producción del día.', 'success');
  }, [pushToast]);

  const resetDemoData = useCallback(() => {
    const fresh = createSeedState();
    setState(fresh);
    pushToast('Catálogo inicial restablecido en cero.', 'info');
  }, [pushToast]);

  const importBackupJSON = useCallback(
    (json: string) => {
      try {
        const parsed = JSON.parse(json) as BakeryState;
        if (!parsed.ingredients || !parsed.products || !parsed.sales) {
          pushToast('El archivo no tiene el formato esperado.', 'error');
          return false;
        }
        setState(parsed);
        pushToast('Respaldo restaurado correctamente.', 'success');
        return true;
      } catch {
        pushToast('No se pudo leer el archivo JSON.', 'error');
        return false;
      }
    },
    [pushToast]
  );

  return (
    <BakeryContext.Provider
      value={{
        state,
        toasts,
        dismissToast,
        pushToast,
        getPackSize,
        getIngredientsCost,
        getOverheadCost,
        getRecipeCost,
        getUnitCost,
        getPackCost,
        getBasePriceUsd,
        getProductMargin,
        getAvailableStockToday,
        previewBatchIngredients,
        formatDualMoney,
        addIngredient,
        updateIngredient,
        deleteIngredient,
        restockIngredient,
        addProduct,
        updateProduct,
        deleteProduct,
        addRecipeFormula,
        updateRecipeFormula,
        deleteRecipeFormula,
        addSupplyCatalogItem,
        updateSupplyCatalogItem,
        deleteSupplyCatalogItem,
        registerBatch,
        updateBatch,
        deleteBatch,
        registerSale,
        voidSale,
        registerCashClosing,
        addLedgerEntry,
        deleteLedgerEntry,
        addCreditRecord,
        markCreditPaid,
        deleteCreditRecord,
        updateDailyRate,
        bulkUpdatePricesAndRate,
        updateSettings,
        startFromZero,
        resetDemoData,
        importBackupJSON,
      }}
    >
      {children}
    </BakeryContext.Provider>
  );
};

export function useBakery(): BakeryContextValue {
  const ctx = useContext(BakeryContext);
  if (!ctx) throw new Error('useBakery must be used inside BakeryProvider');
  return ctx;
}
