/*
 * עובדים ושכר, once people are linked to the staff app (ice-staff-app).
 * One question per screen: which salaries are paid this month, and why.
 * Like a payslip, the month open in the finance system pays the work of the month before it, on the 10th
 * (December's work is paid on 10 January). The open month's own work shows below as "so far".
 * Every number comes from the staff app; the only thing edited here is "שולם / לא שולם".
 */
import { useEffect, useRef, useState } from 'react'
import Icon from '../Icon'
import { Avatar, Kpi, PageHead, StatusPill, nextStatus } from '../kit'
import { ils } from '../lib'
import { dbService } from '../../lib/supabase'
import { computePay, monthName, payMonthName, SALARY_DAY } from '../../lib/payroll'
import { Modal, MonthBar } from './common'
import StaffMatch from './StaffMatch'

const n = (v) => Number(v) || 0
const AUTO_MS = 5 * 60_000 // auto-refresh on open if the last update is older than 5 minutes
const hoursText = (h) => (Number.isInteger(h) ? String(h) : h.toFixed(1))
const when = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const day = (x) => x.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })
  const today = day(new Date())
  const yesterday = day(new Date(Date.now() - 86_400_000))
  return day(d) === today ? `היום ב-${time}` : day(d) === yesterday ? `אתמול ב-${time}` : `${d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' })} ב-${time}`
}

/** What one person cost and the plain-language reason, from the synced month row. */
function costOf(emp, m, employees, byEmp) {
  const pay = computePay(emp, m, employees, byEmp)
  const synced = Boolean(m?.synced_at)
  const hours = n(m?.hours)
  const paidSales = n(m?.deals_paid_amount)
  const deals = n(m?.deals_count)
  const dealsText = deals === 1 ? 'מעסקה אחת ששולמה' : deals > 1 ? `מ-${deals} עסקאות ששולמו` : 'מעסקאות ששולמו'
  return {
    synced,
    total: pay.total,
    hoursPay: pay.hourlyPay,
    hoursLine: hours > 0 || pay.hourlyPay > 0 ? `${hoursText(hours)} שעות × ${ils(n(emp.hourly_rate))}` : '',
    hoursWaiting: n(m?.hours_waiting),
    commission: pay.ownCommission,
    commissionLine: paidSales > 0 ? `${n(emp.commission_pct)}% ${dealsText} (${ils(paidSales)})` : n(emp.commission_pct) > 0 ? `${n(emp.commission_pct)}%, אין עדיין עסקאות ששולמו` : '',
    fixed: pay.fixedPay,
    waiting: n(m?.commission_waiting)
  }
}

