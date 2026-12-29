import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import projectFilesData from '../data/projectFiles.json';
import { Invoice, ProjectFile } from '../types/accounting';
import { simulateScenario } from '../utils/invoiceEngine';

interface DryRunViewProps {
  invoices: Invoice[];
  selectedIndex: number;
  setSelectedIndex: (idx: number) => void;
  onNotify?: (msg: string) => void;
}

const projectFiles = projectFilesData as ProjectFile[];

type ScenarioObj = {
  name?: string;
  version?: number;
  window_title_re?: string;
  description?: string;
  actions: Array<Record<string, unknown>>;
};

const QUICK_BLOCKS: Array<{
  label: string;
  group: string;
  action: Record<string, unknown>;
}> = [
  {
    label: 'Xác nhận ô nhập',
    group: 'assert',
    action: {
      action: 'verify_field',
      target: 'invoice_number',
      match_mode: 'equals',
      value: '${invoice.invoice_number}',
      require_visible: true,
    },
  },
  {
    label: 'Input + verify',
    group: 'input',
    action: {
      action: 'input',
      target: 'document_number',
      value: '${invoice.document_number}',
      clear_first: true,
      verify_after: true,
    },
  },
  {
    label: 'Select ComboBox',
    group: 'input',
    action: {
      action: 'select',
      target: 'voucher_type',
      by: 'text',
      value: 'PNK',
    },
  },
  {
    label: 'Search mã KH',
    group: 'input',
    action: {
      action: 'search_select',
      target: 'customer_code',
      query: '${invoice.seller_tax_code}',
      search_key: 'ENTER',
      confirm_key: 'ENTER',
      wait_sec: 0.5,
    },
  },
  {
    label: 'Rẽ nhánh If',
    group: 'branch',
    action: {
      action: 'if',
      condition: { field: '${invoice.discount}', op: 'gt', value: '0' },
      then: [{ action: 'log', message: 'Có chiết khấu tổng: ${invoice.discount}' }],
      else: [{ action: 'log', message: 'Không có chiết khấu tổng.' }],
    },
  },
  {
    label: 'Ngoại lệ Try',
    group: 'exception',
    action: {
      action: 'try',
      max_retries: 1,
      retry_delay_sec: 0.4,
      on_fail: 'stop',
      screenshot_on_error: true,
      error_screenshot: 'err_${invoice.invoice_number}',
      actions: [{ action: 'verify_field', target: 'customer_code', match_mode: 'not_empty' }],
      on_error: [{ action: 'log', message: 'NGOẠI LỆ: cần người dùng kiểm tra mã KH thủ công.' }],
    },
  },
];

