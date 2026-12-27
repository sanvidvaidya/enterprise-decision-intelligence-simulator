import React, { useMemo, useRef, useState } from 'react';
import { UploadCloud, Download, Check, AlertCircle, X, RefreshCw, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { buildDataset, parseAccounts, type ImportResult, type UploadedDataset } from '../lib/importAccounts';
import { startOfToday } from '../lib/riskEngine';
import { usd } from '../lib/format';

interface EnterpriseDataUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportData: (dataset: UploadedDataset) => void;
  onResetToDemo: () => void;
  isUsingCustomData: boolean;
}

/** Example rows with renewal dates counted from today, so they never go stale. */
function exampleCsv(): string {
  const inDays = (n: number) => new Date(startOfToday().getTime() + n * 86_400_000).toISOString().slice(0, 10);
  return `customer_name,industry,segment,region,annual_contract_value,renewal_date,seats_purchased,active_users,previous_active_users,critical_tickets,account_manager
Example Northgate Clinics,Healthcare,Enterprise,Europe,"$120,000",${inDays(24)},400,90,140,2,Sam Example
Example Harbour Freight,Logistics,Mid-Market,North America,48000,${inDays(80)},150,70,85,0,Alex Example
Example Pine Studios,Media,SMB,Asia Pacific,16500,${inDays(200)},40,37,36,0,Sam Example`;
}