export default function PayrollFromApp(props) {
  const { employees = [], allEmployees = employees, employeeMonths = [], runningMonths = [], payrollMonth = null, activeMonthId, months = [], onChangeMonth, onAddMonth, onSaveEmployeeMonth, onPayrollChanged, notify } = props
  const openMonth = months.find((m) => m.id === activeMonthId)
  const workName = monthName(payrollMonth) // "נובמבר": the work paid now
  const openName = monthName(openMonth) // "דצמבר": the open month, paid next month
  const nextName = payMonthName(openMonth) // "ינואר"
  const [matching, setMatching] = useState(false)
  const [sync, setSync] = useState({ last: null, lastOk: null })
  const [syncing, setSyncing] = useState(false)

  const loadSync = () =>
    dbService
      .getLastSync()
      .then((s) => (setSync(s), s))
      .catch(() => ({ last: null, lastOk: null }))

  // quiet = the automatic refresh on opening the screen: no toast, the status line tells the story
  const refresh = async (quiet = false) => {
    setSyncing(true)
    const res = await dbService.runStaffSync()
    setSyncing(false)
    if (!quiet) notify?.(res.ok ? 'עודכן מאפליקציית העובדים' : `העדכון נכשל: ${res.error}`, { tone: res.ok ? 'success' : 'error', duration: 7000 })
    onPayrollChanged?.()
    loadSync()
  }

  // Opening the screen refreshes by itself when the last good update is older than AUTO_MS,
  // so the numbers are current without pressing anything. Once per visit (the ref survives StrictMode).
  const autoRan = useRef(false)
  useEffect(() => {
    loadSync().then((s) => {
      if (autoRan.current) return
      autoRan.current = true
      const age = s.lastOk ? Date.now() - new Date(s.lastOk.ran_at).getTime() : Infinity
      if (age > AUTO_MS) refresh(true)
    })
  }, [])

  const byEmp = {}
  employeeMonths.forEach((m) => (byEmp[m.employee_id] = m))
  const rows = employees
    .map((e) => ({ emp: e, cost: costOf(e, byEmp[e.id], employees, byEmp), status: byEmp[e.id]?.status || 'לא שולם' }))
    .sort((a, b) => b.cost.total - a.cost.total || a.emp.name.localeCompare(b.emp.name, 'he'))
  const total = rows.reduce((a, r) => a + r.cost.total, 0)
  const paid = rows.filter((r) => r.status === 'שולם').reduce((a, r) => a + r.cost.total, 0)
  const waiting = rows.reduce((a, r) => a + r.cost.waiting, 0)
  const notSynced = rows.every((r) => !r.cost.synced)

  // the open month's own work so far (paid next month)
  const runBy = {}
  runningMonths.forEach((m) => (runBy[m.employee_id] = m))
  const runningTotal = employees.reduce((a, e) => a + computePay(e, runBy[e.id], employees, runBy).total, 0)
  const runningSynced = employees.some((e) => runBy[e.id]?.synced_at)

  const setStatus = (r, status) => payrollMonth && onSaveEmployeeMonth({ employee_id: r.emp.id, month_id: payrollMonth.id, status, notes: byEmp[r.emp.id]?.notes || '' })
  const cycle = (r) => {
    const prev = r.status
    const next = nextStatus(prev)
    setStatus(r, next)
    if (next === 'שולם') notify?.(`סומן כשולם: ${r.emp.name}`, { tone: 'success', duration: 7000, action: { label: 'בטל', run: () => setStatus(r, prev) } })
  }

  // what the last run reported that needs Amit: new people in the app, a month not opened yet
  const results = sync.last?.details?.results || []
  const newPeople = Math.max(0, ...results.map((x) => n(x.unlinked)))
  const closedMonth = results.find((x) => x.status === 'no_month')
  const failed = sync.last && !sync.last.ok

  const money = (v) => (v > 0 ? ils(v) : <span className="pa-dash">—</span>)

  return (
    <div className="page">
      <PageHead
        title="עובדים ושכר"
        sub={
          payrollMonth ? (
            <>
              משכורות {workName}, לתשלום עד {SALARY_DAY} ב{openName}: <b>{ils(total)}</b>
            </>
          ) : (
            <>אין משכורות לתשלום ב{openName}</>
          )
        }
      >
        <MonthBar months={months} value={activeMonthId} onChange={onChangeMonth} onAdd={onAddMonth} />
        <button className="btn btn--primary" onClick={() => refresh()} disabled={syncing}>
          <Icon name="refresh" className={syncing ? 'ice-spin' : ''} /> {syncing ? 'מעדכן' : 'רענן מהאפליקציה'}
        </button>
      </PageHead>

      <div className={`pa-sync ${failed ? 'is-bad' : ''}`} role="status">
        <Icon name={syncing ? 'refresh' : failed ? 'bell' : 'check'} className={syncing ? 'ice-spin' : ''} />
        {syncing ? (
          <span>מתעדכן מאפליקציית העובדים</span>
        ) : failed ? (
          <span>
            העדכון האחרון נכשל ({when(sync.last.ran_at)}): {sync.last.message} המספרים כאן הם מהעדכון הקודם.
          </span>
        ) : sync.lastOk ? (
          <span>עודכן מאפליקציית העובדים {when(sync.lastOk.ran_at)}</span>
        ) : (
          <span>עוד לא היה עדכון. לוחצים "רענן מהאפליקציה".</span>
        )}
        <button type="button" className="pa-link" onClick={() => setMatching(true)}>
          <Icon name="link" /> התאמת עובדים
        </button>
      </div>
      {newPeople > 0 && (
        <p className="pa-note">
          יש {newPeople === 1 ? 'עובד חדש' : `${newPeople} עובדים חדשים`} באפליקציה שעוד לא {newPeople === 1 ? 'מופיע' : 'מופיעים'} כאן.{' '}
          <button type="button" className="pa-link" onClick={() => setMatching(true)}>
            להוסיף
          </button>
        </p>
      )}
      {closedMonth && <p className="pa-note">{sync.last.message.split('. ').find((s) => s.includes('לא נפתח'))}. פותחים אותו בבחירת החודש למעלה.</p>}

      <div className="grid-kpi pa-kpis">
        <Kpi icon="users" label={`משכורות ${workName || 'החודש הקודם'}`} value={total} d={0} foot={waiting > 0 ? `לא כולל ${ils(waiting, 2)} עמלות שהלקוח עוד לא שילם` : `לתשלום עד ${SALARY_DAY} ב${openName}`} />
        <Kpi icon="clock" label="נשאר לשלם" value={total - paid} tone="red" d={1} foot={`${rows.filter((r) => r.status !== 'שולם' && r.cost.total > 0).length} עובדים`} />
        <Kpi icon="check" label="כבר שילמתי" value={paid} tone="teal" d={2} />
      </div>

      <p className="pa-running" role="note">
        <Icon name="clock" />
        <span>
          העבודה של {openName} עד עכשיו: <b>{runningSynced ? ils(runningTotal) : 'עוד אין נתונים'}</b>. זה ישולם עד {SALARY_DAY} ב{nextName}, ויופיע לתשלום בחודש {nextName}.
        </span>
      </p>

      <section className="card card-pad card-in" style={{ '--d': 3 }}>
        {!payrollMonth ? (
          <p className="pa-empty">החודש שלפני {openName} לא פתוח במערכת, ולכן אין משכורות לתשלום בחודש הזה.</p>
        ) : notSynced ? (
          <p className="pa-empty">אין עדיין נתונים של {workName} מאפליקציית העובדים. לוחצים "רענן מהאפליקציה".</p>
        ) : (
          <>
            <div className="pa-table" role="table" aria-label="עלות שכר לכל עובד">
              <div className="pa-row pa-head" role="row">
                <span>עובד</span>
                <span>שעות</span>
                <span>עמלה</span>
                <span>שכר קבוע</span>
                <span>שכר {workName}</span>
                <span>שולם?</span>
              </div>
              {rows.map((r) => (
                <div key={r.emp.id} className={`pa-row ${r.cost.total === 0 ? 'is-zero' : ''}`} role="row">
                  <span className="person">
                    <Avatar name={r.emp.name} />
                    <b>{r.emp.name}</b>
                  </span>
                  <span className={`pa-cell ${!r.cost.hoursPay && !r.cost.hoursLine && !r.cost.hoursWaiting ? 'is-none' : ''}`} data-label="שעות">
                    {money(r.cost.hoursPay)}
                    {r.cost.hoursLine && <small>{r.cost.hoursLine}</small>}
                    {r.cost.hoursWaiting > 0 && <small className="pa-wait">עוד {hoursText(r.cost.hoursWaiting)} שעות מחכות לאישור</small>}
                  </span>
                  <span className={`pa-cell ${!r.cost.commission && !r.cost.commissionLine && !r.cost.waiting ? 'is-none' : ''}`} data-label="עמלה">
                    {money(r.cost.commission)}
                    {r.cost.commissionLine && <small>{r.cost.commissionLine}</small>}
                    {r.cost.waiting > 0 && <small className="pa-wait">עוד {ils(r.cost.waiting, 2)} כשהלקוח ישלם</small>}
                  </span>
                  <span className={`pa-cell ${!r.cost.fixed ? 'is-none' : ''}`} data-label="שכר קבוע">
                    {money(r.cost.fixed)}
                  </span>
                  <span className="pa-total">{ils(r.cost.total)}</span>
                  <span className="pa-status">{r.cost.total > 0 && <StatusPill status={r.status} onClick={() => cycle(r)} />}</span>
                </div>
              ))}
              <div className="pa-row pa-sum" role="row">
                <span>סה״כ</span>
                <span />
                <span />
                <span />
                <span className="pa-total">{ils(total)}</span>
                <span />
              </div>
            </div>
            <p className="pa-foot">כל המספרים מגיעים מאפליקציית העובדים ומתעדכנים לבד כל לילה, עד יום התשלום. כאן רק מסמנים מה כבר שולם.</p>
          </>
        )}
      </section>

      {matching && (
        <Modal label="התאמת עובדים לאפליקציה" className="ice-match-modal" onClose={() => setMatching(false)}>
          {(close) => (
            <StaffMatch
              employees={allEmployees}
              close={close}
              notify={notify}
              onSaved={() => {
                onPayrollChanged?.()
                loadSync()
              }}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
