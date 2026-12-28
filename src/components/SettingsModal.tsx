import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { useBakery } from '../context/BakeryContext';
import { ConfirmDialog, Modal } from './ConfirmModal';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const { state, updateSettings, startFromZero, importBackupJSON } = useBakery();
  const fileRef = useRef<HTMLInputElement>(null);

  const [bakeryName, setBakeryName] = useState(state.settings.bakeryName);
  const [currencySymbol, setCurrencySymbol] = useState(state.settings.currencySymbol);
  const [enableSecondary, setEnableSecondary] = useState(
    state.settings.enableSecondaryCurrency
  );
  const [secondarySymbol, setSecondarySymbol] = useState(
    state.settings.secondarySymbol
  );
  const [exchangeRate, setExchangeRate] = useState(String(state.settings.exchangeRate));
  const [defaultOpeningCash, setDefaultOpeningCash] = useState(
    String(state.settings.defaultOpeningCash)
  );
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBakeryName(state.settings.bakeryName);
    setCurrencySymbol(state.settings.currencySymbol);
    setEnableSecondary(state.settings.enableSecondaryCurrency);
    setSecondarySymbol(state.settings.secondarySymbol);
    setExchangeRate(String(state.settings.exchangeRate));
    setDefaultOpeningCash(String(state.settings.defaultOpeningCash));
  }, [open, state.settings]);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    updateSettings({
      bakeryName: bakeryName.trim() || 'Obrador',
      currencySymbol: currencySymbol.trim() || '$',
      enableSecondaryCurrency: enableSecondary,
      secondarySymbol: secondarySymbol.trim() || 'Bs.',
      exchangeRate: Math.max(0.01, parseFloat(exchangeRate.replace(',', '.')) || 1),
      defaultOpeningCash: Math.max(0, parseFloat(defaultOpeningCash.replace(',', '.')) || 0),
    });
    onClose();
  }

  function handleDownloadBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-obrador-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const ok = importBackupJSON(reader.result);
        if (ok) onClose();
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  return (
    <>
      <Modal
        open={open}
        title="Ajustes y respaldo"
        subtitle="Los datos se guardan localmente en este navegador."
        onClose={onClose}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Nombre de la panadería
            </label>
            <input
              type="text"
              value={bakeryName}
              onChange={(e) => setBakeryName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Moneda principal
              </label>
              <input
                type="text"
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                maxLength={5}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Fondo de caja inicial
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={defaultOpeningCash}
                onChange={(e) => setDefaultOpeningCash(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg border border-[#E6E4DF] p-3 space-y-3 bg-stone-50/70">
            <label className="flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSecondary}
                onChange={(e) => setEnableSecondary(e.target.checked)}
                className="h-4 w-4 accent-amber-700 rounded"
              />
              Mostrar moneda de referencia (ej. Bs.)
            </label>
            {enableSecondary && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">
                    Símbolo secundario
                  </label>
                  <input
                    type="text"
                    value={secondarySymbol}
                    onChange={(e) => setSecondarySymbol(e.target.value)}
                    maxLength={5}
                    className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-[#E6E4DF] rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">
                    Tasa (1 {currencySymbol} =)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#E6E4DF] rounded-lg outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#ECEAE4] space-y-2">
            <p className="text-xs font-medium text-stone-600">Respaldo de datos</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
              >
                <Upload className="h-3.5 w-3.5" />
                Importar JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Empezar de cero
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              Guardar ajustes
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmReset}
        title="Reiniciar registros en cero"
        description="Se borrarán las ventas, la producción, los movimientos y los cierres de caja, y el stock de insumos volverá a 0. Tus recetas, presentaciones, precios y tasa del dólar se conservan."
        confirmLabel="Empezar de cero"
        onConfirm={() => {
          startFromZero();
          onClose();
        }}
        onClose={() => setConfirmReset(false)}
      />
    </>
  );
};
