import React, { useEffect, useState } from 'react';
import { Check, CheckSquare, Copy, Download, FileCode, Square } from 'lucide-react';
import projectFilesData from '../data/projectFiles.json';
import { ProjectFile } from '../types/accounting';

interface SourceGuideViewProps {
  onNotify: (msg: string) => void;
}

const projectFiles = projectFilesData as ProjectFile[];

const CHECKLIST_ITEMS = [
  { id: 'c1', phase: 'Chuẩn bị', text: 'Cài bổ sung openpyxl>=3.1 qua pip install -r requirements.txt' },
  { id: 'c2', phase: 'Unit Test', text: 'Chạy python -m unittest discover -s tests -v (12/12 test pass)' },
  { id: 'c3', phase: 'Khảo sát', text: 'Mở SmartPro đúng màn hình NHẬP PHÁT SINH (cùng mức quyền với PDF2Accounting)' },
  { id: 'c4', phase: 'Khảo sát', text: 'Chạy python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto' },
  { id: 'c5', phase: 'Mapping', text: 'Cập nhật class_name, control_id, relative_rect vào config/smartpro_selectors.json (không ghi handle/PID)' },
  { id: 'c6', phase: 'Dry-Run', text: 'Nạp 1 hóa đơn mẫu (PDF hoặc Excel), xác nhận không có lỗi MST/số HĐ/lệch tổng/trùng HĐ' },
  { id: 'c7', phase: 'Dry-Run', text: 'Giữ tick Mô phỏng, bỏ tick Cho phép thao tác thật → chạy kiểm tra log từng dòng hàng & screenshot' },
  { id: 'c8', phase: 'Live Test', text: 'Chạy 1 hóa đơn test trên dữ liệu nháp SmartPro, không chạm chuột/phím cho tới khi script tự dừng' },
  { id: 'c9', phase: 'Đối chiếu', text: 'Mở screenshots/before_save_<SốHĐ>.png đối chiếu 100% số tiền, MST, TK Nợ/Có trước khi lưu tay' },
];

export const SourceGuideView: React.FC<SourceGuideViewProps> = ({ onNotify }) => {
  const [selectedPath, setSelectedPath] = useState<string>('pdf2accounting/core/excel_reader.py');
  const [copied, setCopied] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('pdf2acc_checklist_v1') || '{}');
    } catch {
      return {};
    }
  });

  useEffect(() => {
    localStorage.setItem('pdf2acc_checklist_v1', JSON.stringify(checkedIds));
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
            Mã nguồn đã cập nhật &amp; Checklist kiểm thử
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Toàn bộ {projectFiles.length} file đã kiểm thử cú pháp và chạy 12/12 unit test Python. Tải từng file hoặc trọn bộ{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">PDF2Accounting-updated.zip</code> để đưa thẳng vào repo Git trên Windows.
          </p>
        </div>

        <a
          href="/downloads/PDF2Accounting-updated.zip"
          download="PDF2Accounting-updated.zip"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Tải toàn bộ gói .ZIP
        </a>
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
