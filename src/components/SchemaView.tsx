import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Upload,
  XCircle,
} from 'lucide-react';
import { Invoice } from '../types/accounting';
import {
  checkDuplicates,
  formatMoneyVND,
  parseExcelBuffer,
  validateInvoice,
} from '../utils/invoiceEngine';

interface SchemaViewProps {
  invoices: Invoice[];
  setInvoices: React.Dispatch<React.SetStateAction<Invoice[]>>;
  selectedIndex: number;
  setSelectedIndex: (idx: number) => void;
  onNotify: (msg: string) => void;
  onSendToDryRun: (idx: number) => void;
}

export const SchemaView: React.FC<SchemaViewProps> = ({
  invoices,
  setInvoices,
  selectedIndex,
  setSelectedIndex,
  onNotify,
  onSendToDryRun,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pdf' | 'excel'>('all');
  const [detailTab, setDetailTab] = useState<'table' | 'json'>('table');
  const [uploadError, setUploadError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = invoices
    .map((inv, originalIndex) => ({ inv, originalIndex }))
    .filter(({ inv }) => sourceFilter === 'all' || inv.source_type === sourceFilter);

  const active = invoices[selectedIndex] || invoices[0] || null;

  const validCount = invoices.filter((i) => i.validation.valid).length;
  const errorCount = invoices.filter((i) => !i.validation.valid).length;
  const warningCount = invoices.filter((i) => i.validation.warnings.length > 0).length;

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError('');
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx')) {
        const buf = await file.arrayBuffer();
        const parsed = parseExcelBuffer(file.name, buf);
        setInvoices(parsed);
        setSelectedIndex(0);
        setSourceFilter('all');
        onNotify(`Đã nạp ${parsed.length} hóa đơn từ Excel (${file.name}).`);
      } else if (lower.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        const normalized: Invoice[] = list.map((item) => {
          const base = {
            source_type: (item.source_type === 'excel' ? 'excel' : 'pdf') as 'pdf' | 'excel',
            source_file: String(item.source_file || file.name),
            source_ref: String(item.source_ref || item.source_file || file.name),
            duplicate_key: String(item.duplicate_key || ''),
            invoice_series: String(item.invoice_series || ''),
            invoice_number: String(item.invoice_number || ''),
            invoice_date: String(item.invoice_date || ''),
            document_number: String(item.document_number || ''),
            seller_name: String(item.seller_name || ''),
            seller_tax_code: String(item.seller_tax_code || ''),
            buyer_name: String(item.buyer_name || ''),
            buyer_tax_code: String(item.buyer_tax_code || ''),
            subtotal: item.subtotal ?? null,
            vat_amount: item.vat_amount ?? null,
            discount: item.discount ?? null,
            total: item.total ?? null,
            items: Array.isArray(item.items) ? item.items : [],
            warnings: Array.isArray(item.warnings) ? item.warnings : [],
          };
          return { ...base, validation: validateInvoice(base) };
        });
        checkDuplicates(normalized);
        setInvoices(normalized);
        setSelectedIndex(0);
        setSourceFilter('all');
        onNotify(`Đã nạp ${normalized.length} hóa đơn từ JSON (${file.name}).`);
      } else {
        setUploadError('Chỉ hỗ trợ file .xlsx (Excel) hoặc .json (xuất từ PDF2Accounting).');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không thể đọc file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Schema chung PDF &amp; Excel
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Cùng một cấu trúc <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">invoice + items</code> kèm{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">source_type</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">source_ref</code> và cảnh báo thiếu MST, thiếu số HĐ, lệch tổng, trùng chứng từ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.json"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Nạp file .xlsx / .json
          </button>
          <a
            href="/downloads/mau_hoa_don.xlsx"
            download="mau_hoa_don.xlsx"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Excel mẫu
          </a>
        </div>
      </div>

      {uploadError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-md border border-rose-200 bg-rose-50 text-sm text-rose-800">
          <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Tổng hóa đơn</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {invoices.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            PDF {invoices.filter((i) => i.source_type === 'pdf').length} · Excel{' '}
            {invoices.filter((i) => i.source_type === 'excel').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Hợp lệ</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {validCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Đủ MST, số HĐ, dòng hàng</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Có cảnh báo</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700">
            {warningCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Lệch tổng hoặc trùng HĐ</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Cần kiểm tra lỗi</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-rose-700">
            {errorCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Chặn trước khi mô phỏng/nhập</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Danh sách hóa đơn đã chuẩn hóa</h2>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(['all', 'pdf', 'excel'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSourceFilter(mode)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceFilter === mode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'all' ? 'Tất cả' : mode === 'pdf' ? 'PDF' : 'Excel'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Nguồn &amp; tham chiếu</th>
                  <th className="px-3 py-2.5">Số HĐ</th>
                  <th className="px-3 py-2.5 text-right">Tổng tiền</th>
                  <th className="px-4 py-2.5">Kiểm tra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">
                      Không có hóa đơn phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filtered.map(({ inv, originalIndex }) => {
                    const isSelected = originalIndex === selectedIndex;
                    return (
                      <tr
                        key={`${inv.source_ref}-${originalIndex}`}
                        onClick={() => setSelectedIndex(originalIndex)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="text-xs font-medium text-slate-900 flex items-center gap-1.5">
                            {inv.source_type === 'excel' ? (
                              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            ) : (
                              <FileJson className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            )}
                            <span>{inv.source_type === 'excel' ? 'Excel' : 'PDF'}</span>
                            <span className="text-slate-300">·</span>
                            <span className="font-mono text-slate-500 truncate max-w-[180px]" title={inv.source_ref}>
                              {inv.source_ref}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 truncate max-w-[230px]">
                            {inv.seller_name || 'Chưa rõ người bán'}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                          {inv.invoice_number || <span className="text-rose-700">Thiếu số</span>}
                          <div className="text-slate-500 mt-0.5">{inv.invoice_date || '—'}</div>
                        </td>
                        <td className="px-3 py-3 align-top font-mono text-xs tabular-nums text-right text-slate-900 whitespace-nowrap">
                          {formatMoneyVND(inv.total)}
                        </td>
                        <td className="px-4 py-3 align-top whitespace-nowrap">
                          {!inv.validation.valid ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                              <XCircle className="w-3.5 h-3.5" />
                              Lỗi ({inv.validation.errors.length})
                            </span>
                          ) : inv.validation.warnings.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Cảnh báo ({inv.validation.warnings.length})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Hợp lệ
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {active ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Chi tiết HĐ {active.invoice_number || '(chưa có số)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    {active.source_type} · {active.source_ref}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setDetailTab('table')}
                      className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                        detailTab === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Bảng
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('json')}
                      className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                        detailTab === 'json' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      JSON
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSendToDryRun(selectedIndex)}
                    disabled={!active.validation.valid}
                    className="px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Mô phỏng dry-run
                  </button>
                </div>
              </div>

              {(active.validation.errors.length > 0 || active.validation.warnings.length > 0) && (
                <div className="px-4 py-3 border-b border-slate-200 space-y-1.5 bg-slate-50/70">
                  {active.validation.errors.map((err, i) => (
                    <div key={`e-${i}`} className="flex items-start gap-2 text-xs text-rose-800">
                      <XCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{err}</span>
                    </div>
                  ))}
                  {active.validation.warnings.map((warn, i) => (
                    <div key={`w-${i}`} className="flex items-start gap-2 text-xs text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{warn}</span>
                    </div>
                  ))}
                </div>
              )}

              {detailTab === 'table' ? (
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                    <div>
                      <span className="text-slate-500">Ký hiệu / Số CT</span>
                      <div className="font-mono text-slate-900 mt-0.5">
                        {active.invoice_series || '—'} / {active.document_number || '—'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Ngày hóa đơn</span>
                      <div className="font-mono text-slate-900 mt-0.5">
                        {active.invoice_date || '—'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">MST người bán</span>
                      <div className="font-mono text-slate-900 mt-0.5">
                        {active.seller_tax_code || <span className="text-rose-700">Thiếu</span>}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">MST người mua</span>
                      <div className="font-mono text-slate-900 mt-0.5">
                        {active.buyer_tax_code || <span className="text-rose-700">Thiếu</span>}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-500">duplicate_key</span>
                      <div className="font-mono text-slate-700 mt-0.5 break-all">
                        {active.duplicate_key || '— (chưa đủ trường tạo khóa)'}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-3">
                    <div className="text-xs font-semibold text-slate-700 mb-2">
                      Dòng hàng hóa ({active.items.length})
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-2.5 py-2">#</th>
                            <th className="px-2.5 py-2">Loại</th>
                            <th className="px-2.5 py-2">Tên hàng</th>
                            <th className="px-2.5 py-2 text-right">SL</th>
                            <th className="px-2.5 py-2 text-right">Thành tiền</th>
                            <th className="px-2.5 py-2 text-right">VAT</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {active.items.map((item) => (
                            <tr key={item.line_number}>
                              <td className="px-2.5 py-2 font-mono tabular-nums text-slate-500">
                                {item.line_number}
                              </td>
                              <td className="px-2.5 py-2 text-slate-600">{item.row_type}</td>
                              <td className="px-2.5 py-2 text-slate-900">{item.name}</td>
                              <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                {item.quantity}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                {formatMoneyVND(item.amount)}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-600">
                                {item.vat_rate || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-6 pt-2 border-t border-slate-100 text-xs font-mono tabular-nums">
                    <div>
                      <span className="font-sans text-slate-500 mr-2">Chưa thuế:</span>
                      <span className="text-slate-900">{formatMoneyVND(active.subtotal)}</span>
                    </div>
                    <div>
                      <span className="font-sans text-slate-500 mr-2">VAT:</span>
                      <span className="text-slate-900">{formatMoneyVND(active.vat_amount)}</span>
                    </div>
                    <div className="text-sm font-semibold">
                      <span className="font-sans font-medium text-slate-600 mr-2">Tổng cộng:</span>
                      <span className="text-slate-900">{formatMoneyVND(active.total)}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <pre className="p-4 text-xs font-mono leading-relaxed bg-slate-950 text-slate-100 overflow-auto max-h-[500px]">
                  {JSON.stringify(active, null, 2)}
                </pre>
              )}
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Chọn một hóa đơn bên trái để xem chi tiết.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
