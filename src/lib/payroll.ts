import type { Employee, EmployeeMonth } from '../types';

export const VAT_RATE = 0.18; // Israeli VAT

/** A delivery's own VAT: manual ones 18%, private couriers (Oren, Robi) 0. Rows from before the column existed count as 18%. */
export const deliveryVat = (d: { vat_rate?: number | null } | null | undefined): number =>
  d?.vat_rate == null || !Number.isFinite(Number(d.vat_rate)) ? VAT_RATE : Number(d.vat_rate);
/** Price including the delivery's own VAT */
export const deliveryGross = (d: { price?: number | string | null; vat_rate?: number | null }): number => (Number(d.price) || 0) * (1 + deliveryVat(d));

export interface PayBreakdown {
  hourlyPay: number;     // hours × hourly rate
  fixedPay: number;      // monthly fee
  ownCommission: number; // deals × value per deal × own %
  overridePay: number;   // reps-under-me (deals × value per deal) × override %
  subtotal: number;      // before VAT
  vat: number;           // added only for עוסק מורשה
  total: number;         // what is owed this month
}

const n = (v: unknown) => Number(v) || 0;

// Total value sold in a month = number of deals × value per deal
export const salesValue = (m: EmployeeMonth | undefined) => n(m?.deals_count) * n(m?.deals_amount);

/**
 * What one employee is owed for one month.
 * Override example: Elad is manager of Dana with override 3% → Elad also earns
 * 3% of the value of every deal Dana closes (on top of Dana's own %).
 */
export function computePay(
  emp: Employee,
  month: EmployeeMonth | undefined,
  allEmployees: Employee[],
  monthsByEmployee: Record<string, EmployeeMonth | undefined>
): PayBreakdown {
  // Linked to the staff app: its numbers are final. No VAT (payslip / exempt only), no manager %.
  // Before the first sync of the month the person costs 0, never a guess from old settings.
  if (emp.staff_id) {
    const synced = Boolean(month?.synced_at);
    const total = synced ? n(month?.synced_total) : 0;
    return {
      hourlyPay: synced ? n(month?.hours_pay) : 0,
      fixedPay: synced ? n(month?.fixed_salary) : 0,
      ownCommission: synced ? n(month?.commission_paid) : 0,
      overridePay: 0,
      subtotal: total,
      vat: 0,
      total
    };
  }
  const hourlyPay = n(emp.hourly_rate) * n(month?.hours);
  const fixedPay = n(emp.monthly_fee);
  // e.g. 3 deals × 1,500 ₪ × 5% = 225 ₪
  const ownCommission = (salesValue(month) * n(emp.commission_pct)) / 100;

  const reportsAmount = allEmployees
    .filter((e) => e.manager_id === emp.id && e.id !== emp.id)
    .reduce((sum, e) => sum + salesValue(monthsByEmployee[e.id]), 0);
  const overridePay = (reportsAmount * n(emp.override_pct)) / 100;

  const subtotal = hourlyPay + fixedPay + ownCommission + overridePay;
  const vat = emp.vat_mode === 'plus_vat' ? subtotal * VAT_RATE : 0;
  return { hourlyPay, fixedPay, ownCommission, overridePay, subtotal, vat, total: subtotal + vat };
}

/*
 * Salaries are paid like a payslip (Amit, Dec 2026): the work of December is paid on 10 January.
 * So finance month M pays the employee_months rows of the month before it. The rows stay stored under
 * the month the work was done in (that is what the staff app reports); only the money moves a month.
 */
export const SALARY_DAY = 10;
export const HE_MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

type MonthLike = { id: string; year: number; month_number: number };
const shift = (year: number, month: number, by: number) => {
  const i = year * 12 + (month - 1) + by;
  return { year: Math.floor(i / 12), month_number: (i % 12) + 1 };
};
/** The month whose work is paid in finance month `monthId` (the one before it), or null if it was never opened. */
export function workMonthOf<T extends MonthLike>(months: T[], monthId: string | null | undefined): T | null {
  const m = months.find((x) => x.id === monthId);
  if (!m) return null;
  const p = shift(m.year, m.month_number, -1);
  return months.find((x) => x.year === p.year && x.month_number === p.month_number) || null;
}
/** "נובמבר" for a month, and the name of the month it is paid in ("דצמבר"). */
export const monthName = (m: { month_number: number } | null | undefined) => (m ? HE_MONTHS[m.month_number] || '' : '');
export const payMonthName = (m: { year: number; month_number: number } | null | undefined) => (m ? HE_MONTHS[shift(m.year, m.month_number, 1).month_number] : '');
