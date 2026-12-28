export type MeasureUnit = 'kg' | 'g' | 'saco' | 'caja' | 'paquete' | 'L' | 'ml' | 'und';

export type PaymentMethod = 'efectivo' | 'pago_movil' | 'punto' | 'fiado';

export type ProductCategory = 'Pan salado' | 'Pan dulce' | 'Pastelería' | 'Especial';

export type BatchStatus = 'horneado' | 'en_venta' | 'cerrado';

export type NavSection =
  | 'dashboard'
  | 'pos'
  | 'production'
  | 'balance'
  | 'recipes'
  | 'reports';

export interface Ingredient {
  id: string;
  name: string;
  category: string;
  stock: number;
  unit: MeasureUnit;
  minStock: number;
  unitCost: number; // Cost per 1 `unit` (e.g. per kg, per g, per saco, per L, per und)
  sackKg?: number; // Weight in kg per purchase unit when unit is 'saco' (45), 'caja' (5), or 'paquete' (1)
  supplier?: string;
  updatedAt: string;
}

export interface RecipeItem {
  ingredientId: string;
  quantity: number;
  unit: MeasureUnit;
}

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  wholesalePrice?: number; // Optional wholesale price per package (or unit if packSize = 1)
  basePriceUsd?: number; // Editable base cost in USD per unit/package
  yieldUnits: number; // How many individual breads the recipe yields
  packSize?: number; // How many breads are sold in one package (1 = individual)
  ingredients: RecipeItem[];
  imageUrl?: string;
  active: boolean;
  overheadPct?: number; // Operating costs % (gas, agua, horno, bandejas, sal)
  overheadNotes?: string;
  notes?: string;
}

export interface ProductionBatch {
  id: string;
  productId: string;
  productName: string;
  quantityProduced: number;
  waste: number; // mermas (dañados/quemados)
  leftover: number; // sobrantes al cierre
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO
  baker?: string;
  status: BatchStatus;
  notes?: string;
  deductedIngredients: Array<{
    ingredientId: string;
    ingredientName: string;
    quantity: number;
    unit: MeasureUnit;
    cost: number;
  }>;
  totalCost: number;
}

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  subtotal: number;
  isWholesale?: boolean;
}

export interface Sale {
  id: string;
  ticketNumber: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO
  items: SaleItem[];
  total: number;
  totalCost: number;
  paymentMethod: PaymentMethod;
  amountReceived?: number;
  change?: number;
  reference?: string;
  customerName?: string;
  customerPhone?: string;
  status: 'completada' | 'anulada';
  notes?: string;
}

export interface CashClosing {
  id: string;
  date: string; // YYYY-MM-DD
  closedAt: string; // ISO
  openingCash: number;
  salesCash: number;
  salesPagoMovil: number;
  salesPunto: number;
  totalSales: number;
  salesCount: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  notes?: string;
  responsible?: string;
}

export interface InventoryMovement {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: 'entrada' | 'produccion' | 'ajuste' | 'reversion';
  quantityDelta: number; // positive for add, negative for deduct
  unit: MeasureUnit;
  balanceAfter: number;
  reason: string;
  createdAt: string;
  referenceId?: string;
}

export interface LedgerEntry {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO
  concept: string;
  type: 'debe' | 'haber'; // debe = ingresos/entradas, haber = gastos/salidas
  amountUsd: number;
  source?: 'manual' | 'venta' | 'fiado_pagado';
  referenceId?: string;
  notes?: string;
}

export interface CreditItemDetail {
  productId?: string;
  name: string;
  quantity: number;
  amountUsd: number;
}

export interface CreditRecord {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO
  customerName: string;
  customerPhone: string;
  breadSummary: string;
  items?: CreditItemDetail[];
  amountUsd: number;
  status: 'pendiente' | 'pagado';
  paidAt?: string;
  paidMethod?: 'efectivo' | 'pago_movil' | 'punto';
  saleId?: string;
  saleEntries?: Array<{
    saleId: string;
    breadSummary: string;
    items?: CreditItemDetail[];
    amountUsd: number;
    date: string;
    ticketNumber?: string;
  }>;
  notes?: string;
}

export interface BakerySettings {
  bakeryName: string;
  currencySymbol: string;
  enableSecondaryCurrency: boolean;
  secondarySymbol: string;
  exchangeRate: number; // e.g., 1 USD = X Bs.
  rateUpdatedAt?: string;
  defaultOpeningCash: number;
  catalogVersion?: number;
}

export type FormulaPriceMode = 'per_unit' | 'flat';

export interface RecipeFormulaItem {
  id: string;
  ingredientName: string;
  quantity: number;
  unit: MeasureUnit;
  priceMode: FormulaPriceMode;
  priceUnit: MeasureUnit;
  packKg?: number;
  unitPriceUsd: number;
  supplyItemId?: string;
  manualPrice?: boolean;
}

export interface RecipeFormula {
  id: string;
  productId?: string;
  name: string;
  yieldCount: number;
  yieldLabel?: string;
  operationPct?: number; // % de operación (gas, luz, agua) solo informativo en Recetario e insumos
  notes?: string;
  items: RecipeFormulaItem[];
  updatedAt: string;
}

export type SupplyPackageType = 'bulto' | 'saco' | 'caja' | 'paquete' | 'unidad';

export interface SupplyCatalogItem {
  id: string;
  name: string;
  packageType: SupplyPackageType;
  weightValue: number;
  weightUnit: 'kg' | 'g';
  packagePriceUsd: number;
  notes?: string;
  updatedAt: string;
}

export interface BakeryState {
  ingredients: Ingredient[];
  products: Product[];
  batches: ProductionBatch[];
  sales: Sale[];
  closings: CashClosing[];
  movements: InventoryMovement[];
  ledgerEntries?: LedgerEntry[];
  credits?: CreditRecord[];
  recipeFormulas?: RecipeFormula[];
  supplyCatalog?: SupplyCatalogItem[];
  settings: BakerySettings;
}