export const EnterpriseDataUploadModal: React.FC<EnterpriseDataUploadModalProps> = ({
  isOpen,
  onClose,
  onImportData,
  onResetToDemo,
  isUsingCustomData,
}) => {
  const [activeTab, setActiveTab] = useState<'FILE' | 'PASTE'>('FILE');
  const [rawText, setRawText] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { result, parseError } = useMemo((): { result: ImportResult | null; parseError: string | null } => {
    if (!rawText.trim()) return { result: null, parseError: null };
    try {
      return { result: buildDataset(parseAccounts(rawText), startOfToday()), parseError: null };
    } catch (err) {
      return { result: null, parseError: err instanceof Error ? err.message : 'This file could not be read.' };
    }
  }, [rawText]);

  if (!isOpen) return null;

  const ready = result?.dataset.customers ?? [];
  const contracts = result?.dataset.contracts ?? [];

  const handleDownloadCsvTemplate = () => {
    const url = URL.createObjectURL(new Blob([exampleCsv()], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'accounts_template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (file: File) => {
    setFileName(file.name);
    try {
      setRawText(await file.text());
    } catch {
      toast.error('This file could not be read.');
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(e.type !== 'dragleave');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files[0]) void handleFileUpload(e.dataTransfer.files[0]);
  };

  const handleConfirmImport = () => {
    if (!result || ready.length === 0) return;
    onImportData(result.dataset);
    setRawText('');
    setFileName(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        role="dialog"
        aria-modal="true"
        aria-label="Try your own accounts"
        className="apple-cockpit-card w-full max-w-2xl bg-[#fbf8f1] border border-[#d6c8ad] shadow-2xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 border-b border-[#ded2ba] flex items-center justify-between bg-[#f4ece0]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-600 to-amber-600 flex items-center justify-center text-white shadow-sm">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold font-display text-[#2d251e] tracking-tight">
                Try your own accounts
              </h2>
              <p className="text-xs text-[#786c5c] font-sans">
                Your file is read in this browser and never sent anywhere.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-[#ece3cf] hover:bg-[#ded2ba] text-[#5e5346] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Method Tabs */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 p-1 rounded-full bg-[#e4dac4]/80 border border-[#d6c8ad]/60 text-xs font-semibold">
              <button
                onClick={() => setActiveTab('FILE')}
                className={`px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                  activeTab === 'FILE'
                    ? 'bg-white text-orange-600 shadow-xs'
                    : 'text-[#5e5346] hover:text-[#2d251e]'
                }`}
              >
                Choose a file
              </button>
              <button
                onClick={() => setActiveTab('PASTE')}
                className={`px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                  activeTab === 'PASTE'
                    ? 'bg-white text-orange-600 shadow-xs'
                    : 'text-[#5e5346] hover:text-[#2d251e]'
                }`}
              >
                Paste text
              </button>
            </div>

            <button
              onClick={handleDownloadCsvTemplate}
              className="flex items-center gap-1.5 text-xs font-semibold text-orange-700 hover:text-orange-800 bg-orange-50 hover:bg-orange-100/80 px-3 py-1.5 rounded-full border border-orange-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download a template</span>
            </button>
          </div>

          {/* TAB 1: File Drop Zone */}
          {activeTab === 'FILE' && (
            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                dragActive 
                  ? 'border-orange-500 bg-orange-50/50' 
                  : 'border-[#ded2ba] hover:border-orange-400 bg-[#f8f3e8]/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileUpload(e.target.files[0]);
                  }
                }}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center mx-auto mb-3">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#2d251e] font-display">
                {fileName ? fileName : 'Click to choose a file, or drop it here'}
              </p>
              <p className="text-xs text-[#786c5c] font-sans mt-1">
                CSV or JSON. Each account needs customer_name, annual_contract_value (US dollars) and renewal_date. The template shows the optional columns.
              </p>
            </div>
          )}

          {/* TAB 2: Paste Raw Content */}
          {activeTab === 'PASTE' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#786c5c]">
                <span>Paste CSV rows or JSON array</span>
                <button
                  onClick={() => {
                    setRawText(exampleCsv());
                  }}
                  className="text-orange-600 font-semibold hover:underline cursor-pointer"
                >
                  Use an example
                </button>
              </div>
              <textarea
                aria-label="Account data"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="customer_name,industry,segment,annual_contract_value,renewal_date..."
                className="w-full h-36 p-3 rounded-2xl bg-white border border-[#ded2ba] font-mono text-xs text-[#2d251e] focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          )}

          {/* Parse Errors */}
          {parseError && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {result && (
            <div className="space-y-3 text-xs">
              <p className="font-bold text-[#2d251e]">
                {ready.length} account{ready.length === 1 ? '' : 's'} ready, {usd(contracts.reduce((sum, c) => sum + c.annual_contract_value, 0))} a year.
                {result.errors.length > 0 && ` ${result.errors.length} left out.`}
              </p>
              {result.errors.length > 0 && (
                <ul className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1 max-h-32 overflow-y-auto">
                  {result.errors.map((e) => <li key={e}>{e}</li>)}
                </ul>
              )}
              {result.warnings.length > 0 && (
                <ul className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                  {result.warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              )}
              {ready.length > 0 && (
                <div className="max-h-40 overflow-auto border border-[#ded2ba] rounded-xl bg-white">
                  <table className="w-full text-left">
                    <thead className="bg-[#f8f3e8] text-[#5e5346]">
                      <tr><th className="p-2">Account</th><th className="p-2">Yearly contract</th><th className="p-2">Renewal</th><th className="p-2">Manager</th></tr>
                    </thead>
                    <tbody>
                      {ready.map((c, i) => (
                        <tr key={c.customer_id} className="border-t border-[#f4ece0]">
                          <td className="p-2 font-semibold text-[#2d251e]">{c.customer_name}</td>
                          <td className="p-2 font-mono">${contracts[i].annual_contract_value.toLocaleString()}</td>
                          <td className="p-2 font-mono">{contracts[i].renewal_date}</td>
                          <td className="p-2">{result.dataset.accountManagers.find((m) => m.account_manager_id === c.account_manager_id)?.full_name ?? 'Not given'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-6 border-t border-[#ded2ba] bg-[#f4ece0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {isUsingCustomData ? (
            <button
              onClick={() => {
                onResetToDemo();
                onClose();
              }}
              className="text-xs font-semibold text-[#786c5c] hover:text-[#2d251e] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Remove my data and show the sample</span>
            </button>
          ) : (
            <div className="text-xs text-[#8f8270] font-sans">
              You are viewing the sample accounts.
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-full text-xs font-semibold text-[#5e5346] hover:bg-[#ece3cf] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmImport}
              disabled={ready.length === 0}
              className={`px-5 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-sm ${
                ready.length > 0
                  ? 'bg-gradient-to-r from-orange-600 to-amber-600 text-white hover:opacity-95 shadow-orange-600/20'
                  : 'bg-[#ded2ba] text-[#8f8270] cursor-not-allowed'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{ready.length ? `Score ${ready.length} account${ready.length === 1 ? '' : 's'}` : 'Score accounts'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
