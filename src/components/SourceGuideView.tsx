import React, { useEffect, useState } from 'react';
import { Check, CheckSquare, Copy, Download, FileCode, Square } from 'lucide-react';
import projectFilesData from '../data/projectFiles.json';
import { ProjectFile } from '../types/accounting';

interface SourceGuideViewProps {
  onNotify: (msg: string) => void;
}

const projectFiles = projectFilesData as ProjectFile[];

const GIT_LOCAL_COMMANDS = `# 1. Pull bản mới nhất từ Git (hoặc clone repo AutoSmartPro)
git clone https://github.com/YOUR_ACCOUNT/AutoSmartPro.git
cd AutoSmartPro
git pull origin main

# 2. Tạo môi trường ảo và cài thư viện trên Windows PowerShell
py -3.12 -m venv .venv
.venv\\Scripts\\activate
python -m pip install --upgrade pip
pip install -r requirements.txt

# 3. Chạy kiểm thử đơn vị (17/17 test, không chạm SmartPro)
python -m unittest discover -s tests -v

# 4. Khảo sát cửa sổ NHẬP PHÁT SINH (mở SmartPro trước)
python tools_dump_controls.py --list-windows
python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto

# 5. Chạy thử ứng dụng (mặc định dry-run an toàn)
python main.py`;

const CHECKLIST_ITEMS = [
  { id: 'c1', phase: 'Git', text: 'Push gói AutoSmartPro lên GitHub, đổi tên remote nếu cần rồi pull về máy Windows' },
  { id: 'c2', phase: 'Cài đặt', text: 'Kích hoạt .venv và chạy pip install -r requirements.txt (có openpyxl>=3.1)' },
  { id: 'c3', phase: 'Unit Test', text: 'Chạy python -m unittest discover -s tests -v (17/17 test pass)' },
  { id: 'c4', phase: 'Khảo sát', text: 'Mở SmartPro đúng màn hình NHẬP PHÁT SINH rồi chạy python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto' },
  { id: 'c5', phase: 'Mapping', text: 'Cập nhật class_name, control_id, relative_rect vào config/smartpro_selectors.json (không ghi handle/PID)' },
  { id: 'c6', phase: 'Kịch bản', text: 'Thiết lập verify_field, input/select/search_select, lặp each, nhánh if và khối ngoại lệ try/on_error' },
  { id: 'c7', phase: 'Dry-Run', text: 'Nạp 1 hóa đơn mẫu (PDF hoặc Excel), giữ tick Mô phỏng và chạy kiểm tra log từng bước' },
  { id: 'c8', phase: 'Live Test', text: 'Chạy 1 hóa đơn test trên dữ liệu nháp SmartPro, không chạm chuột/phím cho tới khi script tự dừng' },
  { id: 'c9', phase: 'Đối chiếu', text: 'Mở screenshots/before_save_<SốHĐ>.png đối chiếu 100% số tiền, MST, TK Nợ/Có trước khi lưu tay' },
];

export const SourceGuideView: React.FC<SourceGuideViewProps> = ({ onNotify }) => {
  const [selectedPath, setSelectedPath] = useState<string>('pdf2accounting/automation/runner.py');
  const [copied, setCopied] = useState(false);
  const [copiedGit, setCopiedGit] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('autosmartpro_checklist_v1') || '{}');
    } catch {
      return {};
    }
  });

  useEffect(() => {
    localStorage.setItem('autosmartpro_checklist_v1', JSON.stringify(checkedIds));
  }, [checkedIds]);

  const activeFile = projectFiles.find((f) => f.path === selectedPath) || projectFiles[0];
  const completedCount = CHECKLIST_ITEMS.filter((item) => checkedIds[item.id]).length;

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    onNotify(`Đã sao chép ${activeFile.path}`);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyGit = async () => {
    await navigator.clipboard.writeText(GIT_LOCAL_COMMANDS);
    setCopiedGit(true);
    onNotify('Đã sao chép bộ lệnh Git Pull / Install / Run Local.');
    setTimeout(() => setCopiedGit(false), 1800);
  };

  const handleDownloadFile = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop() || 'file.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Mã nguồn AutoSmartPro &amp; Hướng dẫn Git / Local
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Toàn bộ {projectFiles.length} file đã kiểm thử cú pháp và chạy 17/17 unit test Python. Tải{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">AutoSmartPro-updated.zip</code> để push lên Git và pull về chạy local trên Windows.
          </p>
        </div>

        <a
          href="/downloads/AutoSmartPro-updated.zip"
          download="AutoSmartPro-updated.zip"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Tải AutoSmartPro.ZIP
        </a>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Lệnh Pull từ Git, cài đặt và chạy thử trên Windows PowerShell
          </h2>
          <button
            type="button"
            onClick={handleCopyGit}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {copiedGit ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedGit ? 'Đã chép' : 'Sao chép lệnh'}
          </button>
        </div>
        <pre className="p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 overflow-auto">
          {GIT_LOCAL_COMMANDS}
        </pre>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Danh sách file ({projectFiles.length})</h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-[520px] overflow-auto">
            {projectFiles.map((file) => {
              const active = file.path === selectedPath;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                    active ? 'bg-teal-50 text-teal-900 font-medium' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileCode className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span className="font-mono truncate">{file.path}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                    {file.size}B
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
            <span className="font-mono text-xs font-medium text-slate-900">
              {activeFile?.path}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Đã chép' : 'Sao chép'}
              </button>
              <button
                type="button"
                onClick={handleDownloadFile}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Tải file này
              </button>
            </div>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 overflow-auto max-h-[520px]">
            {activeFile?.content}
          </pre>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Quy trình test 1 hóa đơn mẫu (Dry-run → Thao tác thật)
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {completedCount}/{CHECKLIST_ITEMS.length} bước hoàn tất
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {CHECKLIST_ITEMS.map((item) => {
            const done = !!checkedIds[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCheckedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {done ? (
                  <CheckSquare className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                )}
                <div className="text-sm flex-1">
                  <span className="text-xs font-medium text-slate-500 mr-2">{item.phase} ·</span>
                  <span className={done ? 'line-through text-slate-400' : 'text-slate-900'}>
                    {item.text}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
