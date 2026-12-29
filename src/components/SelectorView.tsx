import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { ControlsDump, SelectorConfig, SmartProControl } from '../types/accounting';
import { createInitialSelectorConfig, SAMPLE_CONTROLS_DUMP } from '../utils/invoiceEngine';

interface SelectorViewProps {
  onNotify: (msg: string) => void;
}

const TARGET_KEYS = [
  'voucher_type',
  'document_number',
  'document_date',
  'customer_code',
  'invoice_series',
  'invoice_number',
  'invoice_date',
  'debit_account',
  'credit_account',
  'tax_account',
  'items_grid',
] as const;

export const SelectorView: React.FC<SelectorViewProps> = ({ onNotify }) => {
  const [dump, setDump] = useState<ControlsDump>(SAMPLE_CONTROLS_DUMP);
  const [selectorConfig, setSelectorConfig] = useState<SelectorConfig>(createInitialSelectorConfig);
  const [selectedTarget, setSelectedTarget] = useState<string>('invoice_number');
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [visibleOnly, setVisibleOnly] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const classNames = useMemo(() => {
    const set = new Set<string>();
    dump.controls.forEach((c) => {
      if (c.class_name) set.add(c.class_name);
    });
    return ['all', ...Array.from(set).sort()];
  }, [dump]);

  const filteredControls = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dump.controls.filter((ctrl) => {
      if (visibleOnly && !ctrl.visible) return false;
      if (classFilter !== 'all' && ctrl.class_name !== classFilter) return false;
      if (!q) return true;
      return (
        ctrl.class_name.toLowerCase().includes(q) ||
        ctrl.name.toLowerCase().includes(q) ||
        ctrl.text.toLowerCase().includes(q) ||
        String(ctrl.control_id ?? '').includes(q)
      );
    });
  }, [dump, query, classFilter, visibleOnly]);

  const handleUploadDump = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = JSON.parse(await file.text()) as Partial<ControlsDump>;
      if (!Array.isArray(parsed.controls)) {
        throw new Error('File JSON không có mảng "controls". Hãy dùng file xuất từ tools_dump_controls.py.');
      }
      const winRect = parsed.window_rectangle || { left: 0, top: 0, right: 1000, bottom: 700 };
      const normalizedControls: SmartProControl[] = parsed.controls.map((c) => {
        const rect = c.rectangle || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
        const winW = Math.max(1, winRect.right - winRect.left);
        const winH = Math.max(1, winRect.bottom - winRect.top);
        const rel = c.relative_rectangle || {
          x: rect.left - winRect.left,
          y: rect.top - winRect.top,
          w: Math.max(0, rect.right - rect.left),
          h: Math.max(0, rect.bottom - rect.top),
          rx: Number(((rect.left - winRect.left) / winW).toFixed(4)),
          ry: Number(((rect.top - winRect.top) / winH).toFixed(4)),
        };
        return {
          ...c,
          rectangle: {
            ...rect,
            width: rect.width ?? Math.max(0, rect.right - rect.left),
            height: rect.height ?? Math.max(0, rect.bottom - rect.top),
          },
          relative_rectangle: rel,
        };
      });
      setDump({
        window: parsed.window || 'NHẬP PHÁT SINH',
        pid: parsed.pid || 0,
        handle: parsed.handle || 0,
        class_name: parsed.class_name || '',
        backend: parsed.backend || 'win32',
        scan_method: parsed.scan_method || 'uploaded_dump',
        window_rectangle: winRect,
        control_count: normalizedControls.length,
        controls: normalizedControls,
      });
      onNotify(`Đã nạp ${normalizedControls.length} control từ ${file.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được file dump.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const assignControl = (ctrl: SmartProControl) => {
    const match: Record<string, string | number> = {};
    if (ctrl.class_name) match.class_name = ctrl.class_name;
    if (ctrl.control_id !== null && ctrl.control_id !== 0) match.control_id = ctrl.control_id;
    else if (ctrl.name) match.name = ctrl.name;

    const isGrid = selectedTarget === 'items_grid';
    setSelectorConfig((prev) => ({
      ...prev,
      window: {
        title_re: 'NHẬP PHÁT SINH',
        backend: dump.backend || 'win32',
      },
      controls: {
        ...prev.controls,
        [selectedTarget]: {
          match,
          relative_rect: {
            x: ctrl.relative_rectangle.x,
            y: ctrl.relative_rectangle.y,
            w: ctrl.relative_rectangle.w,
            h: ctrl.relative_rectangle.h,
            rx: ctrl.relative_rectangle.rx,
            ry: ctrl.relative_rectangle.ry,
          },
          ...(isGrid ? { offset_click: { dx: 28, dy: 28 } } : {}),
          tolerance_px: isGrid ? 32 : 24,
          preferred_method: isGrid ? 'grid_keyboard' : 'win32_control',
        },
        save_button: {},
      },
    }));
    onNotify(`Đã ánh xạ '${selectedTarget}' theo class_name + relative_rect (không lưu handle/PID).`);
  };

  const jsonOutput = JSON.stringify(selectorConfig, null, 2);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(jsonOutput);
    setCopied(true);
    onNotify('Đã sao chép config/smartpro_selectors.json.');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([jsonOutput], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smartpro_selectors.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const matchCountFor = (targetKey: string) => {
    const entry = selectorConfig.controls[targetKey];
    if (!entry?.match) return 0;
    return dump.controls.filter((c) => {
      if (entry.match?.class_name && c.class_name !== entry.match.class_name) return false;
      if (entry.match?.control_id !== undefined && c.control_id !== entry.match.control_id) return false;
      if (entry.match?.name && c.name !== entry.match.name) return false;
      return true;
    }).length;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Khảo sát &amp; Map Selector NHẬP PHÁT SINH
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Ưu tiên <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">class_name</code> +{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">control_id</code> +{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">relative_rect</code> (không ghi cứng{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">handle/PID</code>). Giữ{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">save_button: &#123;&#125;</code> trống.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input ref={fileRef} type="file" accept=".json" onChange={handleUploadDump} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Nạp smartpro_controls.json
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Tải selectors JSON
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md border border-rose-200 bg-rose-50 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="bg-slate-100/80 border border-slate-200 rounded-md px-4 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono">
          {dump.window} · backend={dump.backend} · method={dump.scan_method} ·{' '}
          {dump.control_count} control
        </span>
        {dump.scan_method === 'sample_schema_only' && (
          <span className="text-amber-800 font-medium">
            Đang hiển thị cấu trúc mẫu — chạy tools_dump_controls.py trên Windows rồi nạp JSON thật
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Đang gán cho:
              </label>
              <select
                value={selectedTarget}
                onChange={(e) => setSelectedTarget(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              >
                {TARGET_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k} (khớp: {matchCountFor(k)})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Lọc class, tên, control_id..."
                className="flex-1 min-w-[160px] px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
              >
                {classNames.map((cn) => (
                  <option key={cn} value={cn}>
                    {cn === 'all' ? 'Mọi class_name' : cn}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={visibleOnly}
                  onChange={(e) => setVisibleOnly(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700"
                />
                Chỉ visible
              </label>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[480px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3 py-2.5">class_name</th>
                  <th className="px-2.5 py-2.5">id</th>
                  <th className="px-2.5 py-2.5">handle*</th>
                  <th className="px-2.5 py-2.5">Nhãn / text</th>
                  <th className="px-2.5 py-2.5">rect tương đối (x,y,w,h)</th>
                  <th className="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredControls.map((ctrl, idx) => (
                  <tr key={`${ctrl.handle ?? idx}-${idx}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono text-slate-900 whitespace-nowrap">
                      {ctrl.class_name || '—'}
                    </td>
                    <td className="px-2.5 py-2.5 font-mono tabular-nums text-slate-700">
                      {ctrl.control_id ?? '—'}
                    </td>
                    <td className="px-2.5 py-2.5 font-mono tabular-nums text-slate-400">
                      {ctrl.handle ?? '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-slate-700 max-w-[160px] truncate" title={ctrl.name || ctrl.text}>
                      {ctrl.name || ctrl.text || <span className="text-slate-400">(trống)</span>}
                    </td>
                    <td className="px-2.5 py-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {ctrl.relative_rectangle.x}, {ctrl.relative_rectangle.y}, {ctrl.relative_rectangle.w},{' '}
                      {ctrl.relative_rectangle.h}
                      <span className="text-slate-400 ml-1.5">
                        ({(ctrl.relative_rectangle.rx * 100).toFixed(0)}%, {(ctrl.relative_rectangle.ry * 100).toFixed(0)}%)
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => assignControl(ctrl)}
                        className="px-2.5 py-1 text-xs font-medium text-teal-800 border border-teal-200 bg-teal-50 rounded hover:bg-teal-100 transition-colors cursor-pointer"
                      >
                        Gán vào {selectedTarget}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2 border-t border-slate-100 text-xs text-slate-500">
            * <code className="font-mono">handle</code> chỉ dùng để tham chiếu lúc quét, không bao giờ lưu vào file selector.
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              config/smartpro_selectors.json
            </h2>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 overflow-auto max-h-[520px]">
            {jsonOutput}
          </pre>
        </div>
      </div>
    </div>
  );
};
