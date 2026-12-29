import React, { useMemo, useState } from 'react';
import { Camera, Play, ShieldCheck } from 'lucide-react';
import projectFilesData from '../data/projectFiles.json';
import { Invoice, ProjectFile } from '../types/accounting';
import { simulateScenario } from '../utils/invoiceEngine';

interface DryRunViewProps {
  invoices: Invoice[];
  selectedIndex: number;
  setSelectedIndex: (idx: number) => void;
}

const projectFiles = projectFilesData as ProjectFile[];

export const DryRunView: React.FC<DryRunViewProps> = ({
  invoices,
  selectedIndex,
  setSelectedIndex,
}) => {
  const scenarioFile = projectFiles.find((f) => f.path === 'scenarios/smartpro_entry.json');
  const scenarioJson = useMemo(() => {
    try {
      return JSON.parse(scenarioFile?.content || '{"actions":[]}');
    } catch {
      return { actions: [] };
    }
  }, [scenarioFile]);

  const active = invoices[selectedIndex] || invoices[0] || null;
  const [stepLimit, setStepLimit] = useState<number>(999);

  const allSteps = useMemo(() => {
    if (!active) return [];
    return simulateScenario(scenarioJson, active);
  }, [scenarioJson, active]);

  const visibleSteps = allSteps.slice(0, stepLimit);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Mô phỏng kịch bản Dry-Run
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Xem chính xác trình tự thao tác từ <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">scenarios/smartpro_entry.json</code>, gồm vòng lặp{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">each</code> trên <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">invoice.items</code>, phím điều hướng lưới và chụp{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">screenshot</code> trước bước lưu.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-md shrink-0">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span className="font-medium">
            dry_run_default: true · allow_live_automation_default: false · Dừng trước khi lưu
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-lg p-4">
        <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
          Hóa đơn mô phỏng:
        </label>
        <select
          value={selectedIndex}
          onChange={(e) => {
            setSelectedIndex(Number(e.target.value));
            setStepLimit(999);
          }}
          className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 flex-1 min-w-[240px]"
        >
          {invoices.map((inv, idx) => (
            <option key={`${inv.source_ref}-${idx}`} value={idx}>
              [{inv.source_type.toUpperCase()}] {inv.invoice_number || '(thiếu số HĐ)'} —{' '}
              {inv.source_ref} ({inv.validation.valid ? 'Hợp lệ' : 'Có lỗi'})
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setStepLimit(1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          Từ bước 1
        </button>
        <button
          type="button"
          onClick={() => setStepLimit((prev) => Math.min(allSteps.length, prev + 1))}
          disabled={stepLimit >= allSteps.length}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
        >
          +1 bước
        </button>
        <button
          type="button"
          onClick={() => setStepLimit(allSteps.length)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 cursor-pointer whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" />
          Chạy toàn bộ ({allSteps.length} bước)
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Nhật ký thực thi dry-run ({visibleSteps.length}/{allSteps.length})
            </h2>
            <span className="text-xs text-slate-500 font-mono">backend=win32</span>
          </div>
          {active && !active.validation.valid && (
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-800">
              Lưu ý: hóa đơn này đang có lỗi kiểm tra bắt buộc — trong ứng dụng Windows, WorkflowRunner sẽ chặn chạy cho đến khi sửa lỗi dữ liệu.
            </div>
          )}
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-auto">
            {visibleSteps.map((step) => (
              <div
                key={step.index}
                className={`px-4 py-2.5 flex items-start gap-3 text-xs ${
                  step.kind === 'screenshot'
                    ? 'bg-teal-50/70'
                    : step.kind === 'skip'
                    ? 'bg-slate-50 text-slate-500'
                    : ''
                }`}
              >
                <span className="font-mono tabular-nums text-slate-400 w-7 shrink-0 text-right pt-0.5">
                  {step.index}
                </span>
                <span className="font-mono text-[11px] text-slate-500 w-24 shrink-0 pt-0.5">
                  {step.action}
                </span>
                <span className="font-mono text-slate-900 break-words flex-1 flex items-start gap-1.5">
                  {step.kind === 'screenshot' && <Camera className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />}
                  <span>{step.detail}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              scenarios/smartpro_entry.json
            </h2>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 overflow-auto max-h-[540px]">
            {scenarioFile?.content || ''}
          </pre>
        </div>
      </div>
    </div>
  );
};
