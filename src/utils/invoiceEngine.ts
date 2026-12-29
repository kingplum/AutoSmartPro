import * as XLSX from 'xlsx';
import {
  ControlsDump,
  DryRunStep,
  Invoice,
  InvoiceItem,
  RowType,
  SelectorConfig,
} from '../types/accounting';

function normHeader(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const HEADER_ALIASES: Record<string, string[]> = {
  document_number: ['so ct', 'so chung tu', 'document number', 'voucher no', 'so c tu'],
  invoice_series: ['ky hieu', 'seri', 'seri hd', 'mau so ky hieu', 'invoice series', 'series'],
  invoice_number: ['so hd', 'so hoa don', 'invoice number', 'invoice no', 'so'],
  invoice_date: ['ngay hd', 'ngay hoa don', 'invoice date', 'ngay'],
  seller_name: ['ten nguoi ban', 'nguoi ban', 'nha cung cap', 'seller name', 'supplier'],
  seller_tax_code: ['mst ban', 'mst nguoi ban', 'ma so thue ban', 'ma so thue nguoi ban', 'seller tax code'],
  buyer_name: ['ten nguoi mua', 'nguoi mua', 'khach hang', 'buyer name', 'customer'],
  buyer_tax_code: ['mst mua', 'mst nguoi mua', 'ma so thue mua', 'ma so thue nguoi mua', 'buyer tax code'],
  line_number: ['stt', 'line number', 'dong'],
  row_type: ['loai dong', 'tinh chat', 'row type', 'nature'],
  name: ['ten hang', 'ten hang hoa', 'hang hoa dich vu', 'dien giai', 'name', 'item name', 'description'],
  unit: ['dvt', 'don vi tinh', 'unit'],
  quantity: ['sl', 'so luong', 'quantity', 'qty'],
  unit_price: ['don gia', 'unit price', 'price'],
  discount_amount: ['chiet khau', 'tien chiet khau', 'ck', 'discount amount', 'discount line'],
  vat_rate: ['thue suat', 'vat rate', 'vat', 'ts gtgt', 'thue gtgt'],
  amount: ['thanh tien', 'tien hang dong', 'amount', 'line amount'],
  subtotal: ['tong tien chua thue', 'tien hang', 'chua thue', 'subtotal', 'cong tien hang'],
  discount: ['tong tien chiet khau', 'tong chiet khau', 'invoice discount'],
  vat_amount: ['tien thue', 'tong tien thue', 'tien thue gtgt', 'vat amount', 'thue'],
  total: ['tong tien thanh toan', 'tong thanh toan', 'tong tien', 'total', 'grand total'],
};

function parseNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  let text = String(value).replace(/[^\d,.-]/g, '').trim();
  if (!text || text === '-' || text === '.' || text === ',') return null;
  if (text.includes(',') && text.includes('.')) {
    if (text.lastIndexOf(',') > text.lastIndexOf('.')) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
  } else if (text.includes('.')) {
    const parts = text.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      text = text.replace(/\./g, '');
    }
  } else if (text.includes(',')) {
    const parts = text.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      text = text.replace(/,/g, '');
    } else {
      text = text.replace(',', '.');
    }
  }
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function moneyStr(value: unknown): string | null {
  const n = parseNum(value);
  if (n === null) return null;
  return Number.isInteger(n) ? String(n) : String(n);
}

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && Number.isInteger(value)) return String(value);
  return String(value).trim();
}

function normalizeDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const dd = String(value.getDate()).padStart(2, '0');
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${value.getFullYear()}`;
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30 + Math.floor(value)));
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${dt.getUTCFullYear()}`;
  }
  const text = String(value).trim();
  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
  }
  const ymd = text.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}/${ymd[2].padStart(2, '0')}/${ymd[1]}`;
  }
  return text;
}

function normalizeVatRate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    if (value > 0 && value < 1) return `${Math.round(value * 100)}%`;
    return `${Math.round(value)}%`;
  }
  const m = String(value).match(/(\d{1,2})\s*%?/);
  return m ? `${m[1]}%` : String(value).trim();
}

function normalizeRowType(value: unknown): RowType {
  const norm = normHeader(value);
  if (norm.includes('chiet khau') || norm === 'discount') return 'discount';
  if (norm.includes('ghi chu') || norm.includes('dien giai') || norm === 'note') return 'note';
  if (norm.includes('khuyen mai') || norm === 'promotion') return 'promotion';
  return 'product';
}

export function makeDuplicateKey(
  sellerTaxCode: string,
  invoiceSeries: string,
  invoiceNumber: string,
  invoiceDate: string,
): string {
  const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase();
  const parts = [norm(sellerTaxCode), norm(invoiceSeries), norm(invoiceNumber), norm(invoiceDate)];
  return parts[2] ? parts.join('|') : '';
}

export function validateInvoice(invoice: Omit<Invoice, 'validation'>): Invoice['validation'] {
  const errors: string[] = [];
  const warnings: string[] = [...(invoice.warnings || [])];

  const required: Array<keyof Omit<Invoice, 'validation'>> = [
    'invoice_number',
    'invoice_date',
    'seller_tax_code',
    'buyer_tax_code',
  ];
  for (const key of required) {
    if (!invoice[key]) errors.push(`Thiếu trường bắt buộc: ${key}`);
  }
  for (const key of ['subtotal', 'vat_amount', 'total'] as const) {
    if (invoice[key] === null || invoice[key] === undefined || invoice[key] === '') {
      errors.push(`Chưa nhận diện được số liệu bắt buộc: ${key}`);
    }
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Chưa có dòng hàng hóa được phân tích; không cho phép tự động nhập.');
  }
  if (!invoice.source_type) warnings.push('Thiếu thông tin source_type (pdf/excel).');
  if (!invoice.source_ref) warnings.push('Thiếu thông tin source_ref để truy vết nguồn dữ liệu.');

  const subtotal = parseNum(invoice.subtotal) ?? 0;
  const vat = parseNum(invoice.vat_amount) ?? 0;
  const discount = parseNum(invoice.discount) ?? 0;
  const total = parseNum(invoice.total) ?? 0;

  if (invoice.items && invoice.items.length > 0) {
    let itemSum = 0;
    for (const item of invoice.items) {
      const amount = parseNum(item.amount) ?? 0;
      if (item.row_type === 'discount') itemSum -= amount;
      else if (item.row_type !== 'note') itemSum += amount;
    }
    if (Math.abs(itemSum - subtotal) > 0.001 && Math.abs(itemSum - discount - subtotal) > 0.001) {
      errors.push(
        `Tổng dòng hàng sau khi phân loại chiết khấu (${itemSum}) không khớp tổng chưa thuế (${subtotal}).`,
      );
    }
  }

  if (
    invoice.total !== null &&
    invoice.total !== '' &&
    Math.abs(subtotal + vat - total) > 0.001 &&
    Math.abs(subtotal - discount + vat - total) > 0.001
  ) {
    warnings.push(
      `Lệch tổng tiền: subtotal (${subtotal}) + vat (${vat}) != total (${total}); cần xác minh chiết khấu/làm tròn trước khi nhập.`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings: Array.from(new Set(warnings)),
  };
}

export function checkDuplicates(invoices: Invoice[]): number {
  const seen = new Map<string, string>();
  let dupCount = 0;
  invoices.forEach((inv, idx) => {
    const key = inv.duplicate_key;
    if (!key) return;
    const prev = seen.get(key);
    if (prev) {
      dupCount += 1;
      const msg = `Cảnh báo trùng hóa đơn với ${prev} (key=${key}).`;
      if (!inv.validation.warnings.includes(msg)) {
        inv.validation.warnings.push(msg);
      }
    } else {
      seen.set(key, inv.source_ref || inv.source_file || `row#${idx + 1}`);
    }
  });
  return dupCount;
}

