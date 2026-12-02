/* Oren's dashboard (his personal link). Built on the courier-desk structure, in Ice Diamonds' own navy and gold
   so it never looks like the office system:
   עכשיו: what is open right now, with the אספתי / מסרתי buttons.
   החודש: one loud card "סגרת ב<month>", six months of activity, and the month as a diary by day.
   מזומן: cash still with him and "העברתי לאליאב".
   A navy glass bar at the bottom switches between them. */
import { useEffect, useMemo, useState } from 'react'
import Icon from '../orbit/Icon'
import { ils, useCountUpText } from '../orbit/lib'
import { dbService } from '../lib/supabase'
import { Cash, Today } from './CourierPage'
import './courier-desk.css'

const n0 = (v) => Number(v) || 0
const key = (y, m) => `${y}-${m}`
const heMonth = (y, m) => new Date(y, m - 1, 15).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })
const shortMonth = (y, m) => new Date(y, m - 1, 15).toLocaleDateString('he-IL', { month: 'short' })
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : '')
const dayName = (date) => {
  const d = new Date(`${date}T12:00:00`)
  return isNaN(d) ? date : d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })
}
const shift = ({ year, month_number }, by) => {
  const d = new Date(year, month_number - 1 + by, 15)
  return { year: d.getFullYear(), month_number: d.getMonth() + 1 }
}
const sum = (jobs) => jobs.reduce((a, j) => a + n0(j.price), 0)

export default function CourierDesk({ token, data }) {
  const [view, setView] = useState(data.active.length ? 'now' : 'month')
  const [active, setActive] = useState(data.active)
  const [done, setDone] = useState([])
  const [months, setMonths] = useState({ [key(data.shownMonth.year, data.shownMonth.month_number)]: data.month })
  const [shown, setShown] = useState(data.shownMonth)

  const load = (ym) => {
    const k = key(ym.year, ym.month_number)
    if (months[k]) return
    dbService.getCourierPageMonth(token, ym.year, ym.month_number).then((jobs) => setMonths((m) => ({ ...m, [k]: jobs })))
  }
  const prev = shift(shown, -1)
  useEffect(() => {
    load(shown)
    load(prev)
  }, [shown.year, shown.month_number]) // eslint-disable-line react-hooks/exhaustive-deps

  const allMonthJobs = Object.values(months).flat()
  const [serverCash, setServerCash] = useState(data.cash || null) // live: cash he holds, from any month
  const [err, setErr] = useState('')
  const cashJobs = [...done, ...(serverCash || allMonthJobs)].filter((j, i, arr) => n0(j.cash_collected) > 0 && !j.cash_arrived_at && arr.findIndex((x) => x.id === j.id) === i)
  const cashTotal = cashJobs.reduce((a, j) => a + n0(j.cash_collected), 0)

  // every tap goes to the server first; the screen changes only after it said yes
  const ask = async (body) => {
    setErr('')
    const res = await dbService.courierPageAction(token, body)
    if (!res.ok) setErr(res.error || 'לא נשמר, נסה שוב')
    return res.ok
  }
  const reload = async () => {
    if (data.demo) return
    const fresh = await dbService.getCourierPage(token)
    if (fresh) {
      setActive(fresh.active)
      setServerCash(fresh.cash || null)
      setMonths((m) => ({ ...m, [key(fresh.shownMonth.year, fresh.shownMonth.month_number)]: fresh.month }))
    }
  }
  const update = async (id, patch) => {
    if (patch.stage === 'picked' && !(await ask({ action: 'picked', job_id: id }))) return
    setActive((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)))
    reload()
  }
  const finish = async (j, cash) => {
    if (!(await ask({ action: 'delivered', job_id: j.id, cash }))) return
    setActive((js) => js.filter((x) => x.id !== j.id))
    setDone((d) => [{ ...j, stage: 'delivered', delivered_at: new Date().toISOString(), date: new Date().toLocaleDateString('sv-SE'), cash_collected: cash || null }, ...d])
    reload()
  }
  const handOver = async () => {
    if (!(await ask({ action: 'handover' }))) return
    const at = new Date().toISOString()
    const mark = (list) => list.map((j) => (n0(j.cash_collected) > 0 && !j.cash_arrived_at && !j.cash_handed_at ? { ...j, cash_handed_at: at } : j))
    setDone(mark)
    setMonths((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, mark(v)])))
    setServerCash((c) => (c ? mark(c) : c))
  }

  const tabs = [
    { id: 'now', label: 'עכשיו', icon: 'truck', badge: active.length || null },
    { id: 'month', label: 'החודש', icon: 'calendar' },
    { id: 'cash', label: 'מזומן', icon: 'coins', badge: cashTotal ? 'dot' : null }
  ]

  return (
    <main className="cd">
      <header className="cd-top">
        <span className="cd-brand">ICE DIAMONDS</span>
        <h1>היי {data.courier.name}</h1>
        <p>{view === 'now' ? 'המשלוחים שמחכים לך' : view === 'month' ? 'כל מה שעשית, חודש אחרי חודש' : 'הכסף של הלקוחות שאצלך'}</p>
        {data.demo && <span className="cd-demo">תצוגה לדוגמה, הנתונים לא אמיתיים</span>}
      </header>

      <div className="cd-body">
        {err && (
          <p className="cp-err cd-err" role="alert">
            {err}
          </p>
        )}
        {view === 'now' && <Today jobs={active} done={done} dispatcher={false} update={update} finish={finish} />}
        {view === 'month' && <MonthView shown={shown} setShown={setShown} jobs={months[key(shown.year, shown.month_number)]} prevJobs={months[key(prev.year, prev.month_number)]} history={data.history} />}
        {view === 'cash' && <Cash jobs={cashJobs} total={cashTotal} onHandOver={handOver} />}
      </div>

      <nav className="cd-bar" aria-label="הדשבורד שלי">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={view === t.id ? 'is-on' : ''} aria-current={view === t.id ? 'page' : undefined} onClick={() => setView(t.id)}>
            <span className="cd-bar-ic">
              <Icon name={t.icon} />
              {t.badge != null && (
                <em aria-hidden="true" className={t.badge === 'dot' ? 'is-dot' : ''}>
                  {t.badge === 'dot' ? '' : t.badge}
                </em>
              )}
            </span>
            {t.label}
          </button>
        ))}
      </nav>
    </main>
  )
}

