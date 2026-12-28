import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useBakery } from '../../context/BakeryContext';
import {
  FormulaPriceMode,
  MeasureUnit,
  RecipeFormula,
  RecipeFormulaItem,
  SupplyCatalogItem,
} from '../../types';
import {
  computeFormulaCostSummary,
  computeFormulaItemCostUsd,
  formatInputUsd,
  formatQty,
  formatRateMoney,
  formatUnitCostMoney,
  generateId,
  getBulkWeightDefaultKg,
  getShortUnitLabel,
  getSupplyUsdPerKg,
  getUnitGroup,
  isBulkWeightUnit,
  resolveFormulaItemView,
  resolveSupplyForFormulaItem,
} from '../../utils/format';
import { ConfirmDialog, Modal } from '../ConfirmModal';

const ALL_UNITS: Array<{ value: MeasureUnit; label: string }> = [
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'paquete', label: 'paquete' },
  { value: 'caja', label: 'caja' },
  { value: 'saco', label: 'saco' },
  { value: 'L', label: 'L' },
  { value: 'ml', label: 'ml' },
  { value: 'und', label: 'und' },
];

const SUGGESTED_INGREDIENT_NAMES = [
  'Harina',
  'Mantequilla',
  'Levadura',
  'Azúcar',
  'Sal',
  'Queso',
  'Huevos',
  'Aceite',
  'Leche',
  'Bocadillo de guayaba',
  'Salvado de trigo',
  'Agua',
];

const QUICK_ADD_INGREDIENTS: Array<{ name: string; defaultUnit: MeasureUnit }> = [
  { name: 'Azúcar', defaultUnit: 'g' },
  { name: 'Sal', defaultUnit: 'g' },
  { name: 'Queso', defaultUnit: 'g' },
  { name: 'Huevos', defaultUnit: 'und' },
  { name: 'Aceite', defaultUnit: 'ml' },
  { name: 'Agua', defaultUnit: 'ml' },
];

