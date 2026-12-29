export type RowType = 'product' | 'discount' | 'note' | 'promotion';

export interface InvoiceItem {
  line_number: number;
  page_number: number;
  row_type: RowType;
  nature: string;
  name: string;
  unit: string;
  quantity: number;
  unit_price: string | null;
  discount_amount: string | null;
  vat_rate: string;
  amount: string | null;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface Invoice {
  source_type: 'pdf' | 'excel';
  source_file: string;
  source_ref: string;
  duplicate_key: string;
  invoice_series: string;
  invoice_number: string;
  invoice_date: string;
  document_number: string;
  seller_name: string;
  seller_tax_code: string;
  buyer_name: string;
  buyer_tax_code: string;
  subtotal: string | null;
  vat_amount: string | null;
  discount: string | null;
  total: string | null;
  items: InvoiceItem[];
  warnings: string[];
  raw_text?: string;
  validation: ValidationResult;
}

export interface RelativeRect {
  x: number;
  y: number;
  w: number;
  h: number;
  rx: number;
  ry: number;
  rw?: number;
  rh?: number;
}

export interface SmartProControl {
  name: string;
  control_id: number | null;
  handle: number | null;
  parent_handle?: number | null;
  automation_id?: string;
  control_type?: string;
  class_name: string;
  friendly_class_name?: string;
  text: string;
  visible: boolean;
  enabled: boolean;
  backend?: string;
  rectangle: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  relative_rectangle: RelativeRect;
}

export interface ControlsDump {
  window: string;
  pid: number;
  handle: number;
  class_name: string;
  backend: string;
  scan_method: string;
  window_rectangle: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width?: number;
    height?: number;
  };
  control_count: number;
  controls: SmartProControl[];
}

export interface SelectorEntry {
  match?: Record<string, string | number | boolean | null>;
  relative_rect?: { x: number; y: number; w: number; h: number; rx?: number; ry?: number } | null;
  offset_click?: { dx: number; dy: number } | null;
  tolerance_px?: number;
  preferred_method?: string;
  notes?: string;
}

export interface SelectorConfig {
  _comment?: string;
  window: {
    title_re: string;
    backend: string;
  };
  matching_strategy?: string[];
  controls: Record<string, SelectorEntry>;
  grid_navigation?: {
    first_cell_click_offset: { dx: number; dy: number };
    next_column_key: string;
    prev_column_key: string;
    confirm_cell_key: string;
    next_row_key: string;
    column_order_hint: string[];
  };
}

export interface ProjectFile {
  path: string;
  content: string;
  size: number;
  language: string;
}

export interface DryRunStep {
  index: number;
  action: string;
  detail: string;
  kind: 'focus' | 'input' | 'click' | 'key' | 'skip' | 'screenshot' | 'log' | 'wait' | 'assert' | 'branch' | 'exception';
  itemLine?: number;
}