function MonthView({ shown, setShown, jobs, prevJobs, history }) {
  const now = new Date()
  const isCurrent = shown.year === now.getFullYear() && shown.month_number === now.getMonth() + 1
  const label = heMonth(shown.year, shown.month_number)
  const total = jobs ? sum(jobs) : 0
  const count = jobs ? jobs.length : 0
  const days = useMemo(() => {
    const by = {}
    for (const j of jobs || []) (by[j.date] ||= []).push(j)
    return Object.entries(by).sort((a, b) => b[0].localeCompare(a[0]))
  }, [jobs])
  // the running month is compared with the same days of the previous month, a past month with the whole previous month
  const prevTotal = prevJobs ? sum(isCurrent ? prevJobs.filter((j) => Number(String(j.date).slice(8, 10)) <= now.getDate()) : prevJobs) : null
  const delta = prevTotal == null ? null : total - prevTotal
  const totalRef = useCountUpText(total, (v) => ils(Math.round(v)))

  // six months of bars; the shown month may be older than the window
  const bars = history.map((h) => (h.year === shown.year && h.month_number === shown.month_number && jobs ? { ...h, total, count } : h))
  const max = Math.max(1, ...bars.map((b) => b.total))
  const first = history[0]
  const canPrev = !first || shown.year * 12 + shown.month_number > first.year * 12 + first.month_number - 18
  const canNext = !isCurrent

  return (
    <>
      <div className="cd-month" role="group" aria-label="בחירת חודש">
        <button type="button" onClick={() => setShown(shift(shown, -1))} disabled={!canPrev} aria-label="החודש הקודם">
          <Icon name="chevronRight" />
        </button>
        <b aria-live="polite">{label}</b>
        <button type="button" onClick={() => setShown(shift(shown, 1))} disabled={!canNext} aria-label="החודש הבא">
          <Icon name="chevronLeft" />
        </button>
      </div>

      <section className="cd-hero" aria-label={`סיכום ${label}`}>
        <span className="cd-hero-label">{isCurrent ? 'סגרת עד עכשיו החודש' : `סגרת ב${label}`}</span>
        <b className="cd-hero-num" ref={totalRef} />
        {delta != null && count + (prevJobs?.length || 0) > 0 && (
          <span className={`cd-delta ${delta >= 0 ? 'is-up' : 'is-down'}`}>
            {delta === 0 ? 'בדיוק כמו' : `${ils(Math.abs(delta))} ${delta > 0 ? 'יותר' : 'פחות'} מ`}
            {isCurrent ? 'אותם ימים בחודש שעבר' : 'החודש שלפני'}
          </span>
        )}
        <div className="cd-hero-strip">
          <span>
            <b>{count}</b>
            <small>משלוחים</small>
          </span>
          <span>
            <b>{count ? ils(Math.round(total / count)) : '0'}</b>
            <small>ממוצע למשלוח</small>
          </span>
          <span>
            <b>{days.length}</b>
            <small>ימי עבודה</small>
          </span>
        </div>
        <small className="cd-hero-foot">הסכום לקבלה של סוף החודש. המחירים שלך סופיים, בלי מע״מ.</small>
      </section>

      <section className="cd-card" aria-label="חצי שנה אחרונה">
        <h2 className="cd-h">חצי שנה אחרונה</h2>
        <div className="cd-bars">
          {bars.map((b, i) => {
            const on = b.year === shown.year && b.month_number === shown.month_number
            return (
              <button
                key={key(b.year, b.month_number)}
                type="button"
                className={`cd-bar-col ${on ? 'is-on' : ''}`}
                style={{ '--h': `${Math.max(4, (b.total / max) * 100)}%`, '--i': i }}
                onClick={() => setShown({ year: b.year, month_number: b.month_number })}
                aria-label={`${b.label}: ${b.count} משלוחים, ${ils(b.total)}`}
                aria-pressed={on}
              >
                <em>{b.total ? ils(b.total) : ''}</em>
                <span className="cd-track">
                  <i />
                </span>
                <span>{shortMonth(b.year, b.month_number)}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="cd-card cd-diary" aria-label={`המשלוחים של ${label}`}>
        <h2 className="cd-h">המשלוחים של {label}</h2>
        {!jobs && <p className="cd-empty">טוען…</p>}
        {jobs && !days.length && <p className="cd-empty">בחודש הזה עוד אין משלוחים שנמסרו. כל משלוח שתמסור יופיע כאן לבד.</p>}
        {days.map(([date, list]) => (
          <div key={date} className="cd-day">
            <div className="cd-day-head">
              <b>{dayName(date)}</b>
              <span>
                {list.length === 1 ? 'משלוח אחד' : `${list.length} משלוחים`}, {ils(sum(list))}
              </span>
            </div>
            {list.map((j) => (
              <div key={j.id} className="cd-row">
                <span className="cd-row-main">
                  <b>{j.city}</b>
                  <small>
                    מס׳ {j.id}, {j.customer_name}, נמסר ב-{hhmm(j.delivered_at)}
                  </small>
                  {n0(j.cash_collected) > 0 && <small className="cd-tag">גבית {ils(n0(j.cash_collected))} במזומן</small>}
                </span>
                <b className="cd-row-amt">{ils(n0(j.price))}</b>
              </div>
            ))}
          </div>
        ))}
      </section>
    </>
  )
}
