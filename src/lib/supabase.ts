import { createClient } from '@supabase/supabase-js';
import {
  StaffAppEmployee,
  SyncLogRow,
  Month,
  FixedExpense, 
  VariableExpense, 
  Debt, 
  IncomeEntry, 
  Delivery, 
  PaymentStatus,
  IncomeSource,
  Employee,
  EmployeeMonth,
  InvoiceUpload,
  DailyOrders,
  Supplier
} from '../types';

// Retrieve environment variables
const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';

// Determine if we should run in live Supabase mode vs Local Demo mode
export const isLiveSupabase = 
  supabaseUrl && 
  supabaseAnonKey && 
  supabaseUrl !== 'YOUR_SUPABASE_URL' && 
  supabaseAnonKey !== 'YOUR_SUPABASE_ANON_KEY';

export const supabaseClient = isLiveSupabase 
  ? createClient(supabaseUrl, supabaseAnonKey) 
  : null;

// Initial Seed Data for April 2026
const INITIAL_MONTHS: Month[] = [
  { id: 'month_apr_2026', name: 'אפריל', year: 2026, month_number: 4 },
  { id: 'month_may_2026', name: 'מאי', year: 2026, month_number: 5 },
  { id: 'month_jun_2026', name: 'יוני', year: 2026, month_number: 6 }
];

const INITIAL_FIXED_EXPENSES: FixedExpense[] = [
  { id: 'fe_1', month_id: 'month_apr_2026', name: 'שכירות סטודיו', amount: 5000, status: 'שולם', notes: 'כולל דמי ניהול' },
  { id: 'fe_2', month_id: 'month_apr_2026', name: 'ארנונה', amount: 800, status: 'שולם חלקית', notes: 'דו חודשי' },
  { id: 'fe_3', month_id: 'month_apr_2026', name: 'חשמל', amount: 1200, status: 'לא שולם', notes: 'הוראת קבע' },
  { id: 'fe_4', month_id: 'month_apr_2026', name: 'אינטרנט וסלולר', amount: 250, status: 'שולם', notes: 'בזק בינלאומי' },
  // May fallback
  { id: 'fe_5', month_id: 'month_may_2026', name: 'שכירות סטודיו', amount: 5000, status: 'שולם', notes: 'כולל דמי ניהול' },
  { id: 'fe_6', month_id: 'month_may_2026', name: 'ארנונה', amount: 800, status: 'שולם', notes: 'דו חודשי' },
  { id: 'fe_7', month_id: 'month_may_2026', name: 'חשמל', amount: 1100, status: 'שולם', notes: 'הוראת קבע' },
  { id: 'fe_8', month_id: 'month_may_2026', name: 'אינטרנט וסלולר', amount: 250, status: 'שולם', notes: 'בזק בינלאומי' }
];

const INITIAL_VARIABLE_EXPENSES: VariableExpense[] = [
  { id: 've_1', month_id: 'month_apr_2026', name: 'חומרי גלם (כסף/זהב)', amount: 15400, date: '2026-04-12', status: 'שולם', notes: 'קנייה מסיטונאי ראשי' },
  { id: 've_2', month_id: 'month_apr_2026', name: 'אריזות ממותגות', amount: 3200, date: '2026-04-15', status: 'שולם חלקית', notes: 'קרטונים ושקיות משי' },
  { id: 've_3', month_id: 'month_apr_2026', name: 'פרסום באינסטגרם', amount: 4500, date: '2026-04-20', status: 'שולם', notes: 'קמפיין פסח סושיאל' },
  { id: 've_4', month_id: 'month_apr_2026', name: 'תיקוני מכונות', amount: 1800, date: '2026-04-25', status: 'לא שולם', notes: 'תיקון מלטשת דיסק' }
];

const INITIAL_DEBTS: Debt[] = [
  { id: 'd_1', month_id: 'month_apr_2026', name: 'הלוואת פתיחה בנק לאומי', monthly_payment: 2500, current_balance: 45000, original_amount: 100000, payment_date: '10' },
  { id: 'd_2', month_id: 'month_apr_2026', name: 'ספק מכונות ליסינג', monthly_payment: 1200, current_balance: 14400, original_amount: 30000, payment_date: '15' }
];

