import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { SchemaView } from './components/SchemaView';
import { SelectorView } from './components/SelectorView';
import { DryRunView } from './components/DryRunView';
import { SourceGuideView } from './components/SourceGuideView';
import { Invoice } from './types/accounting';
import { buildSampleInvoices } from './utils/invoiceEngine';

type TabKey = 'schema' | 'selectors' | 'dryrun' | 'source';

const NAV_ITEMS: Array<{ key: TabKey; label: string }> = [
  { key: 'schema', label: 'Dữ liệu & Kiểm tra' },
  { key: 'selectors', label: 'Selector Map' },
  { key: 'dryrun', label: 'Mô phỏng Dry-Run' },
  { key: 'source', label: 'Mã nguồn & Hướng dẫn' },
];

export default function App() {
  const initialInvoices = useMemo(() => buildSampleInvoices(), []);
  const [activeTab, setActiveTab] = useState<TabKey>('schema');
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [toast, setToast] = useState<string>('');

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? '' : prev));
    }, 2800);
  };

  const handleSendToDryRun = (idx: number) => {
    setSelectedIndex(idx);
    setActiveTab('dryrun');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('schema')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            AutoSmartPro
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium h-full">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-teal-700 text-teal-800'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/downloads/AutoSmartPro-updated.zip"
              download="AutoSmartPro-updated.zip"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Tải gói .ZIP
            </a>
          </div>
        </div>

        <nav className="md:hidden border-t border-slate-100 px-4 flex items-center gap-5 overflow-x-auto h-11 text-xs font-medium">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`h-full inline-flex items-center border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-7">
        {activeTab === 'schema' && (
          <SchemaView
            invoices={invoices}
            setInvoices={setInvoices}
            selectedIndex={selectedIndex}
            setSelectedIndex={setSelectedIndex}
            onNotify={notify}
            onSendToDryRun={handleSendToDryRun}
          />
        )}
        {activeTab === 'selectors' && <SelectorView onNotify={notify} />}
        {activeTab === 'dryrun' && (
          <DryRunView
            invoices={invoices}
            selectedIndex={selectedIndex}
            setSelectedIndex={setSelectedIndex}
            onNotify={notify}
          />
        )}
        {activeTab === 'source' && <SourceGuideView onNotify={notify} />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>AutoSmartPro · Công cụ kiểm thử &amp; thiết kế kịch bản SmartPro</span>
          <span>Mặc định an toàn: backend win32 · dry_run_default true · dừng trước khi lưu</span>
        </div>
      </footer>

      {toast && (
        <div className="fixed bottom-5 right-5 z-30 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg max-w-sm">
          {toast}
        </div>
      )}
    </div>
  );
}
