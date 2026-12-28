import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useBakery } from '../../context/BakeryContext';
import { SupplyCatalogItem, SupplyPackageType } from '../../types';
import {
  formatInputUsd,
  formatMoney,
  formatQty,
  formatRateMoney,
  formatUnitCostMoney,
  resolveSupplyForFormulaItem,
} from '../../utils/format';
import { ConfirmDialog } from '../ConfirmModal';

const PACKAGE_OPTIONS: Array<{ value: SupplyPackageType; label: string }> = [
  { value: 'bulto', label: 'Bulto' },
  { value: 'saco', label: 'Saco' },
  { value: 'caja', label: 'Caja' },
  { value: 'paquete', label: 'Paquete' },
  { value: 'unidad', label: 'Unidad' },
];

const QUICK_SUPPLY_PRESETS: Array<{
  name: string;
  packageType: SupplyPackageType;
  weightValue: string;
  weightUnit: 'kg' | 'g';
}> = [
  { name: 'Harina', packageType: 'saco', weightValue: '45', weightUnit: 'kg' },
  { name: 'Mantequilla', packageType: 'caja', weightValue: '5', weightUnit: 'kg' },
  { name: 'Sal', packageType: 'paquete', weightValue: '1', weightUnit: 'kg' },
  { name: 'Azúcar', packageType: 'bulto', weightValue: '20', weightUnit: 'kg' },
  { name: 'Levadura', packageType: 'paquete', weightValue: '500', weightUnit: 'g' },
  { name: 'Queso', packageType: 'paquete', weightValue: '1', weightUnit: 'kg' },
  { name: 'Aceite', packageType: 'caja', weightValue: '12', weightUnit: 'kg' },
  { name: 'Leche en polvo', packageType: 'paquete', weightValue: '1', weightUnit: 'kg' },
];