function parseNum(val: string): number {
  const n = parseFloat(val.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function fmtInput(n: number, decimals: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n.toFixed(decimals);
}

function getPriceUnitOptions(qtyUnit: MeasureUnit): MeasureUnit[] {
  const group = getUnitGroup(qtyUnit);
  if (group === 'weight') return ['kg', 'g', 'saco', 'paquete', 'caja'];
  if (group === 'volume') return ['L', 'ml'];
  return ['und'];
}

interface ItemDraftState {
  rowKey: string;
  ingredientName: string;
  quantity: string;
  unit: MeasureUnit;
  priceMode: FormulaPriceMode;
  priceUnit: MeasureUnit;
  packKg: string;
  priceUsd: string;
  priceBs: string;
  lastEdited?: 'bs' | 'usd';
  supplyItemId?: string;
  manualPrice?: boolean;
}

function applySupplyToDraft(
  draft: ItemDraftState,
  supply: SupplyCatalogItem,
  rate: number,
  overwriteName = false
): ItemDraftState {
  const usdPerKg = getSupplyUsdPerKg(supply);
  return {
    ...draft,
    ingredientName: overwriteName || !draft.ingredientName.trim() ? supply.name : draft.ingredientName,
    supplyItemId: supply.id,
    manualPrice: false,
    priceMode: 'per_unit',
    priceUnit: 'kg',
    priceUsd: usdPerKg > 0 ? formatInputUsd(usdPerKg, 2, 6) : '',
    priceBs: usdPerKg > 0 ? fmtInput(usdPerKg * rate, 2) : '',
    lastEdited: 'usd',
  };
}

function makeEmptyItemDraft(
  presetName = '',
  presetUnit: MeasureUnit = 'kg',
  supplyCatalog: SupplyCatalogItem[] = [],
  rate = 940.77
): ItemDraftState {
  const validPriceUnits = getPriceUnitOptions(presetUnit);
  const base: ItemDraftState = {
    rowKey: generateId('row'),
    ingredientName: presetName,
    quantity: '',
    unit: presetUnit,
    priceMode: 'flat',
    priceUnit: validPriceUnits[0],
    packKg: isBulkWeightUnit(presetUnit) ? String(getBulkWeightDefaultKg(presetUnit)) : '45',
    priceUsd: '',
    priceBs: '',
    lastEdited: 'usd',
    supplyItemId: undefined,
    manualPrice: false,
  };
  if (presetName.trim()) {
    const matched = resolveSupplyForFormulaItem(
      { ingredientName: presetName, unit: presetUnit },
      supplyCatalog
    );
    if (matched) {
      return applySupplyToDraft(base, matched, rate);
    }
  }
  return base;
}

function makeStarterIngredientRows(
  supplyCatalog: SupplyCatalogItem[] = [],
  rate = 940.77
): ItemDraftState[] {
  return [
    makeEmptyItemDraft('Harina', 'kg', supplyCatalog, rate),
    makeEmptyItemDraft('Mantequilla', 'g', supplyCatalog, rate),
    makeEmptyItemDraft('Levadura', 'g', supplyCatalog, rate),
  ];
}

function itemToDraft(
  item: RecipeFormulaItem,
  rate: number,
  supplyCatalog: SupplyCatalogItem[] = []
): ItemDraftState {
  const { effectiveItem, linkedSupply } = resolveFormulaItemView(item, supplyCatalog);
  return {
    rowKey: effectiveItem.id,
    ingredientName: effectiveItem.ingredientName,
    quantity: String(effectiveItem.quantity),
    unit: effectiveItem.unit,
    priceMode: effectiveItem.priceMode,
    priceUnit: effectiveItem.priceUnit,
    packKg: String(
      effectiveItem.packKg && effectiveItem.packKg > 0
        ? effectiveItem.packKg
        : isBulkWeightUnit(effectiveItem.priceUnit)
        ? getBulkWeightDefaultKg(effectiveItem.priceUnit)
        : isBulkWeightUnit(effectiveItem.unit)
        ? getBulkWeightDefaultKg(effectiveItem.unit)
        : 45
    ),
    priceUsd:
      effectiveItem.unitPriceUsd > 0
        ? formatInputUsd(effectiveItem.unitPriceUsd, 2, 6)
        : '',
    priceBs:
      effectiveItem.unitPriceUsd > 0
        ? fmtInput(effectiveItem.unitPriceUsd * rate, 2)
        : '',
    lastEdited: 'usd',
    supplyItemId: linkedSupply?.id,
    manualPrice: Boolean(item.manualPrice),
  };
}

export const RecipeFormulasSection: React.FC = () => {
  const {
    state,
    formatDualMoney,
    addRecipeFormula,
    updateRecipeFormula,
    deleteRecipeFormula,
    pushToast,
  } = useBakery();

  const formulas = state.recipeFormulas || [];
  const supplyCatalog = state.supplyCatalog || [];
  const rate = Math.max(0.01, state.settings.exchangeRate || 940.77);
  const sym = state.settings.currencySymbol || '$';
  const bsSym = state.settings.secondarySymbol || 'Bs.';

  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  // Create / Edit formula modal (includes full editable ingredients list)
  const [formulaModalOpen, setFormulaModalOpen] = useState(false);
  const [editingFormula, setEditingFormula] = useState<RecipeFormula | null>(null);
  const [linkedProductId, setLinkedProductId] = useState<string>('');
  const [formulaName, setFormulaName] = useState('');
  const [yieldCount, setYieldCount] = useState('20');
  const [yieldLabel, setYieldLabel] = useState('panes');
  const [operationPct, setOperationPct] = useState('0');
  const [formulaNotes, setFormulaNotes] = useState('');
  const [modalRows, setModalRows] = useState<ItemDraftState[]>(() =>
    makeStarterIngredientRows()
  );

  // Delete formula confirmation
  const [deleteTarget, setDeleteTarget] = useState<RecipeFormula | null>(null);

  // Per-formula inline "Add ingredient" bar
  const [addingToFormulaId, setAddingToFormulaId] = useState<string | null>(null);
  const [addDraft, setAddDraft] = useState<ItemDraftState>(() =>
    makeEmptyItemDraft('', 'kg')
  );

  // Per-item inline edit
  const [editingItemKey, setEditingItemKey] = useState<{
    formulaId: string;
    itemId: string;
  } | null>(null);
  const [editDraft, setEditDraft] = useState<ItemDraftState>(() =>
    makeEmptyItemDraft('', 'kg')
  );

  // Known ingredient price memory across saved formulas
  const knownIngredients = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        priceMode: FormulaPriceMode;
        priceUnit: MeasureUnit;
        unitPriceUsd: number;
        packKg?: number;
      }
    >();
    for (const f of formulas) {
      for (const it of f.items) {
        if (it.unitPriceUsd > 0) {
          const key = it.ingredientName.trim().toLowerCase();
          if (key && !map.has(key)) {
            map.set(key, {
              name: it.ingredientName.trim(),
              priceMode: it.priceMode,
              priceUnit: it.priceUnit,
              unitPriceUsd: it.unitPriceUsd,
              packKg: it.packKg,
            });
          }
        }
      }
    }
    return map;
  }, [formulas]);

  const ingredientSuggestions = useMemo(() => {
    const set = new Set<string>(SUGGESTED_INGREDIENT_NAMES);
    for (const s of supplyCatalog) {
      if (s.name.trim()) set.add(s.name.trim());
    }
    for (const f of formulas) {
      for (const it of f.items) {
        if (it.ingredientName.trim()) set.add(it.ingredientName.trim());
      }
    }
    for (const ing of state.ingredients) {
      if (ing.name.trim()) set.add(ing.name.trim());
    }
    return Array.from(set);
  }, [formulas, state.ingredients, supplyCatalog]);

  const breadsWithoutFormula = useMemo(() => {
    const usedIds = new Set(
      formulas
        .map((f) => f.productId)
        .filter((pid): pid is string => Boolean(pid) && pid !== '__unlinked__')
    );
    const usedNames = new Set(
      formulas
        .filter((f) => f.productId !== '__unlinked__')
        .map((f) => f.name.trim().toLowerCase())
    );
    return state.products.filter(
      (p) => !usedIds.has(p.id) && !usedNames.has(p.name.trim().toLowerCase())
    );
  }, [formulas, state.products]);

  const filteredFormulas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return formulas;
    return formulas.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.notes && f.notes.toLowerCase().includes(q)) ||
        f.items.some((it) => it.ingredientName.toLowerCase().includes(q))
    );
  }, [formulas, search]);

  function applyFieldChange(
    draft: ItemDraftState,
    field: keyof ItemDraftState,
    value: string
  ): ItemDraftState {
    if (field === 'supplyItemId') {
      if (!value) {
        return {
          ...draft,
          supplyItemId: undefined,
          manualPrice: true,
        };
      }
      const selected = supplyCatalog.find((s) => s.id === value);
      if (selected) {
        const weightSafeUnit =
          getUnitGroup(draft.unit) === 'weight' ? draft.unit : ('g' as MeasureUnit);
        return applySupplyToDraft(
          { ...draft, unit: weightSafeUnit },
          selected,
          rate,
          true
        );
      }
      return draft;
    }

    if (field === 'ingredientName') {
      const next: ItemDraftState = { ...draft, ingredientName: value };
      if (!draft.manualPrice && getUnitGroup(draft.unit) === 'weight') {
        const matchedSupply = supplyCatalog.find(
          (s) => s.name.trim().toLowerCase() === value.trim().toLowerCase()
        );
        if (matchedSupply) {
          return applySupplyToDraft(next, matchedSupply, rate, false);
        }
        if (draft.supplyItemId) {
          next.supplyItemId = undefined;
        }
      }
      const known = knownIngredients.get(value.trim().toLowerCase());
      if (known && !draft.priceUsd && !draft.priceBs && known.priceMode === 'per_unit') {
        next.priceMode = 'per_unit';
        next.priceUnit = known.priceUnit;
        if (known.packKg) next.packKg = String(known.packKg);
        next.priceUsd = formatInputUsd(known.unitPriceUsd, 2, 6);
        next.priceBs = fmtInput(known.unitPriceUsd * rate, 2);
        next.lastEdited = 'usd';
      }
      return next;
    }

    if (field === 'unit') {
      const newUnit = value as MeasureUnit;
      const validPriceUnits = getPriceUnitOptions(newUnit);
      const nextPriceUnit = validPriceUnits.includes(draft.priceUnit)
        ? draft.priceUnit
        : validPriceUnits[0];
      const nextPackKg = isBulkWeightUnit(newUnit)
        ? String(getBulkWeightDefaultKg(newUnit))
        : isBulkWeightUnit(nextPriceUnit)
        ? String(getBulkWeightDefaultKg(nextPriceUnit))
        : draft.packKg;
      const next: ItemDraftState = {
        ...draft,
        unit: newUnit,
        priceUnit: nextPriceUnit,
        packKg: nextPackKg,
      };
      if (getUnitGroup(newUnit) !== 'weight') {
        next.supplyItemId = undefined;
      } else if (!next.manualPrice && next.ingredientName.trim()) {
        const matchedSupply = supplyCatalog.find(
          (s) => s.name.trim().toLowerCase() === next.ingredientName.trim().toLowerCase()
        );
        if (matchedSupply) {
          return applySupplyToDraft(next, matchedSupply, rate, false);
        }
      }
      return next;
    }

    if (field === 'priceUnit') {
      const newPriceUnit = value as MeasureUnit;
      const nextPackKg = isBulkWeightUnit(newPriceUnit)
        ? String(getBulkWeightDefaultKg(newPriceUnit))
        : draft.packKg;
      return {
        ...draft,
        priceUnit: newPriceUnit,
        packKg: nextPackKg,
        supplyItemId: newPriceUnit === 'kg' ? draft.supplyItemId : undefined,
        manualPrice: newPriceUnit !== 'kg' ? true : draft.manualPrice,
      };
    }

    if (field === 'priceMode') {
      const mode = value as FormulaPriceMode;
      return {
        ...draft,
        priceMode: mode,
        supplyItemId: mode === 'flat' ? undefined : draft.supplyItemId,
        manualPrice: mode === 'flat' ? true : draft.manualPrice,
      };
    }

    if (field === 'priceBs') {
      const num = parseNum(value);
      return {
        ...draft,
        priceBs: value,
        lastEdited: 'bs',
        supplyItemId: undefined,
        manualPrice: true,
        priceUsd: Number.isFinite(num) && num >= 0 ? formatInputUsd(num / rate, 2, 6) : '',
      };
    }

    if (field === 'priceUsd') {
      const num = parseNum(value);
      return {
        ...draft,
        priceUsd: value,
        lastEdited: 'usd',
        supplyItemId: undefined,
        manualPrice: true,
        priceBs: Number.isFinite(num) && num >= 0 ? fmtInput(num * rate, 2) : '',
      };
    }

    return { ...draft, [field]: value } as ItemDraftState;
  }

  function buildItemFromDraft(
    draft: ItemDraftState,
    existingId?: string
  ): RecipeFormulaItem | null {
    const cleanName = draft.ingredientName.trim();
    const qty = parseNum(draft.quantity);
    if (!cleanName || !Number.isFinite(qty) || qty <= 0) return null;

    const linkedSupply =
      !draft.manualPrice && getUnitGroup(draft.unit) === 'weight'
        ? draft.supplyItemId
          ? supplyCatalog.find((s) => s.id === draft.supplyItemId)
          : supplyCatalog.find((s) => s.name.trim().toLowerCase() === cleanName.toLowerCase())
        : undefined;

    if (linkedSupply) {
      return {
        id: existingId || generateId('fitm'),
        ingredientName: cleanName,
        quantity: qty,
        unit: draft.unit,
        priceMode: 'per_unit',
        priceUnit: 'kg',
        unitPriceUsd: getSupplyUsdPerKg(linkedSupply),
        supplyItemId: linkedSupply.id,
        manualPrice: false,
      };
    }

    const pUsd = parseNum(draft.priceUsd);
    const pBs = parseNum(draft.priceBs);
    const unitPriceUsd =
      draft.lastEdited === 'bs' && Number.isFinite(pBs) && pBs >= 0
        ? pBs / rate
        : Number.isFinite(pUsd) && pUsd >= 0
        ? pUsd
        : Number.isFinite(pBs) && pBs >= 0
        ? pBs / rate
        : 0;

    const needsBulk =
      draft.priceMode === 'per_unit' &&
      (isBulkWeightUnit(draft.unit) || isBulkWeightUnit(draft.priceUnit));
    const parsedPackKg = parseNum(draft.packKg);
    const packKg = needsBulk
      ? Number.isFinite(parsedPackKg) && parsedPackKg > 0
        ? parsedPackKg
        : isBulkWeightUnit(draft.priceUnit)
        ? getBulkWeightDefaultKg(draft.priceUnit)
        : getBulkWeightDefaultKg(draft.unit)
      : undefined;

    return {
      id: existingId || generateId('fitm'),
      ingredientName: cleanName,
      quantity: qty,
      unit: draft.unit,
      priceMode: draft.priceMode,
      priceUnit: draft.priceUnit,
      ...(packKg ? { packKg } : {}),
      unitPriceUsd,
      ...(draft.manualPrice ? { manualPrice: true } : {}),
    };
  }

  function previewDraftCostUsd(draft: ItemDraftState): number {
    const qty = parseNum(draft.quantity);
    const linkedSupply =
      !draft.manualPrice && getUnitGroup(draft.unit) === 'weight'
        ? draft.supplyItemId
          ? supplyCatalog.find((s) => s.id === draft.supplyItemId)
          : supplyCatalog.find(
              (s) => s.name.trim().toLowerCase() === draft.ingredientName.trim().toLowerCase()
            )
        : undefined;
    if (linkedSupply) {
      return computeFormulaItemCostUsd(
        {
          id: 'preview',
          ingredientName: draft.ingredientName,
          quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
          unit: draft.unit,
          priceMode: 'per_unit',
          priceUnit: 'kg',
          unitPriceUsd: getSupplyUsdPerKg(linkedSupply),
          supplyItemId: linkedSupply.id,
        },
        supplyCatalog
      );
    }

    const pUsd = parseNum(draft.priceUsd);
    const pBs = parseNum(draft.priceBs);
    const priceUsd =
      draft.lastEdited === 'bs' && Number.isFinite(pBs) && pBs >= 0
        ? pBs / rate
        : Number.isFinite(pUsd) && pUsd >= 0
        ? pUsd
        : Number.isFinite(pBs) && pBs >= 0
        ? pBs / rate
        : 0;
    const parsedPackKg = parseNum(draft.packKg);
    return computeFormulaItemCostUsd({
      id: 'preview',
      ingredientName: draft.ingredientName,
      quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
      unit: draft.unit,
      priceMode: draft.priceMode,
      priceUnit: draft.priceUnit,
      packKg: Number.isFinite(parsedPackKg) && parsedPackKg > 0 ? parsedPackKg : undefined,
      unitPriceUsd: priceUsd,
      manualPrice: true,
    });
  }

  function openCreateModal(presetProductId?: string) {
    setEditingFormula(null);
    if (presetProductId) {
      const prod = state.products.find((p) => p.id === presetProductId);
      setLinkedProductId(presetProductId);
      setFormulaName(prod?.name || '');
      setYieldCount(String(prod?.yieldUnits || 20));
      setYieldLabel(prod && (prod.packSize || 1) > 1 ? 'paquetes' : 'panes');
    } else {
      setLinkedProductId('');
      setFormulaName('');
      setYieldCount('20');
      setYieldLabel('panes');
    }
    setOperationPct('0');
    setFormulaNotes('');
    setModalRows(makeStarterIngredientRows(supplyCatalog, rate));
    setFormulaModalOpen(true);
  }

  function openEditModal(formula: RecipeFormula) {
    setEditingFormula(formula);
    setLinkedProductId(
      formula.productId && formula.productId !== '__unlinked__' ? formula.productId : ''
    );
    setFormulaName(formula.name);
    setYieldCount(String(formula.yieldCount || 0));
    setYieldLabel(formula.yieldLabel || 'panes');
    setOperationPct(
      typeof formula.operationPct === 'number' && Number.isFinite(formula.operationPct)
        ? String(formula.operationPct)
        : '0'
    );
    setFormulaNotes(formula.notes || '');
    setModalRows(
      formula.items.length > 0
        ? formula.items.map((it) => itemToDraft(it, rate, supplyCatalog))
        : makeStarterIngredientRows(supplyCatalog, rate)
    );
    setFormulaModalOpen(true);
  }

  function handleSelectLinkedProduct(pid: string) {
    setLinkedProductId(pid);
    if (!pid) return;
    const prod = state.products.find((p) => p.id === pid);
    if (prod) {
      if (!editingFormula) {
        setFormulaName(prod.name);
        setYieldCount(String(prod.yieldUnits || 20));
        setYieldLabel((prod.packSize || 1) > 1 ? 'paquetes' : 'panes');
      } else if (!formulaName.trim()) {
        setFormulaName(prod.name);
      }
    }
  }

  function updateModalRow(rowKey: string, field: keyof ItemDraftState, value: string) {
    setModalRows((prev) =>
      prev.map((row) => (row.rowKey === rowKey ? applyFieldChange(row, field, value) : row))
    );
  }

  function addModalRow(presetName = '', presetUnit: MeasureUnit = 'g') {
    setModalRows((prev) => [
      ...prev,
      makeEmptyItemDraft(presetName, presetUnit, supplyCatalog, rate),
    ]);
  }

  function removeModalRow(rowKey: string) {
    setModalRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
  }

  const modalTotals = useMemo(() => {
    let insumosUsd = 0;
    let validCount = 0;
    for (const row of modalRows) {
      const qty = parseNum(row.quantity);
      if (row.ingredientName.trim() && Number.isFinite(qty) && qty > 0) {
        validCount += 1;
        insumosUsd += previewDraftCostUsd(row);
      }
    }
    const parsedOp = parseNum(operationPct);
    const opPctSafe = Number.isFinite(parsedOp) && parsedOp > 0 ? parsedOp : 0;
    const opUsd = insumosUsd * (opPctSafe / 100);
    const totalUsd = insumosUsd + opUsd;
    const parsedYield = parseInt(yieldCount, 10);
    const safeYield = Number.isFinite(parsedYield) && parsedYield > 0 ? parsedYield : 0;
    const perUnitUsd = safeYield > 0 ? totalUsd / safeYield : undefined;
    return { insumosUsd, opPctSafe, opUsd, totalUsd, perUnitUsd, validCount };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalRows, operationPct, rate, yieldCount]);

  function handleSaveFormulaModal(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = formulaName.trim();
    if (!cleanName) return;

    // Validate rows that have a quantity or price without a name, or name with amount but no qty
    const builtItems: RecipeFormulaItem[] = [];
    for (const row of modalRows) {
      const hasName = Boolean(row.ingredientName.trim());
      const qty = parseNum(row.quantity);
      const hasQty = Number.isFinite(qty) && qty > 0;
      const pUsd = parseNum(row.priceUsd);
      const pBs = parseNum(row.priceBs);
      const hasPrice =
        (Number.isFinite(pUsd) && pUsd > 0) || (Number.isFinite(pBs) && pBs > 0);

      if (!hasQty && !hasPrice) {
        // Starter or blank row left untouched -> skip cleanly
        continue;
      }
      if (!hasName) {
        pushToast('Coloca el nombre del insumo en todas las filas con cantidad o monto.', 'warning');
        return;
      }
      if (!hasQty) {
        pushToast(`Ingresa la cantidad para "${row.ingredientName.trim()}".`, 'warning');
        return;
      }
      const built = buildItemFromDraft(
        row,
        row.rowKey.startsWith('fitm-') ? row.rowKey : undefined
      );
      if (built) builtItems.push(built);
    }

    const parsedYield = parseInt(yieldCount, 10);
    const safeYield = Number.isFinite(parsedYield) && parsedYield >= 0 ? parsedYield : 0;
    const parsedOp = parseNum(operationPct);
    const safeOpPct = Number.isFinite(parsedOp) && parsedOp >= 0 ? parsedOp : 0;

    if (editingFormula) {
      updateRecipeFormula(editingFormula.id, {
        productId:
          linkedProductId ||
          (editingFormula.productId === '__unlinked__' ? '__unlinked__' : undefined),
        name: cleanName,
        yieldCount: safeYield,
        yieldLabel: yieldLabel.trim() || 'panes',
        operationPct: safeOpPct,
        notes: formulaNotes.trim() || undefined,
        items: builtItems,
      });
      pushToast(`Receta "${cleanName}" actualizada.`, 'success');
    } else {
      addRecipeFormula({
        productId: linkedProductId || undefined,
        name: cleanName,
        yieldCount: safeYield,
        yieldLabel: yieldLabel.trim() || 'panes',
        operationPct: safeOpPct,
        notes: formulaNotes.trim() || undefined,
        items: builtItems,
      });
    }
    setFormulaModalOpen(false);
  }

  function updateSingleDraft(
    setDraft: React.Dispatch<React.SetStateAction<ItemDraftState>>,
    field: keyof ItemDraftState,
    value: string
  ) {
    setDraft((prev) => applyFieldChange(prev, field, value));
  }

  function handleAddItem(formula: RecipeFormula, e: React.FormEvent) {
    e.preventDefault();
    const item = buildItemFromDraft(addDraft);
    if (!item) {
      pushToast('Ingresa el nombre del insumo y una cantidad mayor a 0.', 'warning');
      return;
    }
    updateRecipeFormula(formula.id, {
      items: [...formula.items, item],
    });
    setAddDraft(makeEmptyItemDraft('', 'kg'));
    pushToast(`${item.ingredientName} agregado a ${formula.name}.`, 'success');
  }

  function handleSaveEditedItem(formula: RecipeFormula, itemId: string) {
    const updatedItem = buildItemFromDraft(editDraft, itemId);
    if (!updatedItem) {
      pushToast('Ingresa un nombre válido y una cantidad mayor a 0.', 'warning');
      return;
    }
    updateRecipeFormula(formula.id, {
      items: formula.items.map((it) => (it.id === itemId ? updatedItem : it)),
    });
    setEditingItemKey(null);
    pushToast('Ingrediente actualizado.', 'success');
  }

  function handleDeleteItem(formula: RecipeFormula, itemId: string) {
    updateRecipeFormula(formula.id, {
      items: formula.items.filter((it) => it.id !== itemId),
    });
  }

  function renderDraftEditor(
    draft: ItemDraftState,
    setDraft: React.Dispatch<React.SetStateAction<ItemDraftState>>,
    onSubmit: (e: React.FormEvent) => void,
    onCancel: () => void,
    submitLabel: string
  ) {
    const priceUnits = getPriceUnitOptions(draft.unit);
    const showBulkKg =
      draft.priceMode === 'per_unit' &&
      (isBulkWeightUnit(draft.unit) || isBulkWeightUnit(draft.priceUnit));
    const previewUsd = previewDraftCostUsd(draft);
    const previewDual = formatDualMoney(previewUsd);

    return (
      <form
        onSubmit={onSubmit}
        className="bg-stone-50 border border-[#E6E4DF] rounded-xl p-3.5 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          {/* Insumo */}
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Insumo / ingrediente *
            </label>
            <input
              type="text"
              required
              list="recipe-formula-ingredients-list"
              value={draft.ingredientName}
              onChange={(e) => updateSingleDraft(setDraft, 'ingredientName', e.target.value)}
              placeholder="Ej. Harina, Mantequilla..."
              className="w-full px-3 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
            />
          </div>

          {/* Cantidad */}
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Cantidad *
            </label>
            <div className="flex gap-1.5">
              <input
                type="number"
                required
                min="0.001"
                step="any"
                value={draft.quantity}
                onChange={(e) => updateSingleDraft(setDraft, 'quantity', e.target.value)}
                placeholder="0"
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
              />
              <select
                value={draft.unit}
                onChange={(e) => updateSingleDraft(setDraft, 'unit', e.target.value)}
                className="px-2 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
              >
                {ALL_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Monto en $ */}
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              {draft.priceMode === 'flat'
                ? `Monto (${sym})`
                : `Precio x ${getShortUnitLabel(draft.priceUnit)} (${sym})`}
            </label>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                {sym}
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={draft.priceUsd}
                onChange={(e) => updateSingleDraft(setDraft, 'priceUsd', e.target.value)}
                placeholder="0.00"
                className="w-full pl-6 pr-2 py-2 text-xs font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          {/* Monto en Bs. */}
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              {draft.priceMode === 'flat'
                ? `Monto (${bsSym})`
                : `Precio x ${getShortUnitLabel(draft.priceUnit)} (${bsSym})`}
            </label>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                {bsSym}
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={draft.priceBs}
                onChange={(e) => updateSingleDraft(setDraft, 'priceBs', e.target.value)}
                placeholder="0.00"
                className="w-full pl-9 pr-2.5 py-2 text-xs font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {supplyCatalog.length > 0 && (
              <select
                value={draft.supplyItemId || ''}
                onChange={(e) => updateSingleDraft(setDraft, 'supplyItemId', e.target.value)}
                aria-label="Vincular con Materia prima"
                className={`px-2.5 py-1.5 text-[11px] rounded-lg border outline-none ${
                  draft.supplyItemId
                    ? 'bg-amber-50 border-amber-300 text-amber-950 font-medium'
                    : 'bg-white border-[#D6D3CD] text-stone-700'
                }`}
              >
                <option value="">Precio manual</option>
                {supplyCatalog.map((s) => (
                  <option key={s.id} value={s.id}>
                    Materia prima: {s.name} ({formatUnitCostMoney(getSupplyUsdPerKg(s) * rate, bsSym)}/kg)
                  </option>
                ))}
              </select>
            )}

            <select
              value={draft.priceMode}
              onChange={(e) => updateSingleDraft(setDraft, 'priceMode', e.target.value)}
              className="px-2.5 py-1.5 text-[11px] bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
            >
              <option value="flat">Monto directo en receta</option>
              <option value="per_unit">Calcular por precio unitario</option>
            </select>

            {draft.priceMode === 'per_unit' && (
              <select
                value={draft.priceUnit}
                onChange={(e) => updateSingleDraft(setDraft, 'priceUnit', e.target.value)}
                className="px-2.5 py-1.5 text-[11px] bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
              >
                {priceUnits.map((u) => (
                  <option key={u} value={u}>
                    Precio x {u}
                  </option>
                ))}
              </select>
            )}

            {showBulkKg && (
              <label className="inline-flex items-center gap-1 text-[11px] text-stone-600">
                <span>Kg:</span>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={draft.packKg}
                  onChange={(e) => updateSingleDraft(setDraft, 'packKg', e.target.value)}
                  className="w-14 px-2 py-1 text-[11px] font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-md outline-none"
                />
              </label>
            )}

            {draft.priceMode === 'per_unit' && (
              <span className="text-[11px] font-mono text-stone-600 tabular-nums">
                Subtotal: {previewDual.primary} ({previewDual.secondary})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-[#E6E4DF] hover:bg-stone-100 rounded-lg whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              {submitLabel}
            </button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <datalist id="recipe-formula-ingredients-list">
        {ingredientSuggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Top info bar & actions */}
      <div className="bg-white border border-[#E6E4DF] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-stone-900">
            Recetario e insumos (sección independiente)
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Anota los ingredientes, cantidades y montos en {sym} o {bsSym} de cada receta por separado. No cambia precios de venta, precio base ni cifras de producción o caja.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Nueva receta de insumos
        </button>
      </div>

      {/* Search + quick bread presets */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative md:w-80">
          <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar receta o insumo..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
          />
        </div>

        {breadsWithoutFormula.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            <span className="text-[11px] text-stone-500 whitespace-nowrap shrink-0">
              Cargar ingredientes para:
            </span>
            {breadsWithoutFormula.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openCreateModal(p.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200/80 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="h-3 w-3" />
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Empty state */}
      {formulas.length === 0 ? (
        <div className="bg-white border border-[#E6E4DF] rounded-xl p-8 sm:p-10 text-center space-y-4">
          <div className="max-w-md mx-auto space-y-1.5">
            <h4 className="font-display text-lg font-semibold text-stone-900">
              Aún no has cargado fórmulas de insumos
            </h4>
            <p className="text-xs text-stone-500 leading-relaxed">
              Crea tu primera receta para colocar harina, mantequilla, levadura o cualquier ingrediente con su cantidad y su monto en dólares o bolívares. Tus precios actuales en la app permanecen intactos.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Crear primera receta
            </button>
          </div>
        </div>
      ) : filteredFormulas.length === 0 ? (
        <div className="bg-white border border-[#E6E4DF] rounded-xl p-8 text-center text-sm text-stone-500">
          No se encontraron recetas o insumos con "{search}".
        </div>
      ) : (
        <div className="space-y-2">
          {filteredFormulas.map((formula) => {
            const isExpanded = Boolean(expandedIds[formula.id]);
            const { insumosUsd, opPct, opUsd, totalUsd, perUnitUsd } =
              computeFormulaCostSummary(formula, supplyCatalog);
            const linkedProduct =
              formula.productId === '__unlinked__'
                ? undefined
                : formula.productId
                ? state.products.find((p) => p.id === formula.productId)
                : state.products.find(
                    (p) =>
                      p.name.trim().toLowerCase() === formula.name.trim().toLowerCase()
                  );

            const insumosDual = formatDualMoney(insumosUsd);
            const opDual = formatDualMoney(opUsd);
            const totalDual = formatDualMoney(totalUsd);
            const perUnitDual =
              perUnitUsd !== undefined ? formatDualMoney(perUnitUsd) : null;
            const isAddingHere = addingToFormulaId === formula.id;

            return (
              <article
                key={formula.id}
                className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden transition-colors hover:border-stone-300"
              >
                {/* Compact Product Trigger (Click to reveal full recipe details) */}
                <button
                  type="button"
                  onClick={() => toggleExpanded(formula.id)}
                  aria-expanded={isExpanded}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 transition-colors"
                >
                  <span className="font-display text-base font-semibold text-stone-900 truncate">
                    {formula.name}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-stone-600" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-stone-400" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div className="border-t border-[#ECEAE4]">
                    {/* Expanded Formula Metadata & Actions */}
                    <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEAE4] bg-stone-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                          <span>{formula.items.length} ingredientes</span>
                          {formula.yieldCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Rinde {formula.yieldCount} {formula.yieldLabel || 'panes'}
                              </span>
                            </>
                          )}
                        </div>
                        {formula.notes && (
                          <p className="text-xs text-stone-500 mt-0.5">{formula.notes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (isAddingHere) {
                              setAddingToFormulaId(null);
                            } else {
                              setEditingItemKey(null);
                              setAddingToFormulaId(formula.id);
                              setAddDraft(makeEmptyItemDraft('', 'kg', supplyCatalog, rate));
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Agregar insumo
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(formula)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-[#E6E4DF] hover:bg-stone-100 rounded-lg whitespace-nowrap"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar receta
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(formula)}
                          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700"
                          aria-label={`Eliminar receta ${formula.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                {/* Inline Add Ingredient Form */}
                {isAddingHere && (
                  <div className="p-4 sm:p-5 border-b border-[#ECEAE4] bg-stone-50/40">
                    <p className="text-xs font-semibold text-stone-800 mb-2.5">
                      Nuevo insumo para {formula.name}
                    </p>
                    {renderDraftEditor(
                      addDraft,
                      setAddDraft,
                      (e) => handleAddItem(formula, e),
                      () => setAddingToFormulaId(null),
                      'Agregar a la receta'
                    )}
                  </div>
                )}

                {/* Ingredients list */}
                {formula.items.length === 0 ? (
                  <div className="p-6 text-center text-xs text-stone-500">
                    Esta receta aún no tiene ingredientes cargados. Pulsa{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAddingToFormulaId(formula.id);
                        setAddDraft(makeEmptyItemDraft('', 'kg', supplyCatalog, rate));
                      }}
                      className="font-semibold text-amber-800 underline underline-offset-2"
                    >
                      Agregar insumo
                    </button>{' '}
                    o{' '}
                    <button
                      type="button"
                      onClick={() => openEditModal(formula)}
                      className="font-semibold text-stone-800 underline underline-offset-2"
                    >
                      Editar receta
                    </button>
                    .
                  </div>
                ) : (
                  <>
                    {/* Mobile rows */}
                    <ul className="md:hidden divide-y divide-[#F0EEE9]">
                      {formula.items.map((item) => {
                        const isEditingRow =
                          editingItemKey?.formulaId === formula.id &&
                          editingItemKey?.itemId === item.id;
                        if (isEditingRow) {
                          return (
                            <li key={item.id} className="p-3.5">
                              {renderDraftEditor(
                                editDraft,
                                setEditDraft,
                                (e) => {
                                  e.preventDefault();
                                  handleSaveEditedItem(formula, item.id);
                                },
                                () => setEditingItemKey(null),
                                'Guardar cambios'
                              )}
                            </li>
                          );
                        }

                        const { effectiveItem, linkedSupply } = resolveFormulaItemView(
                          item,
                          supplyCatalog
                        );
                        const unitPriceDual = formatDualMoney(effectiveItem.unitPriceUsd);
                        const itemCostUsd = computeFormulaItemCostUsd(item, supplyCatalog);
                        const itemCostDual = formatDualMoney(itemCostUsd);
                        const priceBasisLabel =
                          effectiveItem.priceMode === 'per_unit'
                            ? `x ${getShortUnitLabel(effectiveItem.priceUnit)}${
                                isBulkWeightUnit(effectiveItem.priceUnit) && effectiveItem.packKg
                                  ? ` (${formatQty(effectiveItem.packKg)} kg)`
                                  : ''
                              }${linkedSupply ? ' · Materia prima' : ''}`
                            : 'monto fijo';

                        return (
                          <li key={item.id} className="p-4 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-medium text-stone-900">
                                  {item.ingredientName}
                                </p>
                                <p className="text-xs font-mono text-stone-500 tabular-nums mt-0.5">
                                  Cantidad: {formatQty(item.quantity)}{' '}
                                  {getShortUnitLabel(item.unit)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddingToFormulaId(null);
                                    setEditingItemKey({ formulaId: formula.id, itemId: item.id });
                                    setEditDraft(itemToDraft(item, rate, supplyCatalog));
                                  }}
                                  className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-md"
                                  aria-label="Editar ingrediente"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(formula, item.id)}
                                  className="p-1.5 text-stone-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                                  aria-label="Quitar ingrediente"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs bg-stone-50 border border-[#ECEAE4] rounded-lg p-2.5">
                              <div>
                                <p className="text-stone-500">Precio ({priceBasisLabel})</p>
                                <p className="font-mono font-medium text-stone-800 tabular-nums mt-0.5">
                                  {unitPriceDual.primary}
                                </p>
                                <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                                  {unitPriceDual.secondary}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="text-stone-500">Monto en receta</p>
                                <p className="font-mono font-semibold text-stone-900 tabular-nums mt-0.5">
                                  {itemCostDual.primary}
                                </p>
                                <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                                  {itemCostDual.secondary}
                                </p>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-stone-500 bg-stone-50/70 border-b border-[#E6E4DF]">
                            <th className="py-2.5 px-5 font-medium">Insumo</th>
                            <th className="py-2.5 px-3 font-medium text-right">Cantidad</th>
                            <th className="py-2.5 px-3 font-medium text-right">Precio ingresado</th>
                            <th className="py-2.5 px-3 font-medium text-right">Monto en receta</th>
                            <th className="py-2.5 px-5 font-medium text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EEE9]">
                          {formula.items.map((item) => {
                            const isEditingRow =
                              editingItemKey?.formulaId === formula.id &&
                              editingItemKey?.itemId === item.id;
                            if (isEditingRow) {
                              return (
                                <tr key={item.id}>
                                  <td colSpan={5} className="p-4">
                                    {renderDraftEditor(
                                      editDraft,
                                      setEditDraft,
                                      (e) => {
                                        e.preventDefault();
                                        handleSaveEditedItem(formula, item.id);
                                      },
                                      () => setEditingItemKey(null),
                                      'Guardar cambios'
                                    )}
                                  </td>
                                </tr>
                              );
                            }

                            const { effectiveItem, linkedSupply } = resolveFormulaItemView(
                              item,
                              supplyCatalog
                            );
                            const unitPriceDual = formatDualMoney(effectiveItem.unitPriceUsd);
                            const itemCostUsd = computeFormulaItemCostUsd(item, supplyCatalog);
                            const itemCostDual = formatDualMoney(itemCostUsd);
                            const priceBasisLabel =
                              effectiveItem.priceMode === 'per_unit'
                                ? `x ${getShortUnitLabel(effectiveItem.priceUnit)}${
                                    isBulkWeightUnit(effectiveItem.priceUnit) &&
                                    effectiveItem.packKg
                                      ? ` (${formatQty(effectiveItem.packKg)} kg)`
                                      : ''
                                  }${linkedSupply ? ' · Materia prima' : ''}`
                                : 'monto directo';

                            return (
                              <tr key={item.id} className="hover:bg-stone-50/60">
                                <td className="py-3 px-5 font-medium text-stone-900">
                                  {item.ingredientName}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-800 whitespace-nowrap">
                                  {formatQty(item.quantity)} {getShortUnitLabel(item.unit)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-700 whitespace-nowrap">
                                  <div>
                                    {unitPriceDual.primary}{' '}
                                    <span className="text-[11px] font-sans text-stone-500">
                                      ({priceBasisLabel})
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-stone-500">
                                    {unitPriceDual.secondary}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-stone-900 whitespace-nowrap">
                                  <div>{itemCostDual.primary}</div>
                                  <div className="text-[11px] font-normal text-stone-500">
                                    {itemCostDual.secondary}
                                  </div>
                                </td>
                                <td className="py-3 px-5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAddingToFormulaId(null);
                                        setEditingItemKey({
                                          formulaId: formula.id,
                                          itemId: item.id,
                                        });
                                        setEditDraft(itemToDraft(item, rate, supplyCatalog));
                                      }}
                                      className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-md"
                                      aria-label="Editar ingrediente"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteItem(formula, item.id)}
                                      className="p-1.5 text-stone-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                                      aria-label="Quitar ingrediente"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* Informative Summary Footer with Operation % (gas, luz, agua) */}
                <div className="px-4 sm:px-5 py-3.5 bg-stone-50 border-t border-[#ECEAE4] space-y-3 text-xs">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Operation percentage input (gas, luz, agua) */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-2 text-stone-700 font-medium">
                        <span>Operación (gas, luz, agua):</span>
                        <span className="relative inline-flex items-center">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={
                              typeof formula.operationPct === 'number' &&
                              Number.isFinite(formula.operationPct)
                                ? formula.operationPct
                                : 0
                            }
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              updateRecipeFormula(formula.id, {
                                operationPct:
                                  Number.isFinite(val) && val >= 0 ? val : 0,
                              });
                            }}
                            aria-label="Porcentaje de operación (gas, luz, agua)"
                            className="w-16 pl-2.5 pr-5 py-1 text-xs font-mono font-semibold tabular-nums text-right bg-white border border-[#D6D3CD] rounded-md focus:border-amber-700 outline-none"
                          />
                          <span className="absolute right-2 text-[11px] font-mono text-stone-500 pointer-events-none">
                            %
                          </span>
                        </span>
                      </label>
                      {opPct > 0 && (
                        <span className="font-mono text-stone-600 tabular-nums">
                          +{opDual.primary}{' '}
                          <span className="text-stone-500">({opDual.secondary})</span>
                        </span>
                      )}
                    </div>

                    {/* Totals & Price per package/unit */}
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <div>
                        <span className="text-stone-500 mr-1.5">Insumos:</span>
                        <span className="font-mono font-medium text-stone-800 tabular-nums">
                          {insumosDual.primary}
                        </span>{' '}
                        <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                          ({insumosDual.secondary})
                        </span>
                      </div>

                      {opPct > 0 && (
                        <div>
                          <span className="text-stone-600 font-medium mr-1.5">
                            Total c/ operación:
                          </span>
                          <span className="font-mono font-bold text-stone-900 tabular-nums">
                            {totalDual.primary}
                          </span>{' '}
                          <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                            ({totalDual.secondary})
                          </span>
                        </div>
                      )}

                      {perUnitDual && (
                        <div>
                          <span className="text-stone-600 font-medium mr-1.5">
                            Por {formula.yieldLabel ? formula.yieldLabel.replace(/s$/, '') : 'paquete'}:
                          </span>
                          <span className="font-mono text-sm font-bold text-amber-900 tabular-nums">
                            {perUnitDual.primary}
                          </span>{' '}
                          <span className="font-mono text-xs text-stone-600 tabular-nums">
                            ({perUnitDual.secondary})
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-[#ECEAE4]">
                    <label className="inline-flex flex-wrap items-center gap-2 text-[11px] text-stone-600">
                      <span className="font-medium text-stone-700">
                        Enlazar precio base en Precios y ganancias:
                      </span>
                      <select
                        value={linkedProduct ? linkedProduct.id : ''}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          updateRecipeFormula(formula.id, {
                            productId: nextId ? nextId : '__unlinked__',
                          });
                          if (nextId) {
                            const prod = state.products.find((p) => p.id === nextId);
                            pushToast(
                              `Precio base de "${prod?.name || 'producto'}" enlazado a esta receta.`,
                              'success'
                            );
                          }
                        }}
                        className={`px-2 py-1 text-[11px] rounded-md border outline-none ${
                          linkedProduct
                            ? 'bg-amber-50 border-amber-300 text-amber-950 font-medium'
                            : 'bg-white border-[#D6D3CD] text-stone-700'
                        }`}
                      >
                        <option value="">Sin enlazar (solo informativo)</option>
                        {state.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="text-[11px] text-stone-500">
                      {linkedProduct && perUnitUsd !== undefined && formula.items.length > 0
                        ? `Actualiza automáticamente el precio base de "${linkedProduct.name}"`
                        : 'Selecciona un producto para sincronizar su precio base'}
                    </p>
                  </div>
                </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Formula with inline multi-ingredient builder */}
      <Modal
        open={formulaModalOpen}
        title={editingFormula ? `Editar receta: ${editingFormula.name}` : 'Nueva receta de insumos'}
        subtitle="Selecciona o escribe la receta y agrega sus ingredientes con cantidades y montos en $ o Bs."
        onClose={() => setFormulaModalOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSaveFormulaModal} className="space-y-5">
          {/* Recipe basic info */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Seleccionar pan del catálogo (opcional)
              </label>
              <select
                value={linkedProductId}
                onChange={(e) => handleSelectLinkedProduct(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              >
                <option value="">Receta libre / personalizada</option>
                {state.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Nombre de la receta *
              </label>
              <input
                type="text"
                required
                value={formulaName}
                onChange={(e) => setFormulaName(e.target.value)}
                placeholder="Ej. Pan canilla"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Rinde
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={yieldCount}
                  onChange={(e) => setYieldCount(e.target.value)}
                  className="w-20 px-2.5 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                />
                <input
                  type="text"
                  value={yieldLabel}
                  onChange={(e) => setYieldLabel(e.target.value)}
                  placeholder="panes"
                  className="w-full px-2.5 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Ingredients Builder inside modal */}
          <div className="rounded-xl border border-[#E6E4DF] bg-stone-50/60 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-semibold text-stone-900">
                  Ingredientes de la receta
                </h4>
                <p className="text-[11px] text-stone-500">
                  Coloca cuántos kg, gramos o unidades lleva cada ingrediente y su monto en {sym} o {bsSym} (se convierten entre sí automáticamente).
                </p>
              </div>
              <button
                type="button"
                onClick={() => addModalRow('', 'g')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar ingrediente
              </button>
            </div>

            {/* Quick add chips for Materia prima + common ingredients */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-stone-500 mr-1">Agregar rápido:</span>
              {supplyCatalog.map((s) => (
                <button
                  key={`sup-${s.id}`}
                  type="button"
                  onClick={() => addModalRow(s.name, s.weightUnit)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-950 bg-amber-50 border border-amber-300/80 hover:bg-amber-100 rounded-md whitespace-nowrap"
                >
                  <Plus className="h-2.5 w-2.5" />
                  {s.name}
                </button>
              ))}
              {QUICK_ADD_INGREDIENTS.filter(
                (p) =>
                  !supplyCatalog.some(
                    (s) => s.name.trim().toLowerCase() === p.name.trim().toLowerCase()
                  )
              ).map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => addModalRow(preset.name, preset.defaultUnit)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-stone-700 bg-white border border-[#E6E4DF] hover:bg-amber-50 hover:border-amber-300 rounded-md whitespace-nowrap"
                >
                  <Plus className="h-2.5 w-2.5" />
                  {preset.name}
                </button>
              ))}
            </div>

            {/* Rows list */}
            {modalRows.length === 0 ? (
              <div className="py-6 text-center text-xs text-stone-500 bg-white border border-dashed border-[#D6D3CD] rounded-lg">
                Pulsa <strong>Agregar ingrediente</strong> para añadir harina, mantequilla, levadura o cualquier insumo.
              </div>
            ) : (
              <div className="space-y-2.5">
                {modalRows.map((row, idx) => {
                  const priceUnits = getPriceUnitOptions(row.unit);
                  const showBulkKg =
                    row.priceMode === 'per_unit' &&
                    (isBulkWeightUnit(row.unit) || isBulkWeightUnit(row.priceUnit));
                  const rowSubtotalUsd = previewDraftCostUsd(row);
                  const rowSubtotalDual = formatDualMoney(rowSubtotalUsd);

                  return (
                    <div
                      key={row.rowKey}
                      className="bg-white border border-[#E6E4DF] rounded-lg p-3 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        {/* Ingredient Name */}
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            Ingrediente #{idx + 1}
                          </label>
                          <input
                            type="text"
                            list="recipe-formula-ingredients-list"
                            value={row.ingredientName}
                            onChange={(e) =>
                              updateModalRow(row.rowKey, 'ingredientName', e.target.value)
                            }
                            placeholder="Ej. Harina, Mantequilla..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                          />
                        </div>

                        {/* Quantity + Unit */}
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            Cantidad
                          </label>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.quantity}
                              onChange={(e) =>
                                updateModalRow(row.rowKey, 'quantity', e.target.value)
                              }
                              placeholder="0"
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                            <select
                              value={row.unit}
                              onChange={(e) =>
                                updateModalRow(row.rowKey, 'unit', e.target.value)
                              }
                              className="px-2 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            >
                              {ALL_UNITS.map((u) => (
                                <option key={u.value} value={u.value}>
                                  {u.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Amount in USD */}
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            {row.priceMode === 'flat'
                              ? `Monto (${sym})`
                              : `Precio x ${getShortUnitLabel(row.priceUnit)} (${sym})`}
                          </label>
                          <div className="relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                              {sym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.priceUsd}
                              onChange={(e) =>
                                updateModalRow(row.rowKey, 'priceUsd', e.target.value)
                              }
                              placeholder="0.00"
                              className="w-full pl-5 pr-2 py-1.5 text-xs font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                        </div>

                        {/* Amount in Bs */}
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            {row.priceMode === 'flat'
                              ? `Monto (${bsSym})`
                              : `Precio x ${getShortUnitLabel(row.priceUnit)} (${bsSym})`}
                          </label>
                          <div className="relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                              {bsSym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.priceBs}
                              onChange={(e) =>
                                updateModalRow(row.rowKey, 'priceBs', e.target.value)
                              }
                              placeholder="0.00"
                              className="w-full pl-8 pr-2 py-1.5 text-xs font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                        </div>

                        {/* Delete row */}
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeModalRow(row.rowKey)}
                            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700"
                            aria-label="Quitar fila"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Optional calculation mode row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#F2F0EB] text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          {supplyCatalog.length > 0 && (
                            <select
                              value={row.supplyItemId || ''}
                              onChange={(e) =>
                                updateModalRow(row.rowKey, 'supplyItemId', e.target.value)
                              }
                              aria-label="Vincular con Materia prima"
                              className={`px-2 py-1 text-[11px] rounded-md border outline-none ${
                                row.supplyItemId
                                  ? 'bg-amber-50 border-amber-300 text-amber-950 font-medium'
                                  : 'bg-stone-50 border-[#E6E4DF] text-stone-700'
                              }`}
                            >
                              <option value="">Precio manual</option>
                              {supplyCatalog.map((s) => (
                                <option key={s.id} value={s.id}>
                                  Materia prima: {s.name} ({formatUnitCostMoney(getSupplyUsdPerKg(s) * rate, bsSym)}/kg)
                                </option>
                              ))}
                            </select>
                          )}

                          <select
                            value={row.priceMode}
                            onChange={(e) =>
                              updateModalRow(row.rowKey, 'priceMode', e.target.value)
                            }
                            className="px-2 py-1 text-[11px] text-stone-700 bg-stone-50 border border-[#E6E4DF] rounded-md outline-none"
                          >
                            <option value="flat">Monto directo</option>
                            <option value="per_unit">Precio por unidad</option>
                          </select>

                          {row.priceMode === 'per_unit' && (
                            <select
                              value={row.priceUnit}
                              onChange={(e) =>
                                updateModalRow(row.rowKey, 'priceUnit', e.target.value)
                              }
                              className="px-2 py-1 text-[11px] text-stone-700 bg-stone-50 border border-[#E6E4DF] rounded-md outline-none"
                            >
                              {priceUnits.map((u) => (
                                <option key={u} value={u}>
                                  x {u}
                                </option>
                              ))}
                            </select>
                          )}

                          {showBulkKg && (
                            <label className="inline-flex items-center gap-1 text-stone-600">
                              <span>Kg/empaque:</span>
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={row.packKg}
                                onChange={(e) =>
                                  updateModalRow(row.rowKey, 'packKg', e.target.value)
                                }
                                className="w-14 px-1.5 py-0.5 font-mono tabular-nums bg-stone-50 border border-[#E6E4DF] rounded outline-none"
                              />
                            </label>
                          )}
                        </div>

                        {row.priceMode === 'per_unit' && parseNum(row.quantity) > 0 && (
                          <span className="font-mono text-stone-600 tabular-nums">
                            En receta: {rowSubtotalDual.primary} ({rowSubtotalDual.secondary})
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Modal live total + operation % */}
            <div className="pt-2.5 border-t border-[#E6E4DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 text-stone-700 font-medium">
                  <span>Operación (gas, luz, agua):</span>
                  <span className="relative inline-flex items-center">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={operationPct}
                      onChange={(e) => setOperationPct(e.target.value)}
                      className="w-16 pl-2.5 pr-5 py-1 text-xs font-mono font-semibold tabular-nums text-right bg-white border border-[#D6D3CD] rounded-md focus:border-amber-700 outline-none"
                    />
                    <span className="absolute right-2 text-[11px] font-mono text-stone-500 pointer-events-none">
                      %
                    </span>
                  </span>
                </label>
                <span className="text-stone-500">
                  {modalTotals.validCount} ingredientes · tasa {formatRateMoney(rate, bsSym)}/{sym}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                {modalTotals.perUnitUsd !== undefined && (
                  <div>
                    <span className="font-sans text-stone-600 mr-1">
                      Por {yieldLabel ? yieldLabel.replace(/s$/, '') : 'paquete'}:
                    </span>
                    <span className="font-semibold text-amber-900">
                      {formatDualMoney(modalTotals.perUnitUsd).primary}
                    </span>
                  </div>
                )}
                <div>
                  <span className="font-sans text-stone-600 mr-1.5">Total receta:</span>
                  <span className="text-sm font-bold text-stone-900">
                    {formatDualMoney(modalTotals.totalUsd).primary}
                  </span>{' '}
                  <span className="text-stone-500">
                    ({formatDualMoney(modalTotals.totalUsd).secondary})
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Notas de preparación (opcional)
            </label>
            <input
              type="text"
              value={formulaNotes}
              onChange={(e) => setFormulaNotes(e.target.value)}
              placeholder="Ej. Reposo 40 min, hornear a 200°C"
              className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={() => setFormulaModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              {editingFormula ? 'Guardar cambios' : 'Guardar receta'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar receta de insumos"
        description={
          deleteTarget
            ? `¿Deseas eliminar "${deleteTarget.name}" y su lista de ingredientes? Esto no afectará ningún precio ni venta.`
            : ''
        }
        confirmLabel="Eliminar"
        onConfirm={() => {
          if (deleteTarget) deleteRecipeFormula(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
