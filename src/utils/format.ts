import {
  MeasureUnit,
  PaymentMethod,
  Product,
  RecipeFormula,
  RecipeFormulaItem,
  SupplyCatalogItem,
} from '../types';

export function getSupplyUsdPerKg(item: {
  weightValue: number;
  weightUnit: 'kg' | 'g';
  packagePriceUsd: number;
}): number {
  const safeW = Number.isFinite(item.weightValue) && item.weightValue > 0 ? item.weightValue : 0;
  const totalKg = item.weightUnit === 'kg' ? safeW : safeW / 1000;
  const safeP =
    Number.isFinite(item.packagePriceUsd) && item.packagePriceUsd >= 0
      ? item.packagePriceUsd
      : 0;
  return totalKg > 0 ? safeP / totalKg : 0;
}

export function resolveSupplyForFormulaItem(
  item: {
    ingredientName: string;
    unit: MeasureUnit;
    supplyItemId?: string;
    manualPrice?: boolean;
  },
  supplyCatalog: SupplyCatalogItem[]
): SupplyCatalogItem | undefined {
  if (!supplyCatalog.length || item.manualPrice) return undefined;
  if (getUnitGroup(item.unit) !== 'weight') return undefined;
  if (item.supplyItemId) {
    const byId = supplyCatalog.find((s) => s.id === item.supplyItemId);
    if (byId) return byId;
  }
  const cleanName = item.ingredientName.trim().toLowerCase();
  if (!cleanName) return undefined;
  return supplyCatalog.find((s) => s.name.trim().toLowerCase() === cleanName);
}

export function resolveFormulaItemView(
  item: RecipeFormulaItem,
  supplyCatalog: SupplyCatalogItem[]
): {
  effectiveItem: RecipeFormulaItem;
  linkedSupply?: SupplyCatalogItem;
} {
  const linkedSupply = resolveSupplyForFormulaItem(item, supplyCatalog);
  if (!linkedSupply) {
    return { effectiveItem: item };
  }
  return {
    linkedSupply,
    effectiveItem: {
      ...item,
      supplyItemId: linkedSupply.id,
      priceMode: 'per_unit',
      priceUnit: 'kg',
      unitPriceUsd: getSupplyUsdPerKg(linkedSupply),
    },
  };
}

export function computeFormulaItemCostUsd(
  item: RecipeFormulaItem,
  supplyCatalog: SupplyCatalogItem[] = []
): number {
  const { effectiveItem } = resolveFormulaItemView(item, supplyCatalog);
  const safePrice =
    Number.isFinite(effectiveItem.unitPriceUsd) && effectiveItem.unitPriceUsd >= 0
      ? effectiveItem.unitPriceUsd
      : 0;
  if (effectiveItem.priceMode === 'flat') return safePrice;
  const safeQty =
    Number.isFinite(effectiveItem.quantity) && effectiveItem.quantity >= 0
      ? effectiveItem.quantity
      : 0;
  const effPackKg =
    effectiveItem.packKg && effectiveItem.packKg > 0
      ? effectiveItem.packKg
      : isBulkWeightUnit(effectiveItem.priceUnit)
      ? getBulkWeightDefaultKg(effectiveItem.priceUnit)
      : isBulkWeightUnit(effectiveItem.unit)
      ? getBulkWeightDefaultKg(effectiveItem.unit)
      : undefined;
  const qtyInPriceUnit = convertUnit(
    safeQty,
    effectiveItem.unit,
    effectiveItem.priceUnit,
    effPackKg
  );
  return qtyInPriceUnit * safePrice;
}

export function computeFormulaCostSummary(
  formula: Pick<RecipeFormula, 'items' | 'operationPct' | 'yieldCount'>,
  supplyCatalog: SupplyCatalogItem[] = []
): {
  insumosUsd: number;
  opPct: number;
  opUsd: number;
  totalUsd: number;
  perUnitUsd?: number;
} {
  const insumosUsd = (formula.items || []).reduce(
    (sum, it) => sum + computeFormulaItemCostUsd(it, supplyCatalog),
    0
  );
  const opPct =
    typeof formula.operationPct === 'number' &&
    Number.isFinite(formula.operationPct) &&
    formula.operationPct > 0
      ? formula.operationPct
      : 0;
  const opUsd = insumosUsd * (opPct / 100);
  const totalUsd = insumosUsd + opUsd;
  const perUnitUsd =
    formula.yieldCount > 0 ? totalUsd / formula.yieldCount : undefined;
  return { insumosUsd, opPct, opUsd, totalUsd, perUnitUsd };
}

