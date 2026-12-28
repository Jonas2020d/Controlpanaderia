import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useBakery } from '../../context/BakeryContext';
import { Product, ProductCategory } from '../../types';
import {
  findLinkedFormulaForProduct,
  formatInputUsd,
  formatMoney,
  formatRateMoney,
} from '../../utils/format';
import { compressImageFile } from '../../utils/image';
import { ConfirmDialog, Modal } from '../ConfirmModal';
import { ProductVisual } from '../ProductVisual';
import { RecipeFormulasSection } from './RecipeFormulasSection';
import { SupplyCatalogSection } from './SupplyCatalogSection';

const CATEGORY_OPTIONS: ProductCategory[] = [
  'Pan salado',
  'Pan dulce',
  'Pastelería',
  'Especial',
];

interface RecipesViewProps {
  onOpenRateModal?: () => void;
}

interface InlinePriceDraft {
  wholesaleBs: string;
  wholesaleUsd: string;
  wholesaleEdited?: 'bs' | 'usd';
  retailBs: string;
  retailUsd: string;
  retailEdited?: 'bs' | 'usd';
  baseUsd: string;
  baseBs: string;
  baseEdited?: 'bs' | 'usd';
}

function fmtInput(n: number, decimals: number): string {
  if (!Number.isFinite(n)) return '';
  return n.toFixed(decimals);
}