const INITIAL_INCOME: IncomeEntry[] = [
  // Week 1
  { id: 'inc_1_1', month_id: 'month_apr_2026', source: 'מקסימוס', amount: 8500, channel: 'שבוע 1', date: '2026-04-03' },
  { id: 'inc_1_2', month_id: 'month_apr_2026', source: 'UPS', amount: 3200, channel: 'שבוע 1', date: '2026-04-04' },
  { id: 'inc_1_3', month_id: 'month_apr_2026', source: 'מזומן', amount: 1500, channel: 'שבוע 1', date: '2026-04-05' },
  { id: 'inc_1_4', month_id: 'month_apr_2026', source: 'העברה בנקאית', amount: 9000, channel: 'שבוע 1', date: '2026-04-05' },
  { id: 'inc_1_5', month_id: 'month_apr_2026', source: 'משולם / GROW', amount: 12400, channel: 'שבוע 1', date: '2026-04-05' },
  // Week 2
  { id: 'inc_2_1', month_id: 'month_apr_2026', source: 'מקסימוס', amount: 9200, channel: 'שבוע 2', date: '2026-04-10' },
  { id: 'inc_2_2', month_id: 'month_apr_2026', source: 'UPS', amount: 4100, channel: 'שבוע 2', date: '2026-04-11' },
  { id: 'inc_2_3', month_id: 'month_apr_2026', source: 'מזומן', amount: 2000, channel: 'שבוע 2', date: '2026-04-12' },
  { id: 'inc_2_4', month_id: 'month_apr_2026', source: 'העברה בנקאית', amount: 0, channel: 'שבוע 2', date: '2026-04-12' },
  { id: 'inc_2_5', month_id: 'month_apr_2026', source: 'משולם / GROW', amount: 14200, channel: 'שבוע 2', date: '2026-04-12' },
  // Week 3
  { id: 'inc_3_1', month_id: 'month_apr_2026', source: 'מקסימוס', amount: 7800, channel: 'שבוע 3', date: '2026-04-17' },
  { id: 'inc_3_2', month_id: 'month_apr_2026', source: 'UPS', amount: 3500, channel: 'שבוע 3', date: '2026-04-18' },
  { id: 'inc_3_3', month_id: 'month_apr_2026', source: 'מזומן', amount: 1800, channel: 'שבוע 3', date: '2026-04-19' },
  { id: 'inc_3_4', month_id: 'month_apr_2026', source: 'העברה בנקאית', amount: 15000, channel: 'שבוע 3', date: '2026-04-19' },
  { id: 'inc_3_5', month_id: 'month_apr_2026', source: 'משולם / GROW', amount: 11900, channel: 'שבוע 3', date: '2026-04-19' },
  // Week 4
  { id: 'inc_4_1', month_id: 'month_apr_2026', source: 'מקסימוס', amount: 11200, channel: 'שבוע 4', date: '2026-04-24' },
  { id: 'inc_4_2', month_id: 'month_apr_2026', source: 'UPS', amount: 4600, channel: 'שבוע 4', date: '2026-04-25' },
  { id: 'inc_4_3', month_id: 'month_apr_2026', source: 'מזומן', amount: 3500, channel: 'שבוע 4', date: '2026-04-26' },
  { id: 'inc_4_4', month_id: 'month_apr_2026', source: 'העברה בנקאית', amount: 8000, channel: 'שבוע 4', date: '2026-04-26' },
  { id: 'inc_4_5', month_id: 'month_apr_2026', source: 'משולם / GROW', amount: 18400, channel: 'שבוע 4', date: '2026-04-26' }
];

const INITIAL_DELIVERIES: Delivery[] = [
  { id: 'del_1', month_id: 'month_apr_2026', date: '2026-04-05', route_from: 'רמת גן', route_to: 'תל אביב', price: 150, notes: 'משלוח מהיר ללקוח קצה' },
  { id: 'del_2', month_id: 'month_apr_2026', date: '2026-04-12', route_from: 'רמת גן', route_to: 'ירושלים', price: 250, notes: 'איסוף חומרי גלם מיוחדים' },
  { id: 'del_3', month_id: 'month_apr_2026', date: '2026-04-18', route_from: 'תל אביב', route_to: 'חיפה', price: 320, notes: 'מסירת טבעת יהלומי מעבדה' },
  { id: 'del_4', month_id: 'month_apr_2026', date: '2026-04-26', route_from: 'רמת גן', route_to: 'ראשון לציון', price: 180, notes: 'משלוח תכשיטים לתערוכה' }
];

// LocalStorage Helper Initializer
const initializeLocalStorage = () => {
  if (typeof window === 'undefined' || isLiveSupabase) return; // sample rows never land in a live browser
  if (!localStorage.getItem('icediamonds_months')) {
    localStorage.setItem('icediamonds_months', JSON.stringify(INITIAL_MONTHS));
    localStorage.setItem('icediamonds_fixed_expenses', JSON.stringify(INITIAL_FIXED_EXPENSES));
    localStorage.setItem('icediamonds_variable_expenses', JSON.stringify(INITIAL_VARIABLE_EXPENSES));
    localStorage.setItem('icediamonds_debts', JSON.stringify(INITIAL_DEBTS));
    localStorage.setItem('icediamonds_income', JSON.stringify(INITIAL_INCOME));
    localStorage.setItem('icediamonds_deliveries', JSON.stringify(INITIAL_DELIVERIES));
  }
};

initializeLocalStorage();