export function findLinkedFormulaForProduct(
  product: Pick<Product, 'id' | 'name'>,
  recipeFormulas: RecipeFormula[]
): RecipeFormula | undefined {
  if (!recipeFormulas.length) return undefined;
  const byId = recipeFormulas.find((f) => f.productId === product.id);
  if (byId) return byId;
  const normName = product.name.trim().toLowerCase();
  if (!normName) return undefined;
  return recipeFormulas.find(
    (f) => !f.productId && f.name.trim().toLowerCase() === normName
  );
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateDaysAgoISO(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function roundUsd6(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const r = Math.round(val * 1_000_000) / 1_000_000;
  return Math.abs(r) < 1e-9 ? 0 : r;
}

export function roundMoney2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const r = Math.round((val + Math.sign(val) * 1e-9) * 100) / 100;
  return Math.abs(r) < 1e-9 ? 0 : r;
}

export function formatInputUsd(
  val: number,
  minDecimals = 2,
  maxDecimals = 6
): string {
  if (!Number.isFinite(val) || val < 0) return '';
  const fixed = val.toFixed(maxDecimals);
  const [intPart, decPart = ''] = fixed.split('.');
  const trimmedDec = decPart.replace(/0+$/, '');
  const paddedDec =
    trimmedDec.length >= minDecimals
      ? trimmedDec
      : trimmedDec.padEnd(minDecimals, '0');
  return `${intPart}.${paddedDec}`;
}

export function formatRateMoney(rate: number, bsSym = 'Bs.'): string {
  const safe = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const isTwoDecimals = Math.abs(safe - Math.round(safe * 100) / 100) < 1e-6;
  const formatted = safe.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: isTwoDecimals ? 2 : 4,
  });
  return `${bsSym} ${formatted}`;
}