function parseInputNum(val: string): number {
  const n = parseFloat(val.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

export const RecipesView: React.FC<RecipesViewProps> = ({ onOpenRateModal }) => {
  const {
    state,
    getPackSize,
    getBasePriceUsd,
    addProduct,
    updateProduct,
    deleteProduct,
    formatDualMoney,
    pushToast,
  } = useBakery();

  const sym = state.settings.currencySymbol || '$';
  const bsSym = state.settings.secondarySymbol || 'Bs.';
  const rate = Math.max(0.01, state.settings.exchangeRate || 940.77);

  const [activeSubView, setActiveSubView] = useState<'prices' | 'formulas' | 'supplies'>('prices');
  const [catFilter, setCatFilter] = useState<'Todos' | ProductCategory>('Todos');
  const [search, setSearch] = useState('');
  const formulasCount = (state.recipeFormulas || []).length;
  const suppliesCount = (state.supplyCatalog || []).length;

  // Inline card price editor
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState<InlinePriceDraft>({
    wholesaleBs: '',
    wholesaleUsd: '',
    retailBs: '',
    retailUsd: '',
    baseUsd: '',
    baseBs: '',
  });

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Pan salado');
  const [retailBs, setRetailBs] = useState('');
  const [retailUsd, setRetailUsd] = useState('');
  const [retailEdited, setRetailEdited] = useState<'bs' | 'usd'>('bs');
  const [wholesaleBs, setWholesaleBs] = useState('');
  const [wholesaleUsd, setWholesaleUsd] = useState('');
  const [wholesaleEdited, setWholesaleEdited] = useState<'bs' | 'usd'>('bs');
  const [baseUsd, setBaseUsd] = useState('');
  const [baseBs, setBaseBs] = useState('');
  const [baseEdited, setBaseEdited] = useState<'bs' | 'usd'>('usd');
  const [yieldUnits, setYieldUnits] = useState('20');
  const [packSize, setPackSize] = useState('1');
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Quick photo modal
  const [photoTarget, setPhotoTarget] = useState<Product | null>(null);
  const [photoUrlDraft, setPhotoUrlDraft] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const quickFileInputRef = useRef<HTMLInputElement>(null);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (catFilter !== 'Todos' && p.category !== catFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [catFilter, search, state.products]);

  // Inline quick price editor handlers
  function startInlineEdit(product: Product) {
    const base = getBasePriceUsd(product);
    const hasWholesale =
      typeof product.wholesalePrice === 'number' && product.wholesalePrice > 0;
    setInlineEditId(product.id);
    setInlineDraft({
      wholesaleBs: hasWholesale ? fmtInput(product.wholesalePrice! * rate, 2) : '',
      wholesaleUsd: hasWholesale ? formatInputUsd(product.wholesalePrice!, 2, 6) : '',
      wholesaleEdited: 'usd',
      retailBs: fmtInput(product.price * rate, 2),
      retailUsd: formatInputUsd(product.price, 2, 6),
      retailEdited: 'usd',
      baseUsd: formatInputUsd(base, 2, 6),
      baseBs: fmtInput(base * rate, 2),
      baseEdited: 'usd',
    });
  }

  function updateInlineField(field: keyof InlinePriceDraft, raw: string) {
    const num = parseInputNum(raw);
    setInlineDraft((prev) => {
      const next: InlinePriceDraft = { ...prev, [field]: raw };
      if (field === 'wholesaleBs') {
        next.wholesaleEdited = 'bs';
        if (raw.trim() === '') next.wholesaleUsd = '';
        else if (Number.isFinite(num) && num >= 0)
          next.wholesaleUsd = formatInputUsd(num / rate, 2, 6);
      } else if (field === 'wholesaleUsd') {
        next.wholesaleEdited = 'usd';
        if (raw.trim() === '') next.wholesaleBs = '';
        else if (Number.isFinite(num) && num >= 0)
          next.wholesaleBs = fmtInput(num * rate, 2);
      } else if (field === 'retailBs') {
        next.retailEdited = 'bs';
        if (raw.trim() === '') next.retailUsd = '';
        else if (Number.isFinite(num) && num >= 0)
          next.retailUsd = formatInputUsd(num / rate, 2, 6);
      } else if (field === 'retailUsd') {
        next.retailEdited = 'usd';
        if (raw.trim() === '') next.retailBs = '';
        else if (Number.isFinite(num) && num >= 0)
          next.retailBs = fmtInput(num * rate, 2);
      } else if (field === 'baseUsd') {
        next.baseEdited = 'usd';
        if (raw.trim() === '') next.baseBs = '';
        else if (Number.isFinite(num) && num >= 0)
          next.baseBs = fmtInput(num * rate, 2);
      } else if (field === 'baseBs') {
        next.baseEdited = 'bs';
        if (raw.trim() === '') next.baseUsd = '';
        else if (Number.isFinite(num) && num >= 0)
          next.baseUsd = formatInputUsd(num / rate, 2, 6);
      }
      return next;
    });
  }

  function saveInlineEdit(product: Product) {
    const retailBsNum = parseInputNum(inlineDraft.retailBs);
    const retailUsdNum = parseInputNum(inlineDraft.retailUsd);
    const nextPriceUsd =
      inlineDraft.retailEdited === 'usd' && Number.isFinite(retailUsdNum) && retailUsdNum >= 0
        ? retailUsdNum
        : Number.isFinite(retailBsNum) && retailBsNum >= 0
        ? retailBsNum / rate
        : Number.isFinite(retailUsdNum) && retailUsdNum >= 0
        ? retailUsdNum
        : product.price;

    const wBsNum = parseInputNum(inlineDraft.wholesaleBs);
    const wUsdNum = parseInputNum(inlineDraft.wholesaleUsd);
    const nextWholesaleUsd =
      inlineDraft.wholesaleBs.trim() === '' && inlineDraft.wholesaleUsd.trim() === ''
        ? undefined
        : inlineDraft.wholesaleEdited === 'usd' && Number.isFinite(wUsdNum) && wUsdNum > 0
        ? wUsdNum
        : Number.isFinite(wBsNum) && wBsNum > 0
        ? wBsNum / rate
        : Number.isFinite(wUsdNum) && wUsdNum > 0
        ? wUsdNum
        : undefined;

    const baseUsdNum = parseInputNum(inlineDraft.baseUsd);
    const baseBsNum = parseInputNum(inlineDraft.baseBs);
    const nextBaseUsd =
      inlineDraft.baseUsd.trim() === '' && inlineDraft.baseBs.trim() === ''
        ? undefined
        : inlineDraft.baseEdited === 'bs' && Number.isFinite(baseBsNum) && baseBsNum >= 0
        ? baseBsNum / rate
        : Number.isFinite(baseUsdNum) && baseUsdNum >= 0
        ? baseUsdNum
        : Number.isFinite(baseBsNum) && baseBsNum >= 0
        ? baseBsNum / rate
        : undefined;

    updateProduct(product.id, {
      price: nextPriceUsd,
      wholesalePrice: nextWholesaleUsd,
      basePriceUsd: nextBaseUsd,
    });
    setInlineEditId(null);
  }

  // Modal open handlers
  function openCreate() {
    setEditing(null);
    setName('');
    setCategory('Pan salado');
    setRetailBs('1300.00');
    setRetailUsd(formatInputUsd(1300 / rate, 2, 6));
    setRetailEdited('bs');
    setWholesaleBs('1200.00');
    setWholesaleUsd(formatInputUsd(1200 / rate, 2, 6));
    setWholesaleEdited('bs');
    setBaseUsd('0.68');
    setBaseBs(fmtInput(0.68 * rate, 2));
    setBaseEdited('usd');
    setYieldUnits('20');
    setPackSize('1');
    setNotes('');
    setImageUrl('');
    setImageError('');
    setFormOpen(true);
  }

  function openEdit(p: Product) {
    const base = getBasePriceUsd(p);
    const hasWholesale = typeof p.wholesalePrice === 'number' && p.wholesalePrice > 0;
    setEditing(p);
    setName(p.name);
    setCategory(p.category);
    setRetailBs(fmtInput(p.price * rate, 2));
    setRetailUsd(formatInputUsd(p.price, 2, 6));
    setRetailEdited('usd');
    setWholesaleBs(hasWholesale ? fmtInput(p.wholesalePrice! * rate, 2) : '');
    setWholesaleUsd(hasWholesale ? formatInputUsd(p.wholesalePrice!, 2, 6) : '');
    setWholesaleEdited('usd');
    setBaseUsd(formatInputUsd(base, 2, 6));
    setBaseBs(fmtInput(base * rate, 2));
    setBaseEdited('usd');
    setYieldUnits(String(p.yieldUnits));
    setPackSize(String(getPackSize(p)));
    setNotes(p.notes || '');
    setImageUrl(p.imageUrl || '');
    setImageError('');
    setFormOpen(true);
  }

  // Linked modal price inputs
  function handleModalRetailBs(val: string) {
    setRetailBs(val);
    setRetailEdited('bs');
    const num = parseInputNum(val);
    if (val.trim() === '') setRetailUsd('');
    else if (Number.isFinite(num) && num >= 0) setRetailUsd(formatInputUsd(num / rate, 2, 6));
  }
  function handleModalRetailUsd(val: string) {
    setRetailUsd(val);
    setRetailEdited('usd');
    const num = parseInputNum(val);
    if (val.trim() === '') setRetailBs('');
    else if (Number.isFinite(num) && num >= 0) setRetailBs(fmtInput(num * rate, 2));
  }
  function handleModalWholesaleBs(val: string) {
    setWholesaleBs(val);
    setWholesaleEdited('bs');
    const num = parseInputNum(val);
    if (val.trim() === '') setWholesaleUsd('');
    else if (Number.isFinite(num) && num >= 0) setWholesaleUsd(formatInputUsd(num / rate, 2, 6));
  }
  function handleModalWholesaleUsd(val: string) {
    setWholesaleUsd(val);
    setWholesaleEdited('usd');
    const num = parseInputNum(val);
    if (val.trim() === '') setWholesaleBs('');
    else if (Number.isFinite(num) && num >= 0) setWholesaleBs(fmtInput(num * rate, 2));
  }
  function handleModalBaseUsd(val: string) {
    setBaseUsd(val);
    setBaseEdited('usd');
    const num = parseInputNum(val);
    if (val.trim() === '') setBaseBs('');
    else if (Number.isFinite(num) && num >= 0) setBaseBs(fmtInput(num * rate, 2));
  }
  function handleModalBaseBs(val: string) {
    setBaseBs(val);
    setBaseEdited('bs');
    const num = parseInputNum(val);
    if (val.trim() === '') setBaseUsd('');
    else if (Number.isFinite(num) && num >= 0) setBaseUsd(formatInputUsd(num / rate, 2, 6));
  }

  const modalLiveProfit = useMemo(() => {
    const rBs = parseInputNum(retailBs);
    const rUsd = parseInputNum(retailUsd);
    const detUsd =
      retailEdited === 'usd' && Number.isFinite(rUsd) && rUsd >= 0
        ? rUsd
        : Number.isFinite(rBs) && rBs >= 0
        ? rBs / rate
        : Number.isFinite(rUsd) && rUsd >= 0
        ? rUsd
        : 0;

    const wBs = parseInputNum(wholesaleBs);
    const wUsd = parseInputNum(wholesaleUsd);
    const mayUsd =
      wholesaleEdited === 'usd' && Number.isFinite(wUsd) && wUsd > 0
        ? wUsd
        : Number.isFinite(wBs) && wBs > 0
        ? wBs / rate
        : Number.isFinite(wUsd) && wUsd > 0
        ? wUsd
        : undefined;

    const bUsdIn = parseInputNum(baseUsd);
    const bBsIn = parseInputNum(baseBs);
    const bUsd =
      baseEdited === 'bs' && Number.isFinite(bBsIn) && bBsIn >= 0
        ? bBsIn / rate
        : Number.isFinite(bUsdIn) && bUsdIn >= 0
        ? bUsdIn
        : Number.isFinite(bBsIn) && bBsIn >= 0
        ? bBsIn / rate
        : 0;

    const detProfitUsd = detUsd - bUsd;
    const mayProfitUsd = mayUsd !== undefined ? mayUsd - bUsd : undefined;
    return {
      detProfitUsd,
      detMarginPct: detUsd > 0 ? (detProfitUsd / detUsd) * 100 : 0,
      mayProfitUsd,
      mayMarginPct: mayUsd && mayUsd > 0 && mayProfitUsd !== undefined ? (mayProfitUsd / mayUsd) * 100 : 0,
    };
  }, [baseBs, baseEdited, baseUsd, rate, retailBs, retailEdited, retailUsd, wholesaleBs, wholesaleEdited, wholesaleUsd]);

  async function handleFormImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageBusy(true);
    setImageError('');
    try {
      const dataUrl = await compressImageFile(file);
      setImageUrl(dataUrl);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'No se pudo cargar la imagen.');
    } finally {
      setImageBusy(false);
    }
  }

  function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    const rBs = parseInputNum(retailBs);
    const rUsd = parseInputNum(retailUsd);
    const priceNum =
      retailEdited === 'usd' && Number.isFinite(rUsd) && rUsd >= 0
        ? rUsd
        : Number.isFinite(rBs) && rBs >= 0
        ? rBs / rate
        : Number.isFinite(rUsd) && rUsd >= 0
        ? rUsd
        : 0;

    const wBs = parseInputNum(wholesaleBs);
    const wUsd = parseInputNum(wholesaleUsd);
    const wholesaleNum =
      wholesaleEdited === 'usd' && Number.isFinite(wUsd) && wUsd > 0
        ? wUsd
        : Number.isFinite(wBs) && wBs > 0
        ? wBs / rate
        : Number.isFinite(wUsd) && wUsd > 0
        ? wUsd
        : undefined;

    const bUsdIn = parseInputNum(baseUsd);
    const bBsIn = parseInputNum(baseBs);
    const baseNum =
      baseEdited === 'bs' && Number.isFinite(bBsIn) && bBsIn >= 0
        ? bBsIn / rate
        : Number.isFinite(bUsdIn) && bUsdIn >= 0
        ? bUsdIn
        : Number.isFinite(bBsIn) && bBsIn >= 0
        ? bBsIn / rate
        : undefined;

    const yieldNum = parseFloat(yieldUnits);
    const packNum = parseFloat(packSize);

    const payload = {
      name: cleanName,
      category,
      price: priceNum,
      wholesalePrice: wholesaleNum,
      basePriceUsd: baseNum,
      yieldUnits: Number.isFinite(yieldNum) && yieldNum > 0 ? Math.round(yieldNum) : 1,
      packSize: Number.isFinite(packNum) && packNum > 0 ? Math.round(packNum) : 1,
      notes: notes.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      ingredients: editing?.ingredients || [],
      active: true,
    };

    if (editing) {
      updateProduct(editing.id, payload);
    } else {
      addProduct(payload);
    }
    setFormOpen(false);
  }

  function openQuickPhoto(p: Product) {
    setPhotoTarget(p);
    setPhotoUrlDraft(p.imageUrl || '');
  }

  async function handleQuickPhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    try {
      const dataUrl = await compressImageFile(file);
      setPhotoUrlDraft(dataUrl);
    } catch {
      pushToast('No se pudo cargar la foto.', 'error');
    } finally {
      setPhotoBusy(false);
    }
  }

  function handleSaveQuickPhoto(e: React.FormEvent) {
    e.preventDefault();
    if (!photoTarget) return;
    updateProduct(photoTarget.id, { imageUrl: photoUrlDraft.trim() || undefined });
    pushToast('Foto actualizada.', 'success');
    setPhotoTarget(null);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-stone-500">
            Precio al mayor y al detal en Bs. y $, precio base y ganancias por pan
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 mt-0.5">
            Recetas y precios
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenRateModal && (
            <button
              type="button"
              onClick={onOpenRateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-[#E6E4DF] rounded-lg hover:bg-stone-50 whitespace-nowrap"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-amber-700" />
              <span>Tasa:</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatRateMoney(rate, bsSym)} / {sym}
              </span>
            </button>
          )}
          {activeSubView === 'prices' && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Nueva receta
            </button>
          )}
        </div>
      </div>

      {/* Sub-view switcher: Precios vs Recetario independiente de insumos */}
      <div className="inline-flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg max-w-full overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveSubView('prices')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'prices'
              ? 'bg-white text-stone-900 shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          Precios y ganancias ({state.products.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('formulas')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'formulas'
              ? 'bg-white text-stone-900 shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          Recetario e insumos ({formulasCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('supplies')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'supplies'
              ? 'bg-white text-stone-900 shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          Materia prima ({suppliesCount})
        </button>
      </div>

      {activeSubView === 'formulas' ? (
        <RecipeFormulasSection />
      ) : activeSubView === 'supplies' ? (
        <SupplyCatalogSection />
      ) : (
        <>
          {/* Filter / Search bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative sm:w-72">
              <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar pan o receta..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {(['Todos', ...CATEGORY_OPTIONS] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    catFilter === cat
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Product cards grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredProducts.map((product) => {
          const pack = getPackSize(product);
          const basePriceUsd = getBasePriceUsd(product);
          const linkedFormula = findLinkedFormulaForProduct(
            product,
            state.recipeFormulas || []
          );
          const isLinkedBase = Boolean(
            linkedFormula &&
              linkedFormula.items.length > 0 &&
              linkedFormula.yieldCount > 0
          );

          const retailProfitUsd = product.price - basePriceUsd;
          const retailMarginPct =
            product.price > 0 ? (retailProfitUsd / product.price) * 100 : 0;

          const hasWholesale =
            typeof product.wholesalePrice === 'number' && product.wholesalePrice > 0;
          const wholesaleUsdVal = hasWholesale ? product.wholesalePrice! : undefined;
          const wholesaleProfitUsd =
            wholesaleUsdVal !== undefined ? wholesaleUsdVal - basePriceUsd : undefined;
          const wholesaleMarginPct =
            wholesaleUsdVal !== undefined && wholesaleUsdVal > 0 && wholesaleProfitUsd !== undefined
              ? (wholesaleProfitUsd / wholesaleUsdVal) * 100
              : undefined;

          const retailDual = formatDualMoney(product.price);
          const wholesaleDual =
            wholesaleUsdVal !== undefined ? formatDualMoney(wholesaleUsdVal) : null;
          const baseDual = formatDualMoney(basePriceUsd);
          const retailProfitDual = formatDualMoney(retailProfitUsd);
          const wholesaleProfitDual =
            wholesaleProfitUsd !== undefined ? formatDualMoney(wholesaleProfitUsd) : null;

          const isInlineEditing = inlineEditId === product.id;

          // Live preview when inline-editing
          const inlineWholesaleNum = parseInputNum(inlineDraft.wholesaleBs);
          const inlineWholesaleUsdNum = parseInputNum(inlineDraft.wholesaleUsd);
          const effInlineWholesaleUsd =
            inlineDraft.wholesaleEdited === 'usd' &&
            Number.isFinite(inlineWholesaleUsdNum) &&
            inlineWholesaleUsdNum > 0
              ? inlineWholesaleUsdNum
              : Number.isFinite(inlineWholesaleNum) && inlineWholesaleNum > 0
              ? inlineWholesaleNum / rate
              : Number.isFinite(inlineWholesaleUsdNum) && inlineWholesaleUsdNum > 0
              ? inlineWholesaleUsdNum
              : undefined;

          const inlineRetailNum = parseInputNum(inlineDraft.retailBs);
          const inlineRetailUsdNum = parseInputNum(inlineDraft.retailUsd);
          const effInlineRetailUsd =
            inlineDraft.retailEdited === 'usd' &&
            Number.isFinite(inlineRetailUsdNum) &&
            inlineRetailUsdNum >= 0
              ? inlineRetailUsdNum
              : Number.isFinite(inlineRetailNum) && inlineRetailNum >= 0
              ? inlineRetailNum / rate
              : Number.isFinite(inlineRetailUsdNum) && inlineRetailUsdNum >= 0
              ? inlineRetailUsdNum
              : 0;

          const inlineBaseUsdNum = parseInputNum(inlineDraft.baseUsd);
          const inlineBaseBsNum = parseInputNum(inlineDraft.baseBs);
          const effInlineBaseUsd =
            inlineDraft.baseEdited === 'bs' &&
            Number.isFinite(inlineBaseBsNum) &&
            inlineBaseBsNum >= 0
              ? inlineBaseBsNum / rate
              : Number.isFinite(inlineBaseUsdNum) && inlineBaseUsdNum >= 0
              ? inlineBaseUsdNum
              : Number.isFinite(inlineBaseBsNum) && inlineBaseBsNum >= 0
              ? inlineBaseBsNum / rate
              : 0;

          const inlineMayorProfit =
            effInlineWholesaleUsd !== undefined
              ? effInlineWholesaleUsd - effInlineBaseUsd
              : undefined;
          const inlineDetalProfit = effInlineRetailUsd - effInlineBaseUsd;

          return (
            <article
              key={product.id}
              className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden flex flex-col justify-between shadow-xs"
            >
              <div>
                {/* Card top header */}
                <div className="p-4 sm:p-5 flex items-start gap-3.5 border-b border-[#ECEAE4]">
                  <button
                    type="button"
                    onClick={() => openQuickPhoto(product)}
                    className="group relative h-14 w-14 rounded-xl overflow-hidden border border-[#E6E4DF] shrink-0 bg-stone-100"
                    title="Cambiar foto"
                  >
                    <ProductVisual
                      name={product.name}
                      category={product.category}
                      imageUrl={product.imageUrl}
                      className="h-full w-full"
                    />
                    <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                      <Camera className="h-4 w-4" />
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold tracking-wider text-amber-800 uppercase">
                          {product.category}
                          {pack > 1 ? ` · Paq. ${pack}` : ''}
                        </span>
                        <h3 className="font-display text-base font-semibold text-stone-900 truncate">
                          {product.name}
                        </h3>
                      </div>

                      {!isInlineEditing && (
                        <button
                          type="button"
                          onClick={() => startInlineEdit(product)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200/80 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0"
                        >
                          <Pencil className="h-3 w-3" />
                          Editar precios
                        </button>
                      )}
                    </div>
                    {product.notes && (
                      <p className="text-xs text-stone-500 mt-0.5 line-clamp-1">
                        {product.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Pricing & Profit Block */}
                <div className="p-4 sm:p-5 space-y-3 border-b border-[#ECEAE4]">
                  {isInlineEditing ? (
                    <div className="space-y-3 bg-stone-50 border border-[#E6E4DF] rounded-xl p-3.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-stone-900">
                          Editar precios ({bsSym} / {sym})
                        </p>
                        <span className="text-[11px] font-mono text-stone-500 tabular-nums">
                          Tasa {formatRateMoney(rate, bsSym)}
                        </span>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        {/* Mayor */}
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <span className="col-span-3 font-medium text-stone-700">Mayor</span>
                          <div className="col-span-5 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                              {bsSym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={inlineDraft.wholesaleBs}
                              onChange={(e) => updateInlineField('wholesaleBs', e.target.value)}
                              placeholder="0.00"
                              className="w-full pl-8 pr-2 py-1.5 text-right font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                          <div className="col-span-4 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                              {sym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={inlineDraft.wholesaleUsd}
                              onChange={(e) => updateInlineField('wholesaleUsd', e.target.value)}
                              placeholder="0.00"
                              className="w-full pl-5 pr-2 py-1.5 text-right font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                        </div>

                        {/* Detal */}
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <span className="col-span-3 font-medium text-stone-700">Detal</span>
                          <div className="col-span-5 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                              {bsSym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={inlineDraft.retailBs}
                              onChange={(e) => updateInlineField('retailBs', e.target.value)}
                              placeholder="0.00"
                              className="w-full pl-8 pr-2 py-1.5 text-right font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                          <div className="col-span-4 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                              {sym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={inlineDraft.retailUsd}
                              onChange={(e) => updateInlineField('retailUsd', e.target.value)}
                              placeholder="0.00"
                              className="w-full pl-5 pr-2 py-1.5 text-right font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                        </div>

                        {/* Precio base */}
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <span className="col-span-3 font-medium text-stone-700">Base</span>
                          <div className="col-span-4 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                              {sym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={inlineDraft.baseUsd}
                              onChange={(e) => updateInlineField('baseUsd', e.target.value)}
                              placeholder="0.00"
                              className="w-full pl-5 pr-2 py-1.5 text-right font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                          <div className="col-span-5 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                              {bsSym}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={inlineDraft.baseBs}
                              onChange={(e) => updateInlineField('baseBs', e.target.value)}
                              placeholder="0.00"
                              className="w-full pl-8 pr-2 py-1.5 text-right font-mono tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
                            />
                          </div>
                        </div>
                        {isLinkedBase && linkedFormula && (
                          <p className="text-[11px] text-amber-800 pl-[25%]">
                            Calculado desde recetario: {linkedFormula.name}
                          </p>
                        )}
                      </div>

                      {/* Live profit preview while editing */}
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E6E4DF] text-xs">
                        <div>
                          <p className="text-[11px] text-stone-500">Ganancia mayor</p>
                          {inlineMayorProfit !== undefined ? (
                            <p
                              className={`font-mono font-semibold tabular-nums ${
                                inlineMayorProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {formatDualMoney(inlineMayorProfit).primary} (
                              {formatDualMoney(inlineMayorProfit).secondary})
                            </p>
                          ) : (
                            <p className="text-stone-400">Sin definir</p>
                          )}
                        </div>
                        <div>
                          <p className="text-[11px] text-stone-500">Ganancia detal</p>
                          <p
                            className={`font-mono font-semibold tabular-nums ${
                              inlineDetalProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {formatDualMoney(inlineDetalProfit).primary} (
                            {formatDualMoney(inlineDetalProfit).secondary})
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setInlineEditId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-[#E6E4DF] hover:bg-stone-100 rounded-lg"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => saveInlineEdit(product)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Guardar precios
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* 3-box: Mayor, Detal, Precio Base */}
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] p-2.5">
                          <p className="text-[11px] text-stone-500">Precio mayor</p>
                          {wholesaleDual ? (
                            <>
                              <p className="font-mono text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                                {wholesaleDual.primary}
                              </p>
                              <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                                {wholesaleDual.secondary}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-stone-400 mt-1">Sin definir</p>
                          )}
                        </div>

                        <div className="rounded-lg bg-amber-50/50 border border-amber-200/70 p-2.5">
                          <p className="text-[11px] text-amber-900 font-medium">Precio detal</p>
                          <p className="font-mono text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                            {retailDual.primary}
                          </p>
                          <p className="font-mono text-[11px] text-stone-600 tabular-nums">
                            {retailDual.secondary}
                          </p>
                        </div>

                        <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] p-2.5">
                          <p className="text-[11px] text-stone-500">Precio base</p>
                          <p className="font-mono text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                            {baseDual.secondary}
                          </p>
                          <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                            {baseDual.primary}
                          </p>
                          {isLinkedBase && (
                            <p className="text-[10px] text-amber-800 mt-0.5 truncate">
                              De recetario
                            </p>
                          )}
                        </div>
                      </div>

                      {/* 2-box: Ganancia Mayor & Ganancia Detal */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-[#E6E4DF] px-3 py-2">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] text-stone-500">Ganancia mayor</span>
                            {wholesaleMarginPct !== undefined && (
                              <span className="font-mono text-[11px] font-medium text-stone-500 tabular-nums">
                                {wholesaleMarginPct.toFixed(0)}%
                              </span>
                            )}
                          </div>
                          {wholesaleProfitDual && wholesaleProfitUsd !== undefined ? (
                            <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-1">
                              <span
                                className={`font-mono text-sm font-bold tabular-nums ${
                                  wholesaleProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {wholesaleProfitDual.primary}
                              </span>
                              <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                                {wholesaleProfitDual.secondary}
                              </span>
                            </div>
                          ) : (
                            <p className="text-xs text-stone-400 mt-0.5">—</p>
                          )}
                        </div>

                        <div className="rounded-lg border border-[#E6E4DF] px-3 py-2">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] text-stone-500">Ganancia detal</span>
                            <span className="font-mono text-[11px] font-medium text-stone-500 tabular-nums">
                              {retailMarginPct.toFixed(0)}%
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-1">
                            <span
                              className={`font-mono text-sm font-bold tabular-nums ${
                                retailProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {retailProfitDual.primary}
                            </span>
                            <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                              {retailProfitDual.secondary}
                            </span>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Actions footer */}
              <div className="px-4 sm:px-5 py-3 bg-stone-50 border-t border-[#ECEAE4] flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => openQuickPhoto(product)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 rounded-lg"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Foto
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(product)}
                    className="px-3 py-1.5 font-medium text-stone-800 bg-white border border-[#E6E4DF] hover:bg-stone-100 rounded-lg"
                  >
                    Editar receta
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(product)}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700"
                    aria-label="Eliminar receta"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
          </div>
        </>
      )}

      {/* Modal: Crear / Editar Receta */}
      <Modal
        open={formOpen}
        title={editing ? `Editar ${editing.name}` : 'Crear nuevo pan'}
        subtitle={`Edita precios al mayor y detal en ${bsSym} o ${sym}, precio base y presentación.`}
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveForm} className="space-y-5">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-xl overflow-hidden border border-[#E6E4DF] bg-stone-100 shrink-0">
              <ProductVisual
                name={name || 'Pan'}
                category={category}
                imageUrl={imageUrl || undefined}
                className="h-full w-full"
              />
            </div>
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={imageBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
                >
                  <Upload className="h-3.5 w-3.5 inline mr-1" />
                  Subir foto
                </button>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="px-2 py-1.5 text-xs text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    Quitar
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFormImage}
                className="hidden"
              />
              {imageError && <p className="text-xs text-red-700">{imageError}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Nombre del pan *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Pan canilla"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dual-currency prices & base price section */}
          <div className="rounded-xl border border-[#E6E4DF] bg-stone-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-semibold text-stone-900">
                Precios de venta y precio base
              </h4>
              <span className="text-[11px] font-mono text-stone-500 tabular-nums">
                Tasa actual: {formatRateMoney(rate, bsSym)} / {sym}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Precio al mayor */}
              <div className="bg-white border border-[#E6E4DF] rounded-lg p-3 space-y-2">
                <span className="block text-xs font-semibold text-stone-800">
                  Precio al mayor
                </span>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-0.5">
                    Bolívares ({bsSym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={wholesaleBs}
                    onChange={(e) => handleModalWholesaleBs(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-1.5 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-md focus:border-amber-700 outline-none"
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
                    value={wholesaleUsd}
                    onChange={(e) => handleModalWholesaleUsd(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E6E4DF] rounded-md focus:border-amber-700 outline-none"
                  />
                </div>
              </div>

              {/* Precio al detal */}
              <div className="bg-white border border-amber-200 rounded-lg p-3 space-y-2">
                <span className="block text-xs font-semibold text-amber-900">
                  Precio al detal *
                </span>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-0.5">
                    Bolívares ({bsSym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={retailBs}
                    onChange={(e) => handleModalRetailBs(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-md focus:border-amber-700 outline-none"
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
                    required
                    value={retailUsd}
                    onChange={(e) => handleModalRetailUsd(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E6E4DF] rounded-md focus:border-amber-700 outline-none"
                  />
                </div>
              </div>

              {/* Precio base */}
              <div className="bg-white border border-[#E6E4DF] rounded-lg p-3 space-y-2">
                <span className="block text-xs font-semibold text-stone-800">
                  Precio base
                </span>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-0.5">
                    Dólares ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={baseUsd}
                    onChange={(e) => handleModalBaseUsd(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-md focus:border-amber-700 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-0.5">
                    Bolívares ({bsSym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={baseBs}
                    onChange={(e) => handleModalBaseBs(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E6E4DF] rounded-md focus:border-amber-700 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Live profit preview */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E6E4DF] text-xs">
              <div>
                <p className="text-stone-500">Ganancia al mayor</p>
                {modalLiveProfit.mayProfitUsd !== undefined ? (
                  <p
                    className={`font-mono font-semibold tabular-nums mt-0.5 ${
                      modalLiveProfit.mayProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatDualMoney(modalLiveProfit.mayProfitUsd).primary} (
                    {formatDualMoney(modalLiveProfit.mayProfitUsd).secondary}) ·{' '}
                    {modalLiveProfit.mayMarginPct.toFixed(0)}%
                  </p>
                ) : (
                  <p className="text-stone-400 mt-0.5">Sin definir</p>
                )}
              </div>
              <div>
                <p className="text-stone-500">Ganancia al detal</p>
                <p
                  className={`font-mono font-semibold tabular-nums mt-0.5 ${
                    modalLiveProfit.detProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatDualMoney(modalLiveProfit.detProfitUsd).primary} (
                  {formatDualMoney(modalLiveProfit.detProfitUsd).secondary}) ·{' '}
                  {modalLiveProfit.detMarginPct.toFixed(0)}%
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Panes por tanda *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={yieldUnits}
                onChange={(e) => setYieldUnits(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Panes en paquete *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={packSize}
                onChange={(e) => setPackSize(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Notas y descripción (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Receta tradicional de corteza crujiente"
              className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              {editing ? 'Guardar cambios' : 'Crear receta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick photo modal */}
      <Modal
        open={Boolean(photoTarget)}
        title={photoTarget ? `Foto de ${photoTarget.name}` : 'Cambiar foto'}
        onClose={() => setPhotoTarget(null)}
        maxWidthClass="max-w-sm"
      >
        {photoTarget && (
          <form onSubmit={handleSaveQuickPhoto} className="space-y-4">
            <div className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-[#E6E4DF] bg-stone-100">
              <ProductVisual
                name={photoTarget.name}
                category={photoTarget.category}
                imageUrl={photoUrlDraft || undefined}
                className="h-full w-full"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => quickFileInputRef.current?.click()}
                className="flex-1 py-2 text-xs font-semibold text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg"
              >
                Elegir foto
              </button>
              {photoUrlDraft && (
                <button
                  type="button"
                  onClick={() => setPhotoUrlDraft('')}
                  className="px-3 py-2 text-xs text-red-700 hover:bg-red-50 rounded-lg border border-red-200"
                >
                  Quitar
                </button>
              )}
              <input
                ref={quickFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleQuickPhotoFile}
                className="hidden"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
              <button
                type="button"
                onClick={() => setPhotoTarget(null)}
                className="px-4 py-2 text-xs font-medium text-stone-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg"
              >
                Guardar
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar receta"
        description={
          deleteTarget ? `¿Seguro que deseas eliminar la receta de "${deleteTarget.name}"?` : ''
        }
        confirmLabel="Eliminar"
        onConfirm={() => {
          if (deleteTarget) deleteProduct(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