// Helper functions for mock data storage
const getFromStorage = <T>(key: string): T[] => {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(`icediamonds_${key}`);
  return raw ? JSON.parse(raw) : [];
};

const saveToStorage = <T>(key: string, data: T[]) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(`icediamonds_${key}`, JSON.stringify(data));
};

// POST to one of our server functions with the signed-in session
async function postApi(path: string, body: unknown): Promise<any> {
  const { data } = await supabaseClient!.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: 'צריך להתחבר מחדש למערכת' };
  try {
    const r = await fetch(path, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const res = await r.json().catch(() => null);
    return res && typeof res.ok === 'boolean' ? res : { ok: false, error: `השרת לא הגיב כמו שצריך (${r.status})` };
  } catch {
    return { ok: false, error: 'אין חיבור לאינטרנט או שהשרת לא זמין' };
  }
}

// Generic Client SDK wrap
export interface MonthTotals {
  income: number;
  fixed: number;
  variable: number;
  debts: number;
  deliveries: number; // net price sum (before VAT)
  staff: EmployeeMonth[]; // that month's payroll rows
}

export const dbService = {
  // Authentication
  async login(emailValue: string, passwordValue: string): Promise<{ success: boolean; error?: string; user?: any }> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: emailValue,
        password: passwordValue,
      });
      if (error) return { success: false, error: error.message };
      return { success: true, user: data.user };
    } else {
      // local demo only (npm run dev without keys): a live build without keys refuses everyone
      if (!(import.meta as any).env?.DEV) return { success: false, error: 'המערכת לא מחוברת למסד הנתונים' };
      const user = { email: emailValue.trim().toLowerCase() };
      localStorage.setItem('icediamonds_logged_in_user', JSON.stringify(user));
      return { success: true, user };
    }
  },

  async logout(): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      await supabaseClient.auth.signOut();
    } else {
      localStorage.removeItem('icediamonds_logged_in_user');
    }
  },

  async getCurrentUser(): Promise<any | null> {
    if (isLiveSupabase && supabaseClient) {
      const { data: { user } } = await supabaseClient.auth.getUser();
      return user;
    } else {
      const rawUser = localStorage.getItem('icediamonds_logged_in_user');
      return rawUser ? JSON.parse(rawUser) : null;
    }
  },

  // Months
  async getMonths(): Promise<Month[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('months')
        .select('*')
        .order('year', { ascending: true })
        .order('month_number', { ascending: true });
      if (error) throw error;
      return (data as any) || [];
    } else {
      return getFromStorage<Month>('months');
    }
  },

  async addMonth(name: string, year: number, month_number: number): Promise<Month> {
    const newMonth: Month = {
      id: 'month_gen_' + Math.random().toString(36).substr(2, 9),
      name,
      year,
      month_number
    };
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('months')
        .insert([{ name, year, month_number }])
        .select();
      if (error) throw error;
      return data[0];
    } else {
      const months = getFromStorage<Month>('months');
      months.push(newMonth);
      saveToStorage('months', months);
      return newMonth;
    }
  },

  /**
   * Per-month totals for a set of months (charts, sparklines, month-over-month deltas).
   * One read-only query per table. Deliveries come as the net price sum; payroll comes as the
   * month's employee_months rows (`staff`) so the caller can price them with computePay.
   */
  async getMonthTotals(monthIds: string[]): Promise<Record<string, MonthTotals>> {
    const out: Record<string, MonthTotals> = {};
    monthIds.forEach((id) => (out[id] = { income: 0, fixed: 0, variable: 0, debts: 0, deliveries: 0, staff: [] }));
    if (!monthIds.length) return out;
    const add = (rows: any[], key: 'income' | 'fixed' | 'variable' | 'debts' | 'deliveries', field: string) =>
      rows.forEach((r) => {
        if (out[r.month_id]) out[r.month_id][key] += Number(r[field]) || 0;
      });
    const addStaff = (rows: any[]) =>
      rows.forEach((r) => {
        if (out[r.month_id]) out[r.month_id].staff.push(r);
      });
    if (isLiveSupabase && supabaseClient) {
      const q = (table: string, cols: string) => supabaseClient!.from(table).select(cols).in('month_id', monthIds);
      const [inc, fx, vr, db, dl, st] = await Promise.all([
        q('income_entries', 'month_id,amount'),
        q('fixed_expenses', 'month_id,amount'),
        q('variable_expenses', 'month_id,amount'),
        q('debts', 'month_id,monthly_payment'),
        q('deliveries', 'month_id,price'),
        q('employee_months', '*')
      ]);
      for (const r of [inc, fx, vr, db]) if (r.error) throw r.error;
      add((inc.data as any[]) || [], 'income', 'amount');
      add((fx.data as any[]) || [], 'fixed', 'amount');
      add((vr.data as any[]) || [], 'variable', 'amount');
      add((db.data as any[]) || [], 'debts', 'monthly_payment');
      // optional extras: a failure here only leaves them out of the history
      if (!dl.error) add((dl.data as any[]) || [], 'deliveries', 'price');
      if (!st.error) addStaff((st.data as any[]) || []);
    } else {
      add(getFromStorage<any>('income'), 'income', 'amount');
      add(getFromStorage<any>('fixed_expenses'), 'fixed', 'amount');
      add(getFromStorage<any>('variable_expenses'), 'variable', 'amount');
      add(getFromStorage<any>('debts'), 'debts', 'monthly_payment');
      add(getFromStorage<any>('deliveries'), 'deliveries', 'price');
      addStaff(getFromStorage<any>('employee_months'));
    }
    return out;
  },

  // Fixed Expenses
  async getFixedExpenses(monthId: string): Promise<FixedExpense[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('fixed_expenses')
        .select('*')
        .eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    } else {
      const expenses = getFromStorage<FixedExpense>('fixed_expenses');
      return expenses.filter(e => e.month_id === monthId);
    }
  },

  async saveFixedExpense(expense: Omit<FixedExpense, 'id'> & { id?: string }): Promise<FixedExpense> {
    if (isLiveSupabase && supabaseClient) {
      if (expense.id && !expense.id.startsWith('fe_')) {
        const { data, error } = await supabaseClient
          .from('fixed_expenses')
          .update(expense)
          .eq('id', expense.id)
          .select();
        if (error) throw error;
        return data[0];
      } else {
        const { data, error } = await supabaseClient
          .from('fixed_expenses')
          .insert([expense])
          .select();
        if (error) throw error;
        return data[0];
      }
    } else {
      let expenses = getFromStorage<FixedExpense>('fixed_expenses');
      if (expense.id) {
        expenses = expenses.map(e => e.id === expense.id ? { ...e, ...expense } as FixedExpense : e);
        saveToStorage('fixed_expenses', expenses);
        return expense as FixedExpense;
      } else {
        const newEx: FixedExpense = {
          ...expense,
          id: 'fe_' + Math.random().toString(36).substr(2, 9),
        } as FixedExpense;
        expenses.push(newEx);
        saveToStorage('fixed_expenses', expenses);
        return newEx;
      }
    }
  },

  async deleteFixedExpense(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      const { error } = await supabaseClient
        .from('fixed_expenses')
        .delete()
        .eq('id', id);
      if (error) throw error;
    } else {
      let expenses = getFromStorage<FixedExpense>('fixed_expenses');
      expenses = expenses.filter(e => e.id !== id);
      saveToStorage('fixed_expenses', expenses);
    }
  },

  // Variable Expenses
  async getVariableExpenses(monthId: string): Promise<VariableExpense[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('variable_expenses')
        .select('*')
        .eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    } else {
      const expenses = getFromStorage<VariableExpense>('variable_expenses');
      return expenses.filter(e => e.month_id === monthId);
    }
  },

  async saveVariableExpense(expense: Omit<VariableExpense, 'id'> & { id?: string }): Promise<VariableExpense> {
    if (isLiveSupabase && supabaseClient) {
      // An empty date ("unknown" billing day) must be stored as NULL, not ''
      const payload: any = { ...expense, date: expense.date ? expense.date : null };
      if (expense.id && !expense.id.startsWith('ve_')) {
        const { data, error } = await supabaseClient
          .from('variable_expenses')
          .update(payload)
          .eq('id', expense.id)
          .select();
        if (error) throw error;
        return data[0];
      } else {
        const { data, error } = await supabaseClient
          .from('variable_expenses')
          .insert([payload])
          .select();
        if (error) throw error;
        return data[0];
      }
    } else {
      let expenses = getFromStorage<VariableExpense>('variable_expenses');
      if (expense.id) {
        expenses = expenses.map(e => e.id === expense.id ? { ...e, ...expense } as VariableExpense : e);
        saveToStorage('variable_expenses', expenses);
        return expense as VariableExpense;
      } else {
        const newEx: VariableExpense = {
          ...expense,
          id: 've_' + Math.random().toString(36).substr(2, 9),
        } as VariableExpense;
        expenses.push(newEx);
        saveToStorage('variable_expenses', expenses);
        return newEx;
      }
    }
  },

  async deleteVariableExpense(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      const { error } = await supabaseClient
        .from('variable_expenses')
        .delete()
        .eq('id', id);
      if (error) throw error;
    } else {
      let expenses = getFromStorage<VariableExpense>('variable_expenses');
      expenses = expenses.filter(e => e.id !== id);
      saveToStorage('variable_expenses', expenses);
    }
  },

  // Debts
  async getDebts(monthId: string): Promise<Debt[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('debts')
        .select('*')
        .eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    } else {
      const debts = getFromStorage<Debt>('debts');
      // If none found for this month, copy from another month or create init
      const currentMonthDebts = debts.filter(d => d.month_id === monthId);
      if (currentMonthDebts.length === 0) {
        // Carry forward from previous or initial
        const initialWithCurMonth = INITIAL_DEBTS.map(d => ({ ...d, id: 'd_gen_' + Math.random().toString(36).substr(2, 5), month_id: monthId }));
        saveToStorage('debts', [...debts, ...initialWithCurMonth]);
        return initialWithCurMonth;
      }
      return currentMonthDebts;
    }
  },

  async saveDebt(debt: Omit<Debt, 'id'> & { id?: string }): Promise<Debt> {
    if (isLiveSupabase && supabaseClient) {
      if (debt.id && !debt.id.startsWith('d_')) {
        const { data, error } = await supabaseClient
          .from('debts')
          .update(debt)
          .eq('id', debt.id)
          .select();
        if (error) throw error;
        return data[0];
      } else {
        const { data, error } = await supabaseClient
          .from('debts')
          .insert([debt])
          .select();
        if (error) throw error;
        return data[0];
      }
    } else {
      let debts = getFromStorage<Debt>('debts');
      if (debt.id) {
        debts = debts.map(d => d.id === debt.id ? { ...d, ...debt } as Debt : d);
        saveToStorage('debts', debts);
        return debt as Debt;
      } else {
        const newDebt: Debt = {
          ...debt,
          id: 'd_' + Math.random().toString(36).substr(2, 9),
        } as Debt;
        debts.push(newDebt);
        saveToStorage('debts', debts);
        return newDebt;
      }
    }
  },

  async deleteDebt(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      const { error } = await supabaseClient
        .from('debts')
        .delete()
        .eq('id', id);
      if (error) throw error;
    } else {
      let debts = getFromStorage<Debt>('debts');
      debts = debts.filter(d => d.id !== id);
      saveToStorage('debts', debts);
    }
  },

  // Income Entries
  async getIncomeEntries(monthId: string): Promise<IncomeEntry[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('income_entries')
        .select('*')
        .eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    } else {
      const incomes = getFromStorage<IncomeEntry>('income');
      return incomes.filter(i => i.month_id === monthId);
    }
  },

  async saveIncomeEntry(income: Omit<IncomeEntry, 'id'> & { id?: string }): Promise<IncomeEntry> {
    if (isLiveSupabase && supabaseClient) {
      if (income.id && !income.id.startsWith('inc_')) {
        const { data, error } = await supabaseClient
          .from('income_entries')
          .update(income)
          .eq('id', income.id)
          .select();
        if (error) throw error;
        return data[0];
      } else {
        const { data, error } = await supabaseClient
          .from('income_entries')
          .insert([income])
          .select();
        if (error) throw error;
        return data[0];
      }
    } else {
      let incomes = getFromStorage<IncomeEntry>('income');
      if (income.id) {
        incomes = incomes.map(i => i.id === income.id ? { ...i, ...income } as IncomeEntry : i);
        saveToStorage('income', incomes);
        return income as IncomeEntry;
      } else {
        const newInc: IncomeEntry = {
          ...income,
          id: 'inc_' + Math.random().toString(36).substr(2, 9),
        } as IncomeEntry;
        incomes.push(newInc);
        saveToStorage('income', incomes);
        return newInc;
      }
    }
  },

  async deleteIncomeEntry(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      const { error } = await supabaseClient
        .from('income_entries')
        .delete()
        .eq('id', id);
      if (error) throw error;
    } else {
      let incomes = getFromStorage<IncomeEntry>('income');
      incomes = incomes.filter(i => i.id !== id);
      saveToStorage('income', incomes);
    }
  },

  // Deliveries
  async getDeliveries(monthId: string): Promise<Delivery[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('deliveries')
        .select('*')
        .eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    } else {
      const deliveries = getFromStorage<Delivery>('deliveries');
      return deliveries.filter(d => d.month_id === monthId);
    }
  },

  async saveDelivery(delivery: Omit<Delivery, 'id'> & { id?: string }): Promise<Delivery> {
    if (isLiveSupabase && supabaseClient) {
      if (delivery.id && !delivery.id.startsWith('del_')) {
        const { data, error } = await supabaseClient
          .from('deliveries')
          .update(delivery)
          .eq('id', delivery.id)
          .select();
        if (error) throw error;
        return data[0];
      } else {
        const { data, error } = await supabaseClient
          .from('deliveries')
          .insert([delivery])
          .select();
        if (error) throw error;
        return data[0];
      }
    } else {
      let deliveries = getFromStorage<Delivery>('deliveries');
      if (delivery.id) {
        deliveries = deliveries.map(d => d.id === delivery.id ? { ...d, ...delivery } as Delivery : d);
        saveToStorage('deliveries', deliveries);
        return delivery as Delivery;
      } else {
        const newDel: Delivery = {
          ...delivery,
          id: 'del_' + Math.random().toString(36).substr(2, 9),
        } as Delivery;
        deliveries.push(newDel);
        saveToStorage('deliveries', deliveries);
        return newDel;
      }
    }
  },

  async deleteDelivery(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      const { error } = await supabaseClient
        .from('deliveries')
        .delete()
        .eq('id', id);
      if (error) throw error;
    } else {
      let deliveries = getFromStorage<Delivery>('deliveries');
      deliveries = deliveries.filter(d => d.id !== id);
      saveToStorage('deliveries', deliveries);
    }
  },

  // Employees (persistent, not per month)
  async getEmployees(): Promise<Employee[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('employees')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as any) || [];
    }
    return getFromStorage<Employee>('employees');
  },

  async saveEmployee(emp: Omit<Employee, 'id'> & { id?: string }): Promise<Employee> {
    if (isLiveSupabase && supabaseClient) {
      const query = emp.id
        ? supabaseClient.from('employees').update(emp).eq('id', emp.id)
        : supabaseClient.from('employees').insert([emp]);
      const { data, error } = await query.select();
      if (error) throw error;
      return data[0];
    }
    let list = getFromStorage<Employee>('employees');
    if (emp.id) {
      list = list.map(e => (e.id === emp.id ? { ...e, ...emp } as Employee : e));
      saveToStorage('employees', list);
      return emp as Employee;
    }
    const created = { ...emp, id: 'emp_' + Math.random().toString(36).slice(2, 11) } as Employee;
    saveToStorage('employees', [...list, created]);
    return created;
  },

  async deleteEmployee(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      // Monthly rows are removed by the ON DELETE CASCADE foreign key
      const { error } = await supabaseClient.from('employees').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    saveToStorage('employees', getFromStorage<Employee>('employees').filter(e => e.id !== id));
    saveToStorage('employee_months', getFromStorage<EmployeeMonth>('employee_months').filter(m => m.employee_id !== id));
  },

  // Per-month payroll numbers
  async getEmployeeMonths(monthId: string): Promise<EmployeeMonth[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('employee_months')
        .select('*')
        .eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    }
    return getFromStorage<EmployeeMonth>('employee_months').filter(m => m.month_id === monthId);
  },

  // Insert or update the row for (employee, month) — there is at most one
  async saveEmployeeMonth(row: Omit<EmployeeMonth, 'id'> & { id?: string }): Promise<EmployeeMonth> {
    if (isLiveSupabase && supabaseClient) {
      const { id: _ignored, ...payload } = row;
      const { data, error } = await supabaseClient
        .from('employee_months')
        .upsert([payload], { onConflict: 'employee_id,month_id' })
        .select();
      if (error) throw error;
      return data[0];
    }
    const list = getFromStorage<EmployeeMonth>('employee_months');
    const existing = list.find(m => m.employee_id === row.employee_id && m.month_id === row.month_id);
    if (existing) {
      const updated = { ...existing, ...row, id: existing.id };
      saveToStorage('employee_months', list.map(m => (m.id === existing.id ? updated : m)));
      return updated;
    }
    const created = { ...row, id: 'em_' + Math.random().toString(36).slice(2, 11) } as EmployeeMonth;
    saveToStorage('employee_months', [...list, created]);
    return created;
  },

  // ---------- Suppliers of variable expenses ----------
  async getSuppliers(): Promise<Supplier[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient.from('suppliers').select('*').eq('kind', 'variable').order('name');
      if (error) throw error;
      return (data as any) || [];
    }
    // demo: same as the SQL migration — one supplier per variable-expense name, rows linked to it
    let list = getFromStorage<Supplier>('suppliers');
    const rows = getFromStorage<VariableExpense>('variable_expenses');
    let changed = false;
    for (const r of rows) {
      const name = String(r.name || '').trim();
      if (!name) continue;
      let s = list.find((x) => x.name === name);
      if (!s) {
        s = { id: 'sup_' + Math.random().toString(36).slice(2, 11), name, kind: 'variable', vat_exempt: false, mood: 'happy', active: true };
        list = [...list, s];
        changed = true;
      }
      if (!r.supplier_id) {
        r.supplier_id = s.id;
        changed = true;
      }
    }
    if (changed) {
      saveToStorage('suppliers', list);
      saveToStorage('variable_expenses', rows);
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  },

  async saveSupplier(row: Partial<Supplier> & { name: string }): Promise<Supplier> {
    if (isLiveSupabase && supabaseClient) {
      const payload = { kind: 'variable', ...row };
      const query = row.id ? supabaseClient.from('suppliers').update(payload).eq('id', row.id) : supabaseClient.from('suppliers').insert([payload]);
      const { data, error } = await query.select();
      if (error) throw error;
      return data[0];
    }
    const list = getFromStorage<Supplier>('suppliers');
    if (row.id) {
      const next = list.map((x) => (x.id === row.id ? ({ ...x, ...row } as Supplier) : x));
      saveToStorage('suppliers', next);
      return next.find((x) => x.id === row.id)!;
    }
    const created = { kind: 'variable', vat_exempt: false, mood: 'happy', active: true, ...row, id: 'sup_' + Math.random().toString(36).slice(2, 11) } as Supplier;
    saveToStorage('suppliers', [...list, created]);
    return created;
  },

  // ---------- Daily orders (daily income report) ----------
  async getDailyOrders(monthId: string): Promise<DailyOrders[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient.from('daily_orders').select('*').eq('month_id', monthId);
      if (error) throw error;
      return (data as any) || [];
    }
    return getFromStorage<DailyOrders>('daily_orders').filter((d) => d.month_id === monthId);
  },

  /** One row per date: insert or update the orders count of that day. */
  async saveDailyOrders(row: { month_id: string; date: string; orders: number }): Promise<DailyOrders> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient.from('daily_orders').upsert([row], { onConflict: 'date' }).select();
      if (error) throw error;
      return data[0];
    }
    const list = getFromStorage<DailyOrders>('daily_orders');
    const existing = list.find((d) => d.date === row.date);
    const saved = { ...(existing || { id: 'do_' + Math.random().toString(36).slice(2, 11) }), ...row } as DailyOrders;
    saveToStorage('daily_orders', existing ? list.map((d) => (d.date === row.date ? saved : d)) : [...list, saved]);
    return saved;
  },

  // ---------- Invoices → morning (expense drafts) ----------
  // The list of what was sent (✓ / ✗). Files are not stored in the app.
  async getInvoiceUploads(limit = 1000): Promise<InvoiceUpload[]> {
    if (isLiveSupabase && supabaseClient) {
      const { data, error } = await supabaseClient
        .from('invoice_uploads')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data as any) || [];
    }
    return getFromStorage<InvoiceUpload>('invoice_uploads')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async saveInvoiceUpload(row: Partial<InvoiceUpload> & { file_name: string }): Promise<InvoiceUpload> {
    if (isLiveSupabase && supabaseClient) {
      const query = row.id
        ? supabaseClient.from('invoice_uploads').update(row).eq('id', row.id)
        : supabaseClient.from('invoice_uploads').insert([row]);
      const { data, error } = await query.select();
      if (error) throw error;
      return data[0];
    }
    const list = getFromStorage<InvoiceUpload>('invoice_uploads');
    if (row.id) {
      const updated = list.map((x) => (x.id === row.id ? ({ ...x, ...row } as InvoiceUpload) : x));
      saveToStorage('invoice_uploads', updated);
      return updated.find((x) => x.id === row.id)!;
    }
    const created = {
      status: 'pending',
      error: null,
      morning_key: null,
      uploaded_by: null,
      file_size: 0,
      file_type: '',
      ...row,
      id: 'inv_' + Math.random().toString(36).slice(2, 11),
      created_at: new Date().toISOString()
    } as InvoiceUpload;
    saveToStorage('invoice_uploads', [created, ...list]);
    return created;
  },

  async deleteInvoiceUpload(id: string): Promise<void> {
    if (isLiveSupabase && supabaseClient) {
      const { error } = await supabaseClient.from('invoice_uploads').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    saveToStorage('invoice_uploads', getFromStorage<InvoiceUpload>('invoice_uploads').filter((x) => x.id !== id));
  },

  /**
   * Send one file to morning through our server function (/api/morning-upload).
   * The morning API key stays on the server; the browser only proves it is signed in.
   * Demo mode (no Supabase) pretends: a file whose name contains "fail" fails, the rest succeed.
   */
  /** The latest expense drafts as morning sees them (status: new / failed / declined). Read only. */
  async getMorningDrafts(days = 7): Promise<{ ok: boolean; error?: string; items?: { id: string; status: string; created: string | null; supplier: string | null; amount: number | null; date: string | null }[] }> {
    if (!(isLiveSupabase && supabaseClient)) {
      await new Promise((r) => setTimeout(r, 500));
      return { ok: true, items: [{ id: 'demo1', status: 'new', created: new Date().toISOString(), supplier: 'ספק לדוגמה', amount: 800, date: null }] };
    }
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, error: 'צריך להתחבר מחדש למערכת' };
    try {
      const r = await fetch(`/api/morning-drafts?days=${days}`, { headers: { Authorization: `Bearer ${token}` } });
      const res = await r.json().catch(() => null);
      return res && typeof res.ok === 'boolean' ? res : { ok: false, error: `השרת לא הגיב כמו שצריך (${r.status})` };
    } catch {
      return { ok: false, error: 'אין חיבור לאינטרנט או שהשרת לא זמין' };
    }
  },

  /**
   * The employee list from the staff app (read only, through /api/staff-roster).
   * Demo mode returns fictional people so the matching screen can be shown without live data.
   */
  async getStaffRoster(month?: string): Promise<{ ok: boolean; error?: string; month?: string; generated_at?: string; employees?: StaffAppEmployee[] }> {
    if (!(isLiveSupabase && supabaseClient)) {
      await new Promise((r) => setTimeout(r, 600));
      const e = (staff_id: string, name: string, closer_name: string, pay_type: string, employment_type: string, hourly_rate: number, monthly_salary: number, commission_pct: number, total: number, commission_waiting: number, active = true): StaffAppEmployee =>
        ({ staff_id, name, closer_name, active, pay_type, employment_type, hourly_rate, monthly_salary, commission_pct, total, commission_waiting });
      return {
        ok: true,
        month: new Date().toISOString().slice(0, 7),
        generated_at: new Date().toISOString(),
        employees: [
          e('demo-1', 'נועה לוי', 'נועה', 'hourly', 'payslip', 45, 0, 10, 4120, 310),
          e('demo-2', 'יואב כהן', 'יואב', 'hourly', 'payslip', 42, 0, 8, 3380, 0),
          e('demo-3', 'מאיה ברק', 'מאיה', 'monthly', 'exempt', 0, 900, 0, 900, 0),
          e('demo-4', 'רון שלום', 'רון', 'hourly', 'payslip', 40, 0, 0, 1240, 0, false)
        ]
      };
    }
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, error: 'צריך להתחבר מחדש למערכת' };
    try {
      const q = month && /^\d{4}-\d{2}$/.test(month) ? `?m=${month}` : '';
      const r = await fetch(`/api/staff-roster${q}`, { headers: { Authorization: `Bearer ${token}` } });
      const res = await r.json().catch(() => null);
      return res && typeof res.ok === 'boolean' ? res : { ok: false, error: `השרת לא הגיב כמו שצריך (${r.status})` };
    } catch {
      return { ok: false, error: 'אין חיבור לאינטרנט או שהשרת לא זמין' };
    }
  },

  /** Saves the approved matching table and pulls this month's pay (POST /api/staff-link). */
  async applyStaffLinks(pairs: Record<string, string | null>): Promise<{ ok: boolean; error?: string; saved?: any; sync?: { ok: boolean; message: string } }> {
    if (!(isLiveSupabase && supabaseClient)) {
      await new Promise((r) => setTimeout(r, 700));
      return { ok: false, error: 'מצב הדגמה: השמירה עובדת רק במערכת האמיתית' };
    }
    return postApi('/api/staff-link', { pairs });
  },

  /** "רענן מאפליקציית העובדים": the same pull the nightly job does (POST /api/staff-sync). */
  async runStaffSync(): Promise<{ ok: boolean; error?: string; message?: string }> {
    if (!(isLiveSupabase && supabaseClient)) {
      await new Promise((r) => setTimeout(r, 700));
      return { ok: true, message: 'מצב הדגמה: אין נתונים אמיתיים לעדכן' };
    }
    const res = await postApi('/api/staff-sync', {});
    return res.ok === false && !res.message ? res : { ...res, error: res.ok ? undefined : res.message };
  },

  /** The latest sync run, and the latest successful one (for "עודכן לאחרונה"). Null when none yet. */
  async getLastSync(): Promise<{ last: SyncLogRow | null; lastOk: SyncLogRow | null }> {
    if (!(isLiveSupabase && supabaseClient)) return { last: null, lastOk: null };
    const pick = async (okOnly: boolean) => {
      let q = supabaseClient!.from('sync_log').select('*').order('ran_at', { ascending: false }).limit(1);
      if (okOnly) q = q.eq('ok', true);
      const { data, error } = await q;
      if (error) return null; // table not created yet
      return ((data as any[]) || [])[0] || null;
    };
    const [last, lastOk] = await Promise.all([pick(false), pick(true)]);
    return { last, lastOk };
  },

  async sendInvoiceToMorning(file: File): Promise<{ ok: boolean; error?: string; key?: string | null }> {
    if (!(isLiveSupabase && supabaseClient)) {
      await new Promise((r) => setTimeout(r, 900 + Math.random() * 700));
      return /fail/i.test(file.name) ? { ok: false, error: 'מצב הדגמה: שליחה לדוגמה שנכשלה' } : { ok: true, key: `demo/${file.name}` };
    }
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, error: 'צריך להתחבר מחדש למערכת' };
    const body = new FormData();
    body.append('file', file, file.name);
    try {
      const r = await fetch('/api/morning-upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
      const res = await r.json().catch(() => null);
      if (res && typeof res.ok === 'boolean') return res;
      return { ok: false, error: r.status === 413 ? 'הקובץ גדול מ-4MB' : `השרת לא הגיב כמו שצריך (${r.status})` };
    } catch {
      return { ok: false, error: 'אין חיבור לאינטרנט או שהשרת לא זמין' };
    }
  }
};
