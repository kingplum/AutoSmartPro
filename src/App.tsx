import { Download } from 'lucide-react';

const FILES = [
  'main.py',
  'tools_dump_controls.py',
  'requirements.txt',
  'README.md',
  'AutoSmartPro/',
  '  __init__.py',
  '  automation/  (runner.py, selectors.py, smartpro.py)',
  '  core/        (excel_reader.py, parser.py, pdf_reader.py, pipeline.py, validator.py, zip_manager.py)',
  '  ui/          (app.py)',
  'config/        (settings.json, smartpro_selectors.json)',
  'scenarios/     (smartpro_entry.json)',
  'tests/         (test_excel_reader.py, test_runner.py, test_selectors.py, test_validator.py)',
];

export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
      <section className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AutoSmartPro
          </h1>
          <p className="text-sm text-slate-600">
            Cấu trúc dự án Python đã được đưa thẳng ra thư mục gốc (không còn lồng <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">AutoSmartPro/AutoSmartPro/</code>).
          </p>
        </div>

        <pre className="p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 rounded-md overflow-x-auto">
          {FILES.join('\n')}
        </pre>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/downloads/AutoSmartPro-updated.zip"
            download="AutoSmartPro-updated.zip"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Tải AutoSmartPro.ZIP
          </a>
          <a
            href="/downloads/mau_hoa_don.xlsx"
            download="mau_hoa_don.xlsx"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Tải Excel mẫu
          </a>
        </div>
      </section>
    </main>
  );
}