export function parseExcelBuffer(fileName: string, buffer: ArrayBuffer): Invoice[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('File Excel không có sheet dữ liệu.');
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });
  if (rows.length === 0) throw new Error('File Excel trống.');

  let headerIdx = -1;
  let colMap: Record<string, number> = {};
  for (let i = 0; i < Math.min(20, rows.length); i += 1) {
    const row = rows[i] || [];
    const candidate: Record<string, number> = {};
    row.forEach((cellVal, colIdx) => {
      const h = normHeader(cellVal);
      if (!h) return;
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (aliases.includes(h) && candidate[field] === undefined) {
          candidate[field] = colIdx;
          break;
        }
      }
    });
    if (Object.keys(candidate).length >= 3) {
      headerIdx = i;
      colMap = candidate;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Không nhận diện được dòng tiêu đề cột Excel (cần ít nhất 3 cột như: Số HĐ, Ngày HĐ, MST bán, Tên hàng, Thành tiền).',
    );
  }

  const getCell = (row: unknown[], field: string) => {
    const idx = colMap[field];
    return idx === undefined ? null : row[idx];
  };

  const groups = new Map<string, { rows: number[]; invoice: Omit<Invoice, 'validation'> }>();

  for (let r = headerIdx + 1; r < rows.length; r += 1) {
    const row = rows[r] || [];
    if (!row.some((c) => c !== null && String(c).trim() !== '')) continue;

    const excelRowNum = r + 1;
    const invNumber = cleanText(getCell(row, 'invoice_number'));
    const invSeries = cleanText(getCell(row, 'invoice_series'));
    const invDate = normalizeDate(getCell(row, 'invoice_date'));
    const sellerTax = cleanText(getCell(row, 'seller_tax_code'));
    const buyerTax = cleanText(getCell(row, 'buyer_tax_code'));
    const groupKey = invNumber
      ? `${invSeries}|${invNumber}|${invDate}|${sellerTax}`
      : `__ROW_${excelRowNum}`;

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        rows: [],
        invoice: {
          source_type: 'excel',
          source_file: fileName,
          source_ref: '',
          duplicate_key: makeDuplicateKey(sellerTax, invSeries, invNumber, invDate),
          invoice_series: invSeries,
          invoice_number: invNumber,
          invoice_date: invDate,
          document_number: cleanText(getCell(row, 'document_number')),
          seller_name: cleanText(getCell(row, 'seller_name')),
          seller_tax_code: sellerTax,
          buyer_name: cleanText(getCell(row, 'buyer_name')),
          buyer_tax_code: buyerTax,
          subtotal: moneyStr(getCell(row, 'subtotal')),
          vat_amount: moneyStr(getCell(row, 'vat_amount')),
          discount: moneyStr(getCell(row, 'discount')),
          total: moneyStr(getCell(row, 'total')),
          items: [],
          warnings: [],
          raw_text: '',
        },
      });
    }

    const entry = groups.get(groupKey)!;
    entry.rows.push(excelRowNum);
    const inv = entry.invoice;

    const itemName = cleanText(getCell(row, 'name'));
    const itemAmt = moneyStr(getCell(row, 'amount'));
    const qtyNum = parseNum(getCell(row, 'quantity'));
    if (itemName || itemAmt !== null || qtyNum !== null) {
      const lineNo = parseNum(getCell(row, 'line_number'));
      const rowType = normalizeRowType(getCell(row, 'row_type'));
      const item: InvoiceItem = {
        line_number: lineNo !== null ? Math.round(lineNo) : inv.items.length + 1,
        page_number: 1,
        row_type: rowType,
        nature: cleanText(getCell(row, 'row_type')) || rowType,
        name: itemName,
        unit: cleanText(getCell(row, 'unit')),
        quantity: qtyNum ?? 0,
        unit_price: moneyStr(getCell(row, 'unit_price')),
        discount_amount: moneyStr(getCell(row, 'discount_amount')),
        vat_rate: normalizeVatRate(getCell(row, 'vat_rate')),
        amount: itemAmt,
      };
      inv.items.push(item);
    }
  }

  const invoices: Invoice[] = Array.from(groups.values()).map(({ rows: rowNums, invoice }) => {
    const range = rowNums.length === 1 ? `${rowNums[0]}` : `${rowNums[0]}-${rowNums[rowNums.length - 1]}`;
    invoice.source_ref = `${fileName}::${sheetName}#row=${range}`;
    if (!invoice.invoice_number) invoice.warnings.push('Thiếu số hóa đơn trong dòng Excel.');
    if (!invoice.invoice_date) invoice.warnings.push('Thiếu ngày hóa đơn trong dòng Excel.');
    if (!invoice.seller_tax_code) invoice.warnings.push('Thiếu MST người bán trong dòng Excel.');
    if (!invoice.buyer_tax_code) invoice.warnings.push('Thiếu MST người mua trong dòng Excel.');
    if (invoice.subtotal === null && invoice.items.length > 0) {
      invoice.warnings.push('Excel thiếu Tổng tiền chưa thuế (subtotal); cần kiểm tra trước khi chạy thật.');
    }
    if (invoice.total === null) invoice.warnings.push('Thiếu tổng thanh toán (total) trong Excel.');
    return {
      ...invoice,
      validation: validateInvoice(invoice),
    };
  });

  checkDuplicates(invoices);
  return invoices;
}

