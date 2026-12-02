export interface Month {
  id: string;
  name: string; // e.g. "אפריל"
  year: number; // e.g. 2026
  month_number: number; // e.g. 4
}

export type PaymentStatus = 'שולם' | 'שולם חלקית' | 'לא שולם';

export interface FixedExpense {
  id: string;
  month_id: string;
  name: string;
  amount: number;
  notes: string;
  status: PaymentStatus;
  payment_date?: string; // Billing day of month ("10"/"15"/"19") or "" for unknown
  mood?: string; // Vendor patience: 'happy' | 'neutral' | 'angry'
}

export interface VariableExpense {
  id: string;
  month_id: string;
  name: string;
  amount: number;
  notes: string;
  date: string;
  status: PaymentStatus;
  mood?: string; // Vendor patience: 'happy' | 'neutral' | 'angry'
  // one purchase from a supplier (supabase/migrations/2026-11-15_suppliers.sql)
  payment_day?: string | null; // when it gets paid, if not by the purchase date ('10' / '15' / '19' / 'unknown')
  supplier_id?: string | null;
  description?: string | null;
  vat_amount?: number | null; // VAT part of amount (amount is the total incl. VAT)
}

// A permanent supplier of variable expenses: listed every month, purchases are variable_expenses rows
export interface Supplier {
  id: string;
  name: string;
  kind: 'variable';
  vat_exempt: boolean;
  mood: string;
  active: boolean;
  created_at?: string;
}

export interface Debt {
  id: string;
  month_id: string;
  name: string;
  monthly_payment: number;
  current_balance: number;
  payment_date: string; // e.g. "10" or "2026-04-15"
  original_amount: number;
  status?: PaymentStatus; // Payment status of this month's installment
  mood?: string; // Lender patience: 'happy' | 'neutral' | 'angry'
}

export type IncomeSource = 'מקסימוס' | 'UPS' | 'מזומן' | 'העברה בנקאית' | 'משולם / GROW';

export interface IncomeEntry {
  id: string;
  month_id: string;
  source: IncomeSource;
  amount: number;
  channel: string; // e.g. "שבוע 1", "שבוע 2" etc.
  date: string;
}

// Orders per day (daily income report). The money of the day lives in income_entries (channel 'יומי').
export interface DailyOrders {
  id: string;
  month_id: string;
  date: string; // YYYY-MM-DD
  orders: number;
}

export interface Delivery {
  id: string;
  month_id: string;
  date: string;
  route_from: string;
  route_to: string;
  price: number;
  notes: string;
  status?: PaymentStatus; // needs the deliveries.status column (supabase/migrations/2026-11-13_deliveries_status.sql)
  payment_day?: string; // "10" / "15" / "19" or "" (supabase/migrations/2026-11-13_payment_day.sql)
  vat_rate?: number; // 0.18 manual, 0 private couriers (supabase/migrations/2026-12-02_courier_system.sql)
}

// ---------- Private couriers (Oren, Robi) ----------
export type CourierStage = 'offer' | 'price' | 'approval' | 'assigned' | 'picked' | 'cash' | 'delivered' | 'cancelled';
export interface CourierJob {
  id: number; // the delivery number in the messages
  deal_id: string;
  stage: CourierStage;
  stage_at: string;
  stuck_reason: string | null;
  courier_id: string | null;
  courier_name?: string;
  price: number | null;
  city: string;
  address: string;
  customer_name: string;
  customer_phone: string;
  note: string;
  cash_due: number;
  cash_collected: number | null;
  created_at: string;
  courier_kind?: 'courier' | 'dispatcher';
  cash_arrived_at?: string | null; // Eliav confirmed the cash arrived
  cash_handed_at?: string | null; // the courier says he handed the cash over
  collector?: 'self' | 'runner'; // Or collects himself, or another courier (runner) whose phone he sent
  runner_name?: string; // the courier Or sent
  runner_phone?: string;
  picked_at?: string | null;
  delivered_at?: string | null;
  date?: string; // the day it was recorded in the month
}

// ---------- Employees / payroll ----------
export type Department = 'freelancer' | 'sales' | 'staff';
// plus_vat = עוסק מורשה (VAT added on top), exempt = עוסק פטור, none = שכיר (no VAT)
export type VatMode = 'plus_vat' | 'exempt' | 'none';

// A person on the payroll. Persistent across months; monthly numbers live in EmployeeMonth.
export interface Employee {
  id: string;
  name: string;
  department: Department;
  role: string;            // e.g. "שיווק", "נציג מכירות", "אחראית חנות"
  hourly_rate: number;     // ₪ per hour (0 if not hourly)
  monthly_fee: number;     // fixed monthly payment (freelancers)
  commission_pct: number;  // % of the value of deals this person closes
  manager_id: string | null; // sales: the rep's team manager
  override_pct: number;    // % this person earns on deals closed by reps under them
  vat_mode: VatMode;
  active: boolean;
  payment_day?: string; // salary day: "10" / "15" / "19" or "" (supabase/migrations/2026-11-13_payment_day.sql)
  staff_id?: string | null; // linked person in the staff app; when set, pay comes only from the app
  hidden?: boolean;         // not in the staff app: kept, but out of the screen and every total
}

// One person as the staff app (ice-staff-app) reports them; the staff app is the source of truth for pay
export interface StaffAppEmployee {
  staff_id: string;
  name: string;
  closer_name: string;
  active: boolean;
  pay_type: string;        // "hourly" / ...
  employment_type: string; // "payslip" / "exempt" ...
  hourly_rate: number;
  monthly_salary: number;
  commission_pct: number;
  total: number;              // pay.total for the month
  commission_waiting: number; // not in total: customer has not paid yet
}

// One employee's numbers for one month
export interface EmployeeMonth {
  id: string;
  employee_id: string;
  month_id: string;
  hours: number;
  deals_count: number;
  deals_amount: number;    // ₪ value PER DEAL (commission = deals_count × deals_amount × %)
  status: PaymentStatus;
  notes: string;
  // Filled only by the staff-app sync (supabase/migrations/2026-12-02_staff_sync.sql)
  hours_waiting?: number;        // hours not yet approved, not in pay
  deals_paid_amount?: number;
  deals_waiting_count?: number;
  deals_waiting_amount?: number;
  hours_pay?: number;
  fixed_salary?: number;
  commission_paid?: number;
  commission_waiting?: number;   // customer has not paid yet, not in pay
  synced_total?: number;         // pay.total from the staff app = what this person costs this month
  synced_at?: string | null;
}

// One row per sync run (nightly or the refresh button)
export interface SyncLogRow {
  id: number;
  ran_at: string;
  source: string;
  ok: boolean;
  message: string;
  details?: any;
}

// One file sent to morning (Green Invoice) as an expense draft — the ✓ / ✗ list on the invoices page
// 'skipped' = marked "no invoice needed" for that payment (no file)
export type InvoiceUploadStatus = 'pending' | 'sent' | 'failed' | 'skipped';
export interface InvoiceUpload {
  id: string;
  created_at: string;
  file_name: string;
  file_size: number;
  file_type: string;
  status: InvoiceUploadStatus;
  error: string | null;
  morning_key: string | null;
  uploaded_by: string | null;
  // the payment this invoice belongs to (empty for a loose upload)
  month_id?: string | null;
  item_kind?: 'fixed' | 'variable' | 'payroll' | 'debt' | 'delivery' | null;
  item_id?: string | null;
  item_name?: string | null;
}

export interface FinancialSummary {
  totalIncome: number;
  totalFixedExpenses: number;
  totalVariableExpenses: number;
  totalDebtsPayment: number;
  netBalance: number;
}