export const DryRunView: React.FC<DryRunViewProps> = ({
  invoices,
  selectedIndex,
  setSelectedIndex,
  onNotify,
}) => {
  const defaultScenarioText = useMemo(() => {
    const file = projectFiles.find((f) => f.path === 'scenarios/smartpro_entry.json');
    return file?.content || '{"window_title_re":"NHẬP PHÁT SINH","actions":[]}';
  }, []);

  const [scenarioText, setScenarioText] = useState<string>(defaultScenarioText);
  const [stepLimit, setStepLimit] = useState<number>(999);
  const [copied, setCopied] = useState(false);

  const { scenarioJson, parseError } = useMemo<{ scenarioJson: ScenarioObj; parseError: string }>(() => {
    try {
      const parsed = JSON.parse(scenarioText) as ScenarioObj;
      if (!Array.isArray(parsed.actions)) {
        return {
          scenarioJson: { window_title_re: 'NHẬP PHÁT SINH', actions: [] },
          parseError: 'JSON phải có mảng "actions".',
        };
      }
      return { scenarioJson: parsed, parseError: '' };
    } catch (err) {
      return {
        scenarioJson: { window_title_re: 'NHẬP PHÁT SINH', actions: [] },
        parseError: err instanceof Error ? err.message : 'JSON kịch bản không hợp lệ.',
      };
    }
  }, [scenarioText]);

  const active = invoices[selectedIndex] || invoices[0] || null;
  const allSteps = useMemo(() => {
    if (!active) return [];
    return simulateScenario(scenarioJson, active);
  }, [scenarioJson, active]);

  const visibleSteps = allSteps.slice(0, stepLimit);

  const appendBlock = (block: Record<string, unknown>, label: string) => {
    try {
      const parsed = JSON.parse(scenarioText) as ScenarioObj;
      const list = Array.isArray(parsed.actions) ? [...parsed.actions] : [];
      // Insert before final screenshot / stop log if present
      const screenshotIdx = list.findIndex((item) => item.action === 'screenshot');
      const insertAt = screenshotIdx >= 0 ? screenshotIdx : list.length;
      list.splice(insertAt, 0, block);
      parsed.actions = list;
      setScenarioText(JSON.stringify(parsed, null, 2));
      setStepLimit(999);
      onNotify?.(`Đã chèn bước '${label}' trước khi chụp màn hình/dừng.`);
    } catch {
      onNotify?.('JSON hiện tại đang lỗi cú pháp, hãy sửa hoặc nhấn Khôi phục mẫu.');
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(scenarioText);
    setCopied(true);
    onNotify?.('Đã sao chép scenarios/smartpro_entry.json');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([scenarioText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smartpro_entry.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const rowClassFor = (kind: string) => {
    if (kind === 'screenshot') return 'bg-teal-50/70';
    if (kind === 'skip') return 'bg-slate-50 text-slate-500';
    if (kind === 'exception') return 'bg-amber-50/70';
    if (kind === 'assert') return 'bg-sky-50/50';
    if (kind === 'branch') return 'bg-indigo-50/40';
    return '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Thiết kế &amp; Mô phỏng Kịch bản Dry-Run
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Hỗ trợ xác nhận ô nhập (<code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">verify_field</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">wait_for_control</code>), nhập liệu (
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">input</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">select</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">search_select</code>), lặp{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">each</code>, rẽ nhánh{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">if</code> và bắt ngoại lệ{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">try/on_error</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-md shrink-0">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span className="font-medium">
            dry_run_default: true · chặn retry save_button · dừng trước lưu
          </span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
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
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            Từ bước 1
          </button>
          <button
            type="button"
            onClick={() => setStepLimit((prev) => Math.min(allSteps.length, prev + 1))}
            disabled={stepLimit >= allSteps.length}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            +1 bước
          </button>
          <button
            type="button"
            onClick={() => setStepLimit(allSteps.length)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Chạy ({allSteps.length} bước)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-medium text-slate-500 mr-1">Chèn nhanh bước mẫu:</span>
          {QUICK_BLOCKS.map((blk) => (
            <button
              key={blk.label}
              type="button"
              onClick={() => appendBlock(blk.action, blk.label)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 text-slate-700 rounded hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3 text-teal-700" />
              {blk.label}
            </button>
          ))}
        </div>
      </div>

      {parseError && (
        <div className="p-3 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-800 font-mono">
          Lỗi cú pháp JSON: {parseError}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Nhật ký dry-run ({visibleSteps.length}/{allSteps.length})
            </h2>
            <span className="text-xs text-slate-500 font-mono">backend=win32</span>
          </div>
          {active && !active.validation.valid && (
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-800">
              Lưu ý: hóa đơn đang có lỗi kiểm tra bắt buộc — trong app Windows, AutoSmartPro sẽ chặn chạy cho đến khi sửa lỗi.
            </div>
          )}
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-auto">
            {visibleSteps.map((step) => (
              <div
                key={step.index}
                className={`px-4 py-2.5 flex items-start gap-3 text-xs ${rowClassFor(step.kind)}`}
              >
                <span className="font-mono tabular-nums text-slate-400 w-6 shrink-0 text-right pt-0.5">
                  {step.index}
                </span>
                <span className="font-mono text-[11px] text-slate-500 w-24 shrink-0 pt-0.5 truncate" title={step.action}>
                  {step.action}
                </span>
                <span className="font-mono text-slate-900 break-words flex-1 whitespace-pre-wrap flex items-start gap-1.5">
                  {step.kind === 'screenshot' && (
                    <Camera className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                  )}
                  <span>{step.detail}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              scenarios/smartpro_entry.json (chỉnh sửa trực tiếp)
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setScenarioText(defaultScenarioText);
                  setStepLimit(999);
                  onNotify?.('Đã khôi phục kịch bản mặc định AutoSmartPro v3.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Mẫu gốc
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Đã chép' : 'Sao chép'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                Tải JSON
              </button>
            </div>
          </div>
          <textarea
            value={scenarioText}
            onChange={(e) => setScenarioText(e.target.value)}
            spellCheck={false}
            className="w-full h-[540px] p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 focus:outline-none resize-y"
          />
        </div>
      </div>
    </div>
  );
};