function parseNum(val: string): number {
  const n = parseFloat(val.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function fmtBsInput(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n.toFixed(2);
}

function getPackageLabel(pkg: SupplyPackageType): string {
  const found = PACKAGE_OPTIONS.find((p) => p.value === pkg);
  return found ? found.label : 'Paquete';
}

function computeUnitBreakdown(
  weightValue: number,
  weightUnit: 'kg' | 'g',
  packagePriceUsd: number
) {
  const safeWeight = Number.isFinite(weightValue) && weightValue > 0 ? weightValue : 0;
  const totalKg = weightUnit === 'kg' ? safeWeight : safeWeight / 1000;
  const totalGrams = weightUnit === 'g' ? safeWeight : safeWeight * 1000;
  const safePrice = Number.isFinite(packagePriceUsd) && packagePriceUsd >= 0 ? packagePriceUsd : 0;
  const usdPerKg = totalKg > 0 ? safePrice / totalKg : 0;
  const usdPerGram = totalGrams > 0 ? safePrice / totalGrams : 0;
  return {
    totalKg,
    totalGrams,
    usdPerKg,
    usdPerGram,
  };
}

export const SupplyCatalogSection: React.FC = () => {
  const {
    state,
    formatDualMoney,
    addSupplyCatalogItem,
    updateSupplyCatalogItem,
    deleteSupplyCatalogItem,
    pushToast,
  } = useBakery();

  const sym = state.settings.currencySymbol || '$';
  const bsSym = state.settings.secondarySymbol || 'Bs.';
  const rate = Math.max(0.01, state.settings.exchangeRate || 940.77);
  const items = state.supplyCatalog || [];
  const formulas = state.recipeFormulas || [];
  const formRef = useRef<HTMLFormElement>(null);

  // List filters & collapsed state
  const [search, setSearch] = useState('');
  const [pkgFilter, setPkgFilter] = useState<'todos' | SupplyPackageType>('todos');
  const [divisionMode, setDivisionMode] = useState<'ambos' | 'kg' | 'g'>('ambos');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const linkedRecipesBySupplyId = useMemo(() => {
    const map = new Map<string, number>();
    for (const formula of formulas) {
      const seenInFormula = new Set<string>();
      for (const fi of formula.items) {
        const linked = resolveSupplyForFormulaItem(fi, items);
        if (linked && !seenInFormula.has(linked.id)) {
          seenInFormula.add(linked.id);
          map.set(linked.id, (map.get(linked.id) || 0) + 1);
        }
      }
    }
    return map;
  }, [formulas, items]);

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  // Form panel state (open by default when empty so user can start immediately)
  const [formOpen, setFormOpen] = useState<boolean>(items.length === 0);
  const [editingItem, setEditingItem] = useState<SupplyCatalogItem | null>(null);
  const [name, setName] = useState('');
  const [packageType, setPackageType] = useState<SupplyPackageType>('bulto');
  const [weightValue, setWeightValue] = useState('');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'g'>('kg');
  const [priceBs, setPriceBs] = useState('');
  const [priceUsd, setPriceUsd] = useState('');
  const [lastEdited, setLastEdited] = useState<'bs' | 'usd'>('bs');
  const [notes, setNotes] = useState('');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<SupplyCatalogItem | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (pkgFilter !== 'todos' && item.packageType !== pkgFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !getPackageLabel(item.packageType).toLowerCase().includes(q) &&
        !(item.notes || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, pkgFilter, search]);

  function openNewForm() {
    setEditingItem(null);
    setName('');
    setPackageType('bulto');
    setWeightValue('');
    setWeightUnit('kg');
    setPriceBs('');
    setPriceUsd('');
    setLastEdited('bs');
    setNotes('');
    setFormOpen(true);
  }

  function openEditForm(item: SupplyCatalogItem) {
    setEditingItem(item);
    setName(item.name);
    setPackageType(item.packageType);
    setWeightValue(String(item.weightValue));
    setWeightUnit(item.weightUnit);
    setPriceUsd(item.packagePriceUsd > 0 ? formatInputUsd(item.packagePriceUsd, 2, 6) : '');
    setPriceBs(item.packagePriceUsd > 0 ? fmtBsInput(item.packagePriceUsd * rate) : '');
    setLastEdited('usd');
    setNotes(item.notes || '');
    setFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  }

  function applyPreset(preset: (typeof QUICK_SUPPLY_PRESETS)[number]) {
    setName(preset.name);
    setPackageType(preset.packageType);
    setWeightValue(preset.weightValue);
    setWeightUnit(preset.weightUnit);
  }

  function handlePriceBsChange(raw: string) {
    setPriceBs(raw);
    setLastEdited('bs');
    const num = parseNum(raw);
    if (raw.trim() === '') {
      setPriceUsd('');
    } else if (Number.isFinite(num) && num >= 0) {
      setPriceUsd(formatInputUsd(num / rate, 2, 6));
    }
  }

  function handlePriceUsdChange(raw: string) {
    setPriceUsd(raw);
    setLastEdited('usd');
    const num = parseNum(raw);
    if (raw.trim() === '') {
      setPriceBs('');
    } else if (Number.isFinite(num) && num >= 0) {
      setPriceBs(fmtBsInput(num * rate));
    }
  }

  // Live preview of form values
  const formLive = useMemo(() => {
    const wNum = parseNum(weightValue);
    const pBsNum = parseNum(priceBs);
    const pUsdNum = parseNum(priceUsd);
    const resolvedPriceUsd =
      lastEdited === 'bs' && Number.isFinite(pBsNum) && pBsNum >= 0
        ? pBsNum / rate
        : Number.isFinite(pUsdNum) && pUsdNum >= 0
        ? pUsdNum
        : Number.isFinite(pBsNum) && pBsNum >= 0
        ? pBsNum / rate
        : 0;
    const resolvedPriceBs =
      lastEdited === 'bs' && Number.isFinite(pBsNum) && pBsNum >= 0
        ? pBsNum
        : resolvedPriceUsd * rate;
    const breakdown = computeUnitBreakdown(wNum, weightUnit, resolvedPriceUsd);
    return {
      weightNum: Number.isFinite(wNum) && wNum > 0 ? wNum : 0,
      resolvedPriceUsd,
      resolvedPriceBs,
      ...breakdown,
    };
  }, [lastEdited, priceBs, priceUsd, rate, weightUnit, weightValue]);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      pushToast('Escribe el nombre del producto (ej. Harina, Mantequilla, Sal).', 'warning');
      return;
    }
    const wNum = parseNum(weightValue);
    if (!Number.isFinite(wNum) || wNum <= 0) {
      pushToast('Ingresa un peso mayor a 0 en kilos o gramos.', 'warning');
      return;
    }
    const pBsNum = parseNum(priceBs);
    const pUsdNum = parseNum(priceUsd);
    const finalPriceUsd =
      lastEdited === 'bs' && Number.isFinite(pBsNum) && pBsNum >= 0
        ? pBsNum / rate
        : Number.isFinite(pUsdNum) && pUsdNum >= 0
        ? pUsdNum
        : Number.isFinite(pBsNum) && pBsNum >= 0
        ? pBsNum / rate
        : NaN;

    if (!Number.isFinite(finalPriceUsd) || finalPriceUsd < 0) {
      pushToast('Ingresa el precio del bulto, caja, saco o paquete.', 'warning');
      return;
    }

    const payload: Omit<SupplyCatalogItem, 'id' | 'updatedAt'> = {
      name: cleanName,
      packageType,
      weightValue: wNum,
      weightUnit,
      packagePriceUsd: finalPriceUsd,
      notes: notes.trim() || undefined,
    };

    if (editingItem) {
      updateSupplyCatalogItem(editingItem.id, payload);
      setFormOpen(false);
      setEditingItem(null);
    } else {
      addSupplyCatalogItem(payload);
      // Reset fields so user can quickly keep adding products
      setName('');
      setWeightValue('');
      setPriceBs('');
      setPriceUsd('');
      setNotes('');
    }
  }

  return (
    <div className="space-y-5">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-stone-900">
            Materia prima y costo por kilo / gramo
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Agrega tus productos (harina, mantequilla, sal, azúcar y más) y el precio del bulto,
            caja, saco o paquete para dividir automáticamente el costo por kilo o gramo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!formOpen ? (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Agregar producto
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingItem(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-[#E6E4DF] rounded-lg hover:bg-stone-50 transition-colors whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              Ocultar formulario
            </button>
          )}
        </div>
      </div>

      {/* Quick Create / Edit Form with live side-by-side division */}
      {formOpen && (
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="bg-white border border-[#E6E4DF] rounded-xl p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E6E4DF]">
            <div>
              <h4 className="font-display text-sm font-semibold text-stone-900">
                {editingItem
                  ? `Editar producto: ${editingItem.name}`
                  : 'Registrar producto y calcular costo por kilo / gramo'}
              </h4>
              <p className="text-[11px] text-stone-500">
                Solo informativo para tus costos de compra; no modifica precios ni producción.
              </p>
            </div>
            <span className="text-[11px] font-mono text-stone-500 tabular-nums">
              Tasa: {formatRateMoney(rate, bsSym)} / {sym}
            </span>
          </div>

          {/* Quick-add preset buttons */}
          {!editingItem && (
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-stone-500">
                Productos frecuentes (clic para rellenar rápido):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SUPPLY_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                      name.toLowerCase() === preset.name.toLowerCase()
                        ? 'bg-amber-50 border-amber-400 text-amber-900'
                        : 'bg-stone-50 border-[#E6E4DF] text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    + {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Row 1: Producto + Presentación + Peso (kg/g) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Producto
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Harina, Mantequilla, Sal, Azúcar..."
                list="supply-catalog-suggestions"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              />
              <datalist id="supply-catalog-suggestions">
                {QUICK_SUPPLY_PRESETS.map((p) => (
                  <option key={p.name} value={p.name} />
                ))}
                <option value="Margarina" />
                <option value="Huevos" />
                <option value="Bocadillo" />
                <option value="Esencia de vainilla" />
              </datalist>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Presentación
              </label>
              <select
                value={packageType}
                onChange={(e) => setPackageType(e.target.value as SupplyPackageType)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              >
                {PACKAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Peso del {getPackageLabel(packageType).toLowerCase()}
              </label>
              <div className="flex items-stretch gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={weightValue}
                  onChange={(e) => setWeightValue(e.target.value)}
                  placeholder="Ej. 45 o 500"
                  className="w-full min-w-0 px-3 py-2 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
                />
                <div className="inline-flex items-center p-0.5 bg-stone-100 border border-[#E6E4DF] rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setWeightUnit('kg')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      weightUnit === 'kg'
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    kg
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeightUnit('g')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      weightUnit === 'g'
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    g
                  </button>
                </div>
              </div>
              {formLive.weightNum > 0 && (
                <p className="text-[11px] font-mono text-stone-500 mt-1 tabular-nums">
                  {weightUnit === 'kg'
                    ? `Equivale a ${formatQty(formLive.totalGrams)} g`
                    : `Equivale a ${formatQty(formLive.totalKg)} kg`}
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Precio del bulto/caja/saco/paquete + AL LADO división por kilo y por gramo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            {/* Price input box */}
            <div className="lg:col-span-5 rounded-xl border border-[#E6E4DF] bg-stone-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-800">
                  Precio del {getPackageLabel(packageType).toLowerCase()}
                </span>
                <span className="text-[11px] text-stone-500">Bs. o $ sincronizados</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-stone-500 mb-0.5">
                    Bolívares ({bsSym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={priceBs}
                    onChange={(e) => handlePriceBsChange(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-2 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-0.5">
                    Dólares ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={priceUsd}
                    onChange={(e) => handlePriceUsdChange(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-2 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Divided price right next to package price */}
            <div className="lg:col-span-7 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-amber-950">
                  Precio dividido automáticamente
                </span>
                {formLive.weightNum > 0 && formLive.resolvedPriceUsd > 0 && (
                  <span className="text-[11px] font-mono text-amber-800 tabular-nums">
                    {formatMoney(formLive.resolvedPriceBs, bsSym)} ÷{' '}
                    {formatQty(formLive.weightNum)} {weightUnit}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Per kilo */}
                <div className="bg-white border border-amber-200/80 rounded-lg px-3 py-2.5">
                  <div className="flex items-center justify-between text-[11px] text-stone-500">
                    <span className="font-semibold text-stone-700">Precio por kilo</span>
                    <span className="font-mono">1 kg</span>
                  </div>
                  <p className="font-mono text-base font-bold text-stone-900 tabular-nums mt-0.5">
                    {formLive.totalKg > 0
                      ? `${formatUnitCostMoney(formLive.usdPerKg * rate, bsSym)} / kg`
                      : '—'}
                  </p>
                  <p className="font-mono text-xs text-stone-500 tabular-nums">
                    {formLive.totalKg > 0
                      ? `${formatUnitCostMoney(formLive.usdPerKg, sym)} / kg`
                      : 'Ingresa peso y precio'}
                  </p>
                </div>

                {/* Per gram */}
                <div className="bg-white border border-amber-200/80 rounded-lg px-3 py-2.5">
                  <div className="flex items-center justify-between text-[11px] text-stone-500">
                    <span className="font-semibold text-stone-700">Precio por gramo</span>
                    <span className="font-mono">1 g</span>
                  </div>
                  <p className="font-mono text-base font-bold text-stone-900 tabular-nums mt-0.5">
                    {formLive.totalGrams > 0
                      ? `${formatUnitCostMoney(formLive.usdPerGram * rate, bsSym)} / g`
                      : '—'}
                  </p>
                  <p className="font-mono text-xs text-stone-500 tabular-nums">
                    {formLive.totalGrams > 0
                      ? `${formatUnitCostMoney(formLive.usdPerGram, sym)} / g`
                      : 'Ingresa peso y precio'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Row 3: Optional note + actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota o proveedor opcional (ej. Harina panadera 000, Distribuidora...)"
              className="flex-1 px-3 py-2 text-xs border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
            />
            <div className="flex items-center justify-end gap-2 shrink-0">
              {editingItem && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setFormOpen(false);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-[#E6E4DF] rounded-lg hover:bg-stone-50"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors"
              >
                <Plus className="h-4 w-4" />
                {editingItem ? 'Guardar cambios' : 'Guardar producto'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & filter controls */}
      {items.length > 0 && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative sm:w-64">
              <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar harina, mantequilla, sal..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {(['todos', 'bulto', 'saco', 'caja', 'paquete'] as const).map((pkg) => (
                <button
                  key={pkg}
                  type="button"
                  onClick={() => setPkgFilter(pkg)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    pkgFilter === pkg
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {pkg === 'todos' ? 'Todos' : getPackageLabel(pkg)}
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setDivisionMode('ambos')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                divisionMode === 'ambos'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Por kg y por g
            </button>
            <button
              type="button"
              onClick={() => setDivisionMode('kg')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                divisionMode === 'kg'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Solo por kilo
            </button>
            <button
              type="button"
              onClick={() => setDivisionMode('g')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                divisionMode === 'g'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Solo por gramo
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {items.length === 0 ? (
        <div className="bg-white border border-dashed border-[#E6E4DF] rounded-xl p-8 text-center space-y-2">
          <p className="font-display text-base font-semibold text-stone-900">
            Aún no has agregado productos de materia prima
          </p>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Usa el formulario de arriba para registrar harina, mantequilla, sal, azúcar o cualquier
            otro insumo y ver al instante cuánto cuesta cada kilo y cada gramo.
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-[#E6E4DF] rounded-xl p-8 text-center text-xs text-stone-500">
          No hay productos que coincidan con tu búsqueda o filtro.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredItems.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const linkedCount = linkedRecipesBySupplyId.get(item.id) || 0;
            const pkgDual = formatDualMoney(item.packagePriceUsd);
            const { totalKg, totalGrams, usdPerKg, usdPerGram } = computeUnitBreakdown(
              item.weightValue,
              item.weightUnit,
              item.packagePriceUsd
            );
            const pkgLabel = getPackageLabel(item.packageType);

            return (
              <div
                key={item.id}
                className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden hover:border-stone-300 transition-colors"
              >
                {/* Compact Product Trigger (Click to reveal full item details) */}
                <button
                  type="button"
                  onClick={() => toggleExpanded(item.id)}
                  aria-expanded={isExpanded}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 transition-colors"
                >
                  <span className="font-display text-base font-semibold text-stone-900 truncate">
                    {item.name}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-stone-600" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-stone-400" />
                    )}
                  </span>
                </button>

                {/* Full Item Information (Revealed on click) */}
                {isExpanded && (
                  <div className="border-t border-[#ECEAE4] p-4 bg-stone-50/30">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
                      {/* Col 1: Presentation + weight + notes */}
                      <div className="lg:col-span-4 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs text-stone-600 tabular-nums">
                              <span className="font-semibold text-stone-800">{pkgLabel}</span> ·{' '}
                              <span className="font-mono font-medium">
                                {formatQty(item.weightValue)} {item.weightUnit}
                              </span>{' '}
                              <span className="text-stone-400">
                                (
                                {item.weightUnit === 'kg'
                                  ? `${formatQty(totalGrams)} g`
                                  : `${formatQty(totalKg)} kg`}
                                )
                              </span>
                            </p>
                            {item.notes && (
                              <p className="text-[11px] text-stone-500 mt-1">{item.notes}</p>
                            )}
                            {linkedCount > 0 && (
                              <p className="text-[11px] text-amber-800 mt-1">
                                Conectado con {linkedCount}{' '}
                                {linkedCount === 1 ? 'receta' : 'recetas'} (se actualiza al editar)
                              </p>
                            )}
                          </div>

                          {/* Mobile edit/delete buttons */}
                          <div className="flex lg:hidden items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              title="Editar producto"
                              className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-md"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              title="Eliminar producto"
                              className="p-1.5 text-stone-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Col 2: Package Price + Col 3: Divided Price right next to it */}
                      <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {/* Package price */}
                        <div className="rounded-lg border border-[#E6E4DF] bg-white px-3 py-2.5">
                          <span className="block text-[11px] font-medium text-stone-500">
                            Precio del {pkgLabel.toLowerCase()}
                          </span>
                          <p className="font-mono text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                            {pkgDual.primary}
                          </p>
                          {pkgDual.secondary && (
                            <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                              {pkgDual.secondary}
                            </p>
                          )}
                        </div>

                        {/* Divided per kg (shown when ambos or kg) */}
                        {(divisionMode === 'ambos' || divisionMode === 'kg') && (
                          <div
                            className={`rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2.5 ${
                              divisionMode === 'kg' ? 'sm:col-span-2' : ''
                            }`}
                          >
                            <span className="block text-[11px] font-medium text-amber-900">
                              Dividido por kilo (1 kg)
                            </span>
                            <p className="font-mono text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                              {formatUnitCostMoney(usdPerKg * rate, bsSym)} / kg
                            </p>
                            <p className="font-mono text-[11px] text-stone-600 tabular-nums">
                              {formatUnitCostMoney(usdPerKg, sym)} / kg
                            </p>
                          </div>
                        )}

                        {/* Divided per gram (shown when ambos or g) */}
                        {(divisionMode === 'ambos' || divisionMode === 'g') && (
                          <div
                            className={`rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2.5 ${
                              divisionMode === 'g' ? 'sm:col-span-2' : ''
                            }`}
                          >
                            <span className="block text-[11px] font-medium text-amber-900">
                              Dividido por gramo (1 g)
                            </span>
                            <p className="font-mono text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                              {formatUnitCostMoney(usdPerGram * rate, bsSym)} / g
                            </p>
                            <p className="font-mono text-[11px] text-stone-600 tabular-nums">
                              {formatUnitCostMoney(usdPerGram, sym)} / g
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Col 4: Desktop Actions */}
                      <div className="hidden lg:flex lg:col-span-1 items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          title="Editar producto"
                          className="p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Eliminar producto"
                          className="p-2 text-stone-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Delete */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar producto"
        description={
          deleteTarget
            ? `¿Eliminar "${deleteTarget.name}" de la lista de materia prima?`
            : ''
        }
        confirmLabel="Eliminar"
        tone="danger"
        onConfirm={() => {
          if (deleteTarget) {
            deleteSupplyCatalogItem(deleteTarget.id);
            if (editingItem?.id === deleteTarget.id) {
              setEditingItem(null);
              setFormOpen(false);
            }
          }
          setDeleteTarget(null);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