export function formatMoney(amount: number, symbol = '$'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const clean = Math.abs(safe) < 1e-6 ? 0 : roundMoney2(safe);
  const formatted = clean.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${symbol} ${formatted}`;
}

export function formatUnitCostMoney(amount: number, symbol = '$'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) < 1e-9) return `${symbol} 0,00`;
  const abs = Math.abs(safe);
  const maxDec = abs >= 10 ? 2 : abs >= 0.01 ? 4 : 6;
  const factor = Math.pow(10, maxDec);
  const rounded = Math.round(safe * factor) / factor;
  const formatted = rounded.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDec,
  });
  return `${symbol} ${formatted}`;
}

export function formatQty(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('es-VE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export function formatDateES(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  const d =
    parts.length === 3
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(dateStr);
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDateES(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const d =
    parts.length === 3
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(dateStr);
  return d.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
  });
}

export function formatTimeES(isoString: string): string {
  const d = new Date(isoString);
  return d.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'efectivo':
      return 'Efectivo';
    case 'pago_movil':
      return 'Pago móvil';
    case 'punto':
      return 'Punto';
    case 'fiado':
      return 'Fiado';
  }
}

export function isBulkWeightUnit(unit: MeasureUnit): boolean {
  return unit === 'saco' || unit === 'caja' || unit === 'paquete';
}

export function getBulkWeightDefaultKg(unit: MeasureUnit): number {
  if (unit === 'saco') return 45;
  if (unit === 'caja') return 5;
  if (unit === 'paquete') return 1;
  return 1;
}

export function getUnitGroup(unit: MeasureUnit): 'weight' | 'volume' | 'count' {
  if (
    unit === 'kg' ||
    unit === 'g' ||
    unit === 'saco' ||
    unit === 'caja' ||
    unit === 'paquete'
  ) {
    return 'weight';
  }
  if (unit === 'L' || unit === 'ml') return 'volume';
  return 'count';
}

export function getCompatibleUnits(unit: MeasureUnit): MeasureUnit[] {
  const group = getUnitGroup(unit);
  if (group === 'weight') {
    const base: MeasureUnit[] = ['g', 'kg'];
    if (isBulkWeightUnit(unit)) {
      base.push(unit);
    }
    return base;
  }
  if (group === 'volume') return ['ml', 'L'];
  return ['und'];
}

export function getUnitDisplayName(unit: MeasureUnit, packKg?: number): string {
  const fmtKgOrG = (kg: number) =>
    kg < 1 ? `${formatQty(kg * 1000)} g` : `${formatQty(kg)} kg`;
  if (unit === 'saco') return `saco (${fmtKgOrG(packKg && packKg > 0 ? packKg : 45)})`;
  if (unit === 'caja') return `caja (${fmtKgOrG(packKg && packKg > 0 ? packKg : 5)})`;
  if (unit === 'paquete') return `paquete (${fmtKgOrG(packKg && packKg > 0 ? packKg : 1)})`;
  if (unit === 'kg') return 'kg';
  if (unit === 'g') return 'g';
  if (unit === 'L') return 'L';
  if (unit === 'ml') return 'ml';
  return 'und';
}

export function getShortUnitLabel(unit: MeasureUnit): string {
  if (unit === 'paquete') return 'paq';
  return unit;
}

/**
 * Converts a quantity from `fromUnit` into `toUnit`.
 * Supports kg <-> g <-> saco/caja/paquete (using `packKg`) and L <-> ml seamlessly.
 */
export function convertUnit(
  qty: number,
  fromUnit: MeasureUnit,
  toUnit: MeasureUnit,
  packKg?: number
): number {
  if (fromUnit === toUnit) return qty;
  const resolvePackKg = (u: MeasureUnit) =>
    Number.isFinite(packKg) && (packKg as number) > 0
      ? (packKg as number)
      : getBulkWeightDefaultKg(u);

  const fromGroup = getUnitGroup(fromUnit);
  const toGroup = getUnitGroup(toUnit);
  if (fromGroup === 'weight' && toGroup === 'weight') {
    const inKg =
      fromUnit === 'g'
        ? qty / 1000
        : isBulkWeightUnit(fromUnit)
        ? qty * resolvePackKg(fromUnit)
        : qty;
    if (toUnit === 'g') return inKg * 1000;
    if (isBulkWeightUnit(toUnit)) return inKg / resolvePackKg(toUnit);
    return inKg;
  }

  if (fromUnit === 'ml' && toUnit === 'L') return qty / 1000;
  if (fromUnit === 'L' && toUnit === 'ml') return qty * 1000;
  return qty;
}

export function roundQty(n: number): number {
  return Math.round(n * 1000000) / 1000000;
}

/**
 * Formats a weight value in kilograms nicely:
 * values under 1 kg display in grams (e.g. "490 g", "80 g"),
 * values >= 1 kg display in kg rounded to nearest gram (e.g. "42 kg", "4,92 kg").
 */
export function formatWeightFromKg(kg: number): string {
  const safe = Number.isFinite(kg) ? kg : 0;
  const abs = Math.abs(safe);
  if (abs > 0 && abs < 1) {
    const grams = Math.round(safe * 10000) / 10;
    return `${formatQty(grams)} g`;
  }
  const cleanKg = Math.round(safe * 1000) / 1000;
  return `${formatQty(cleanKg)} kg`;
}

/**
 * Formats an ingredient stock quantity prioritizing exact kg / g for bulk units
 * (saco, caja, paquete) while keeping the purchase unit count as secondary text.
 */
export function formatBulkStockDisplay(
  qty: number,
  unit: MeasureUnit,
  packKg?: number
): { primary: string; secondary: string | null } {
  const safe = Number.isFinite(qty) ? qty : 0;
  if (isBulkWeightUnit(unit)) {
    const effPackKg =
      Number.isFinite(packKg) && (packKg as number) > 0
        ? (packKg as number)
        : getBulkWeightDefaultKg(unit);
    const inKg = safe * effPackKg;
    const roundedPacks = Math.round(safe * 100) / 100;
    return {
      primary: formatWeightFromKg(inKg),
      secondary: `${formatQty(roundedPacks)} ${getShortUnitLabel(unit)}`,
    };
  }
  if (unit === 'kg') {
    return {
      primary: formatWeightFromKg(safe),
      secondary: null,
    };
  }
  return {
    primary: `${formatQty(safe)} ${getShortUnitLabel(unit)}`,
    secondary: null,
  };
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function getWhatsAppUrl(phone?: string, message?: string): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7) return null;

  let normalized = digits;
  if (!hasPlus) {
    if (digits.length === 11 && digits.startsWith('0')) {
      normalized = `58${digits.slice(1)}`;
    } else if (digits.length === 10 && digits.startsWith('4')) {
      normalized = `58${digits}`;
    }
  }

  const base = `https://wa.me/${normalized}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function buildFiadoReminderMessage(params: {
  customerName: string;
  breadSummary: string;
  itemLines?: string[];
  amountPrimary: string;
  amountSecondary?: string | null;
}): string {
  const { customerName, breadSummary, itemLines, amountPrimary, amountSecondary } = params;
  const amountText = amountSecondary
    ? `${amountPrimary} (${amountSecondary})`
    : amountPrimary;
  if (itemLines && itemLines.length > 0) {
    const formattedList = itemLines.map((line) => `  - ${line}`).join('\n');
    return `Hola ${customerName.trim()}, te escribimos de la panadería para recordarte el cobro de tu pan fiado:\n• Detalle:\n${formattedList}\n• Total que debe: ${amountText}\n¡Muchas gracias!`;
  }
  return `Hola ${customerName.trim()}, te escribimos de la panadería para recordarte el cobro de tu pan fiado:\n• Pan: ${breadSummary}\n• Monto que debe: ${amountText}\n¡Muchas gracias!`;
}