export function formatMoneyVND(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === '') return '—';
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val);
  return new Intl.NumberFormat('vi-VN').format(n);
}

export function formatSendKeys(keySpec: string): string {
  const raw = keySpec.trim();
  if (!raw) return '';
  if (
    raw.includes('{') ||
    ((raw.startsWith('^') || raw.startsWith('+') || raw.startsWith('%')) &&
      !/CTRL\+|SHIFT\+|ALT\+/i.test(raw))
  ) {
    return raw;
  }
  const parts = raw.split('+').map((p) => p.trim().toUpperCase()).filter(Boolean);
  let mods = '';
  const key = parts[parts.length - 1];
  for (const m of parts.slice(0, -1)) {
    if (m === 'CTRL' || m === 'CONTROL') mods += '^';
    else if (m === 'SHIFT') mods += '+';
    else if (m === 'ALT') mods += '%';
  }
  return key.length === 1 ? `${mods}${key.toLowerCase()}` : `${mods}{${key}}`;
}

function resolveTemplate(text: string, ctx: Record<string, unknown>): string {
  return text.replace(/\$\{([^}]+)\}/g, (_, expr: string) => {
    const parts = expr.split('.');
    let cur: unknown = ctx;
    for (const part of parts) {
      if (cur === null || cur === undefined) return '';
      if (Array.isArray(cur)) cur = cur[Number(part)];
      else if (typeof cur === 'object') cur = (cur as Record<string, unknown>)[part];
      else return '';
    }
    return cur === null || cur === undefined ? '' : String(cur);
  });
}

function evalCondition(cond: Record<string, unknown>, ctx: Record<string, unknown>): boolean {
  const left = resolveTemplate(String(cond.field || ''), ctx).trim();
  const op = String(cond.op || 'not_empty').toLowerCase();
  const right = resolveTemplate(String(cond.value || ''), ctx).trim();
  if (op === 'not_empty') return Boolean(left);
  if (op === 'empty') return !left;
  if (op === 'equals') return left === right;
  if (op === 'not_equals') return left !== right;
  if (op === 'contains') return left.toLowerCase().includes(right.toLowerCase());
  if (op === 'gt' || op === 'lt') {
    const lv = Number(left.replace(',', '.'));
    const rv = Number(right.replace(',', '.'));
    if (!Number.isFinite(lv) || !Number.isFinite(rv)) return false;
    return op === 'gt' ? lv > rv : lv < rv;
  }
  return false;
}

export function simulateScenario(
  scenarioJson: { window_title_re?: string; actions: Array<Record<string, unknown>> },
  invoice: Invoice,
): DryRunStep[] {
  const steps: DryRunStep[] = [];

  const execList = (
    actions: Array<Record<string, unknown>>,
    ctx: Record<string, unknown>,
    itemLine?: number,
    depth = 0,
  ) => {
    const pad = depth > 0 ? '  '.repeat(depth) : '';
    for (const step of actions) {
      const action = String(step.action);
      if (action === 'each') {
        const itemsPath = String(step.items || 'invoice.items').split('.');
        let list: unknown = ctx;
        for (const p of itemsPath) {
          list = list && typeof list === 'object' ? (list as Record<string, unknown>)[p] : [];
        }
        const skipTypes = new Set(Array.isArray(step.skip_row_types) ? step.skip_row_types.map(String) : []);
        const onlyTypes = new Set(Array.isArray(step.only_row_types) ? step.only_row_types.map(String) : []);
        const maxItems = typeof step.max_items === 'number' ? step.max_items : null;
        let processed = 0;
        if (Array.isArray(list)) {
          for (let idx = 0; idx < list.length; idx += 1) {
            const item = list[idx];
            const rowType = item && typeof item === 'object' ? String((item as Record<string, unknown>).row_type || '') : '';
            if (onlyTypes.size > 0 && !onlyTypes.has(rowType)) {
              steps.push({
                index: steps.length + 1,
                action: 'skip',
                detail: `${pad}[SKIP] Dòng #${idx + 1} (chỉ chạy ${Array.from(onlyTypes).join(', ')})`,
                kind: 'skip',
                itemLine: idx + 1,
              });
              continue;
            }
            if (skipTypes.has(rowType)) {
              steps.push({
                index: steps.length + 1,
                action: 'skip',
                detail: `${pad}[SKIP] Dòng #${idx + 1} (row_type=${rowType})`,
                kind: 'skip',
                itemLine: idx + 1,
              });
              continue;
            }
            if (maxItems !== null && processed >= maxItems) {
              steps.push({
                index: steps.length + 1,
                action: 'skip',
                detail: `${pad}[STOP LOOP] đạt giới hạn max_items=${maxItems}`,
                kind: 'skip',
              });
              break;
            }
            processed += 1;
            const childCtx = { ...ctx, item, item_index: idx, item_number: idx + 1 };
            execList((step.actions as Array<Record<string, unknown>>) || [], childCtx, idx + 1, depth + 1);
          }
        }
        continue;
      }

      if (action === 'if') {
        const cond = (step.condition as Record<string, unknown>) || {};
        const matched = evalCondition(cond, ctx);
        steps.push({
          index: steps.length + 1,
          action: 'if',
          detail: `${pad}[DRY] if ${String(cond.field || '')} ${String(cond.op || 'not_empty')} '${String(cond.value || '')}' → ${matched}`,
          kind: 'branch',
          itemLine,
        });
        const branch = matched ? step.then : step.else;
        if (Array.isArray(branch)) {
          execList(branch as Array<Record<string, unknown>>, ctx, itemLine, depth + 1);
        }
        continue;
      }

      if (action === 'try') {
        const inner = (step.actions as Array<Record<string, unknown>>) || [];
        const onError = (step.on_error as Array<Record<string, unknown>>) || [];
        const maxRetries = Number(step.max_retries ?? 0);
        const onFail = String(step.on_fail || 'stop');
        const hasSave = inner.some((a) => a.target === 'save_button');
        if (maxRetries > 0 && hasSave) {
          steps.push({
            index: steps.length + 1,
            action: 'try',
            detail: `${pad}[CHẶN AN TOÀN] Không cho phép auto-retry khối chứa save_button!`,
            kind: 'exception',
            itemLine,
          });
          continue;
        }
        steps.push({
          index: steps.length + 1,
          action: 'try',
          detail: `${pad}[DRY] try (max_retries=${maxRetries}, on_fail=${onFail}, on_error=${onError.length} bước)`,
          kind: 'exception',
          itemLine,
        });
        execList(inner, ctx, itemLine, depth + 1);
        continue;
      }

      if (action === 'focus_window') {
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] focus_window title='${scenarioJson.window_title_re || 'NHẬP PHÁT SINH'}' backend=win32 (PID lấy động lúc chạy)`,
          kind: 'focus',
        });
      } else if (action === 'wait_for_control') {
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] wait_for_control ${String(step.target || '')} (timeout=${String(step.timeout_sec ?? 5)}s)`,
          kind: 'assert',
          itemLine,
        });
      } else if (action === 'log') {
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}${resolveTemplate(String(step.message || ''), ctx)}`,
          kind: 'log',
          itemLine,
        });
      } else if (action === 'wait') {
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] wait ${String(step.seconds ?? 1)}s`,
          kind: 'wait',
          itemLine,
        });
      } else if (action === 'click') {
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] click ${String(step.target || '')}`,
          kind: 'click',
          itemLine,
        });
      } else if (action === 'select') {
        const val = resolveTemplate(String(step.value || ''), ctx);
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] select ${String(step.target || '')} by=${String(step.by || 'text')} value='${val}'`,
          kind: 'input',
          itemLine,
        });
      } else if (action === 'search_select') {
        const q = resolveTemplate(String(step.query || step.value || ''), ctx);
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] search_select ${String(step.target || '')} query='${q}' (search=${String(step.search_key || 'ENTER')}, confirm=${String(step.confirm_key || 'ENTER')}, wait=${String(step.wait_sec ?? 0.5)}s)`,
          kind: 'input',
          itemLine,
        });
      } else if (action === 'verify_field' || action === 'verify_text') {
        const val = resolveTemplate(String(step.value || ''), ctx);
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] ${action} ${String(step.target || '')} mode=${String(step.match_mode || 'contains')} '${val}'`,
          kind: 'assert',
          itemLine,
        });
      } else if (action === 'input' || action === 'set_text' || action === 'type_text') {
        const val = resolveTemplate(String(step.value || ''), ctx);
        const suffix = step.verify_after ? ' (verify_after=true)' : '';
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] ${action} ${String(step.target || '')} → '${val}'${suffix}`,
          kind: 'input',
          itemLine,
        });
      } else if (action === 'type_active') {
        const val = resolveTemplate(String(step.value || ''), ctx);
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] type_active → '${val}'`,
          kind: 'input',
          itemLine,
        });
      } else if (action === 'press') {
        const key = String(step.key || '');
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}[DRY] press ${key} (${formatSendKeys(key)})`,
          kind: 'key',
          itemLine,
        });
      } else if (action === 'screenshot') {
        const name = resolveTemplate(String(step.name || 'capture'), ctx).replace(/[^A-Za-z0-9_.-]/g, '_');
        steps.push({
          index: steps.length + 1,
          action,
          detail: `${pad}Screenshot: screenshots/${name}.png`,
          kind: 'screenshot',
        });
      }
    }
  };

  execList(scenarioJson.actions || [], { invoice });
  return steps;
}

export function buildSampleInvoices(): Invoice[] {
  const raw: Array<Omit<Invoice, 'validation'>> = [
    {
      source_type: 'pdf',
      source_file: 'hd_0000101.pdf',
      source_ref: 'thang05_2026.zip::hd_0000101.pdf',
      duplicate_key: makeDuplicateKey('0101234567', '1C26TAA', '0000101', '15/05/2026'),
      invoice_series: '1C26TAA',
      invoice_number: '0000101',
      invoice_date: '15/05/2026',
      document_number: 'PC001',
      seller_name: 'Công ty TNHH VPP Ánh Dương',
      seller_tax_code: '0101234567',
      buyer_name: 'Công ty CP Mẫu Việt',
      buyer_tax_code: '0309876543',
      subtotal: '1000000',
      vat_amount: '80000',
      discount: '0',
      total: '1080000',
      warnings: [],
      items: [
        { line_number: 1, page_number: 1, row_type: 'product', nature: 'Hàng hóa', name: 'Giấy A4 Double A 70gsm', unit: 'Ram', quantity: 10, unit_price: '80000', discount_amount: null, vat_rate: '8%', amount: '800000' },
        { line_number: 2, page_number: 1, row_type: 'note', nature: 'Ghi chú', name: 'Giao hàng buổi sáng tại kho 2', unit: '', quantity: 0, unit_price: null, discount_amount: null, vat_rate: '', amount: '0' },
        { line_number: 3, page_number: 1, row_type: 'product', nature: 'Hàng hóa', name: 'Bút bi Thiên Long TL-027', unit: 'Hộp', quantity: 4, unit_price: '50000', discount_amount: null, vat_rate: '8%', amount: '200000' },
      ],
    },
    {
      source_type: 'excel',
      source_file: 'mau_hoa_don.xlsx',
      source_ref: 'mau_hoa_don.xlsx::BangKeHoaDon#row=2-4',
      duplicate_key: makeDuplicateKey('0101234567', '1C26TAA', '0000101', '15/05/2026'),
      invoice_series: '1C26TAA',
      invoice_number: '0000101',
      invoice_date: '15/05/2026',
      document_number: 'PC001',
      seller_name: 'Công ty TNHH VPP Ánh Dương',
      seller_tax_code: '0101234567',
      buyer_name: 'Công ty CP Mẫu Việt',
      buyer_tax_code: '0309876543',
      subtotal: '1000000',
      vat_amount: '80000',
      discount: '0',
      total: '1080000',
      warnings: [],
      items: [
        { line_number: 1, page_number: 1, row_type: 'product', nature: 'product', name: 'Giấy A4 Double A 70gsm', unit: 'Ram', quantity: 10, unit_price: '80000', discount_amount: null, vat_rate: '8%', amount: '800000' },
        { line_number: 2, page_number: 1, row_type: 'note', nature: 'note', name: 'Giao hàng buổi sáng tại kho 2', unit: '', quantity: 0, unit_price: '0', discount_amount: null, vat_rate: '', amount: '0' },
        { line_number: 3, page_number: 1, row_type: 'product', nature: 'product', name: 'Bút bi Thiên Long TL-027', unit: 'Hộp', quantity: 4, unit_price: '50000', discount_amount: null, vat_rate: '8%', amount: '200000' },
      ],
    },
    {
      source_type: 'excel',
      source_file: 'mau_hoa_don.xlsx',
      source_ref: 'mau_hoa_don.xlsx::BangKeHoaDon#row=5',
      duplicate_key: makeDuplicateKey('0304445556', '1C26TBB', '0000205', '18/05/2026'),
      invoice_series: '1C26TBB',
      invoice_number: '0000205',
      invoice_date: '18/05/2026',
      document_number: 'PC002',
      seller_name: 'Công ty TNHH Thiết bị Bắc Nam',
      seller_tax_code: '0304445556',
      buyer_name: 'Công ty CP Mẫu Việt',
      buyer_tax_code: '0309876543',
      subtotal: '900000',
      vat_amount: '90000',
      discount: '0',
      total: '1000000',
      warnings: [],
      items: [
        { line_number: 1, page_number: 1, row_type: 'product', nature: 'product', name: 'Hộp mực in Laser 12A', unit: 'Hộp', quantity: 2, unit_price: '450000', discount_amount: null, vat_rate: '10%', amount: '900000' },
      ],
    },
    {
      source_type: 'excel',
      source_file: 'mau_hoa_don.xlsx',
      source_ref: 'mau_hoa_don.xlsx::BangKeHoaDon#row=6',
      duplicate_key: '',
      invoice_series: '1C26TCC',
      invoice_number: '',
      invoice_date: '20/05/2026',
      document_number: 'PC003',
      seller_name: 'Nhà cung cấp chưa rõ MST',
      seller_tax_code: '',
      buyer_name: 'Công ty CP Mẫu Việt',
      buyer_tax_code: '0309876543',
      subtotal: '250000',
      vat_amount: '20000',
      discount: '0',
      total: '270000',
      warnings: ['Thiếu số hóa đơn trong dòng Excel.', 'Thiếu MST người bán trong dòng Excel.'],
      items: [
        { line_number: 1, page_number: 1, row_type: 'product', nature: 'product', name: 'Phí vận chuyển nội thành', unit: 'Lượt', quantity: 1, unit_price: '250000', discount_amount: null, vat_rate: '8%', amount: '250000' },
      ],
    },
  ];
  const invoices = raw.map((inv) => ({ ...inv, validation: validateInvoice(inv) }));
  checkDuplicates(invoices);
  return invoices;
}

export const SAMPLE_CONTROLS_DUMP: ControlsDump = {
  window: 'NHẬP PHÁT SINH - [Dữ liệu minh họa cấu trúc dump]',
  pid: 0,
  handle: 0,
  class_name: 'ThunderRT6FormDC',
  backend: 'win32',
  scan_method: 'sample_schema_only',
  window_rectangle: { left: 120, top: 80, right: 1120, bottom: 720, width: 1000, height: 640 },
  control_count: 8,
  controls: [
    { name: 'Loại chứng từ', control_id: 101, handle: 65901, class_name: 'ComboBox', text: 'PNK - Phiếu nhập', visible: true, enabled: true, backend: 'win32', rectangle: { left: 230, top: 132, right: 440, bottom: 156, width: 210, height: 24 }, relative_rectangle: { x: 110, y: 52, w: 210, h: 24, rx: 0.11, ry: 0.0813 } },
    { name: '', control_id: 102, handle: 65902, class_name: 'Edit', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 230, top: 164, right: 370, bottom: 188, width: 140, height: 24 }, relative_rectangle: { x: 110, y: 84, w: 140, h: 24, rx: 0.11, ry: 0.1313 } },
    { name: '', control_id: 103, handle: 65903, class_name: 'Edit', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 480, top: 164, right: 600, bottom: 188, width: 120, height: 24 }, relative_rectangle: { x: 360, y: 84, w: 120, h: 24, rx: 0.36, ry: 0.1313 } },
    { name: '', control_id: 104, handle: 65904, class_name: 'Edit', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 230, top: 196, right: 400, bottom: 220, width: 170, height: 24 }, relative_rectangle: { x: 110, y: 116, w: 170, h: 24, rx: 0.11, ry: 0.1813 } },
    { name: '', control_id: 105, handle: 65905, class_name: 'Edit', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 230, top: 228, right: 340, bottom: 252, width: 110, height: 24 }, relative_rectangle: { x: 110, y: 148, w: 110, h: 24, rx: 0.11, ry: 0.2313 } },
    { name: '', control_id: 106, handle: 65906, class_name: 'Edit', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 440, top: 228, right: 570, bottom: 252, width: 130, height: 24 }, relative_rectangle: { x: 320, y: 148, w: 130, h: 24, rx: 0.32, ry: 0.2313 } },
    { name: '', control_id: 107, handle: 65907, class_name: 'Edit', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 680, top: 228, right: 800, bottom: 252, width: 120, height: 24 }, relative_rectangle: { x: 560, y: 148, w: 120, h: 24, rx: 0.56, ry: 0.2313 } },
    { name: 'Lưới chi tiết hàng hóa', control_id: 201, handle: 65920, class_name: 'SysListView32', text: '', visible: true, enabled: true, backend: 'win32', rectangle: { left: 140, top: 280, right: 1096, bottom: 630, width: 956, height: 350 }, relative_rectangle: { x: 20, y: 200, w: 956, h: 350, rx: 0.02, ry: 0.3125 } },
  ],
};

export function createInitialSelectorConfig(): SelectorConfig {
  return {
    _comment: 'Hiệu chỉnh theo kết quả python tools_dump_controls.py --backend auto trên máy Windows chạy SmartPro. Không lưu handle/PID cố định.',
    window: { title_re: 'NHẬP PHÁT SINH', backend: 'win32' },
    matching_strategy: [
      '1. Ưu tiên match duy nhất bằng class_name + control_id.',
      '2. Khi nhiều control trùng class_name (vd. Edit), bổ sung relative_rect (x, y tương đối theo cửa sổ NHẬP PHÁT SINH).',
      '3. Với lưới hàng hóa (items_grid), click 1 lần bằng offset_click rồi điều hướng bằng TAB / ENTER / DOWN.',
      '4. Không lưu handle/PID; giữ save_button trống cho đến khi xác minh xong.',
    ],
    controls: {
      voucher_type: { match: { class_name: 'ComboBox' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      document_number: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      document_date: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      customer_code: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      invoice_series: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      invoice_number: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      invoice_date: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      debit_account: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      credit_account: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      tax_account: { match: { class_name: 'Edit' }, relative_rect: null, tolerance_px: 24, preferred_method: 'win32_control' },
      items_grid: {
        match: { class_name: 'SysListView32' },
        relative_rect: null,
        offset_click: { dx: 28, dy: 28 },
        tolerance_px: 32,
        preferred_method: 'grid_keyboard',
      },
      save_button: {},
    },
    grid_navigation: {
      first_cell_click_offset: { dx: 28, dy: 28 },
      next_column_key: 'TAB',
      prev_column_key: 'SHIFT+TAB',
      confirm_cell_key: 'ENTER',
      next_row_key: 'DOWN',
      column_order_hint: ['name', 'unit', 'quantity', 'unit_price', 'amount', 'vat_rate'],
    },
  };
}
