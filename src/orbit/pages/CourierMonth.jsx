/* שליחויות > שליחים: for the month picked at the top, how many deliveries each private courier made,
   how much we owe him (his prices are final, no VAT) and the full list, to check against his receipt. */
import { useEffect, useMemo, useState } from 'react'
import Icon from '../Icon'
import { Empty } from '../kit'
import { ils } from '../lib'
import { dbService } from '../../lib/supabase'
import { downloadCsv } from './common'

const fmtDate = (s) => {
  const p = String(s || '').split('-')
  return p.length === 3 ? `${p[2]}/${p[1]}` : s || ''
}
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : '')
const n0 = (v) => Number(v) || 0
/** Collected a different amount than the deal said to collect (Amit: show it to the office). */
const cashOff = (j) => n0(j.cash_collected) !== n0(j.cash_due) && (n0(j.cash_collected) > 0 || n0(j.cash_due) > 0)

export default function CourierMonth({ activeMonthId, monthYear, monthNumber, monthLabel, notify }) {
  const [rows, setRows] = useState(null)
  const [pick, setPick] = useState(null)
  useEffect(() => {
    let alive = true
    setRows(null)
    dbService.getCourierMonth(activeMonthId, { year: monthYear, month_number: monthNumber }).then((r) => alive && setRows(r))
    return () => {
      alive = false
    }
  }, [activeMonthId, monthYear, monthNumber])

  const couriers = useMemo(() => {
    const by = {}
    for (const j of rows || []) {
      const k = j.courier_id || j.courier_name
      by[k] ||= { id: k, name: j.courier_name, kind: j.courier_kind, jobs: [], pay: 0, cashMonth: 0, cashOut: 0, handed: 0, off: [] }
      by[k].jobs.push(j)
      by[k].pay += n0(j.price)
      by[k].cashMonth += n0(j.cash_collected) // everything he collected from customers this month, arrived or not
      if (cashOff(j)) by[k].off.push(j)
      if (n0(j.cash_collected) > 0 && !j.cash_arrived_at) {
        by[k].cashOut += n0(j.cash_collected)
        if (j.cash_handed_at) by[k].handed += n0(j.cash_collected)
      }
    }
    return Object.values(by).sort((a, b) => b.jobs.length - a.jobs.length)
  }, [rows])
  const cur = couriers.find((c) => c.id === pick) || couriers[0]
  const [saving, setSaving] = useState(false)
  const cashArrived = async (c) => {
    setSaving(true)
    const res = await dbService.courierCashArrived(c.id)
    setSaving(false)
    if (!res.ok) return notify?.(res.error || 'לא נשמר, נסו שוב', { tone: 'danger' })
    const at = new Date().toISOString()
    setRows((rs) => rs.map((j) => ((j.courier_id || j.courier_name) === c.id && !j.cash_arrived_at && n0(j.cash_collected) > 0 ? { ...j, cash_arrived_at: at } : j)))
    notify?.(`סומן שהכסף של ${c.name} הגיע`, { tone: 'success' })
  }

  if (rows === null) return <p className="empty">טוען…</p>
  if (!couriers.length)
    return <Empty icon="truck" title={`אין עדיין משלוחים של שליח פרטי ב${monthLabel || 'חודש הזה'}`} text="כל משלוח שאור או שליח מטעמו מסרו נכנס לכאן לבד." />

  const exportCsv = () => {
    downloadCsv(`משלוחים של ${cur.name} ${monthLabel || ''}.csv`, [
      ['תאריך', 'מס׳ משלוח', 'לקוח', 'עיר', 'מחיר', 'מזומן שגבה', 'נאסף', 'נמסר'],
      ...cur.jobs.map((j) => [fmtDate(j.date), j.id, j.customer_name, j.city, n0(j.price), n0(j.cash_collected), hhmm(j.picked_at), hhmm(j.delivered_at)]),
      ['סה״כ', cur.jobs.length, '', '', cur.pay, cur.cashMonth, '', '']
    ])
    notify?.(`יוצאו ${cur.jobs.length} משלוחים של ${cur.name}`, { tone: 'success' })
  }

  return (
    <>
      <div className="cm-cards">
        {couriers.map((c) => (
          <button key={c.id} type="button" className={`cm-card ${c === cur ? 'is-on' : ''}`} onClick={() => setPick(c.id)} aria-pressed={c === cur}>
            <span className="cm-card-top">
              <span className="avatar avatar--initials ice-av-truck">
                <Icon name="truck" />
              </span>
              <span className="cm-card-name">
                <b>{c.name}</b>
                <small>{c.kind === 'dispatcher' ? 'סדרן, שולח שליחים' : 'שליח קבוע'}</small>
              </span>
            </span>
            <span className="cm-card-num">{ils(c.pay)}</span>
            <span className="cm-card-sub">
              {c.jobs.length} משלוחים החודש, לתשלום בלי מע״מ
            </span>
            <span className="cm-card-collected">
              <small>אסף במזומן</small>
              <b>{ils(c.cashMonth)}</b>
            </span>
            {c.cashOut > 0 && <span className="cm-card-cash">מזומן שעוד לא הגיע: {ils(c.cashOut)}</span>}
          </button>
        ))}
      </div>

      {cur.off.length > 0 && (
        <div className="cm-off" role="alert">
          <Icon name="coins" />
          <span>
            {cur.off.map((j) => (
              <span key={j.id} className="cm-off-line">
                <b>
                  משלוח מס׳ {j.id}, {j.customer_name}:
                </b>{' '}
                {cur.name} גבה {ils(n0(j.cash_collected))}, היה צריך לגבות {n0(j.cash_due) ? ils(n0(j.cash_due)) : 'כלום'}.
              </span>
            ))}
          </span>
        </div>
      )}

      {cur.cashOut > 0 && (
        <div className="cm-handed" role="status">
          <span>
            <b>
              אצל {cur.name} {ils(cur.cashOut)} במזומן של לקוחות.
            </b>{' '}
            {cur.handed > 0 ? `הוא דיווח שהעביר ${ils(cur.handed)}.` : 'כשהכסף מגיע לאליאב, מסמנים כאן.'}
          </span>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => cashArrived(cur)} disabled={saving}>
            <Icon name="check" /> {saving ? 'שומר…' : 'הכסף הגיע'}
          </button>
        </div>
      )}

      <div className="toolbar cm-toolbar">
        <h3 className="cm-title">
          המשלוחים של {cur.name} ב{monthLabel || 'חודש הזה'}
        </h3>
        <span className="toolbar-spacer" />
        <button className="btn btn--white btn--sm" onClick={exportCsv}>
          <Icon name="download" /> ייצוא לאקסל
        </button>
      </div>

      <div className="tbl-wrap">
        <div className="tbl" style={{ '--cols': '5rem 4rem minmax(9rem, 1.3fr) minmax(7rem, 1fr) 5.5rem 7rem 11.5rem', '--min': '52rem' }}>
          <div className="tbl-row tbl-head">
            <span>תאריך</span>
            <span>מס׳</span>
            <span>לקוח</span>
            <span>עיר</span>
            <span>מחיר</span>
            <span>מזומן שגבה</span>
            <span>שעות</span>
          </div>
          <div className="tbl-body">
            {cur.jobs.map((j) => (
              <div key={j.id} className="tbl-row">
                <span className="tbl-muted">{fmtDate(j.date)}</span>
                <span className="tbl-num tbl-muted">{j.id}</span>
                <span className="cj-who">
                  {j.customer_name}
                  {j.runner_name ? <small>השליח: {j.runner_name}</small> : null}
                </span>
                <span>{j.city}</span>
                <span className="tbl-num">{ils(n0(j.price))}</span>
                <span className="tbl-num">
                  {n0(j.cash_collected) > 0 ? (
                    <span className="cj-who">
                      {ils(n0(j.cash_collected))}
                      {cashOff(j) && <small className="cm-due">היה צריך {n0(j.cash_due) ? ils(n0(j.cash_due)) : 'כלום'}</small>}
                      <small className={j.cash_arrived_at ? '' : j.cash_handed_at ? 'cm-wait' : 'cm-due'}>{j.cash_arrived_at ? 'הכסף הגיע' : j.cash_handed_at ? 'דיווח שהעביר' : 'עוד אצלו'}</small>
                    </span>
                  ) : (
                    <span className="tbl-muted">אין</span>
                  )}
                </span>
                <span className="tbl-muted cm-times">
                  נאסף {hhmm(j.picked_at)}, נמסר {hhmm(j.delivered_at)}
                </span>
              </div>
            ))}
            <div className="tbl-row cm-sum">
              <span>סה״כ</span>
              <span className="tbl-num">{cur.jobs.length}</span>
              <span />
              <span />
              <span className="tbl-num">{ils(cur.pay)}</span>
              <span className="tbl-num">{ils(cur.cashMonth)}</span>
              <span />
            </div>
          </div>
        </div>
      </div>
      <ul className="mlist cm-mlist">
        {cur.jobs.map((j) => (
          <li key={j.id}>
            <div className="mlist-top">
              <span className="cm-day">{fmtDate(j.date)}</span>
              <div className="mlist-main">
                <b>
                  {j.customer_name}, {j.city}
                </b>
                <span>
                  מס׳ {j.id}, נמסר ב-{hhmm(j.delivered_at)}
                  {j.runner_name ? `, השליח: ${j.runner_name}` : ''}
                  {n0(j.cash_collected) > 0 ? `, גבה ${ils(n0(j.cash_collected))}${j.cash_arrived_at ? '' : j.cash_handed_at ? ' (דיווח שהעביר)' : ' (עוד אצלו)'}` : ''}
                </span>
              </div>
              <b className="mlist-amt">{ils(n0(j.price))}</b>
            </div>
          </li>
        ))}
        <li className="cm-sum">
          <div className="mlist-top">
            <div className="mlist-main">
              <b>סה״כ לתשלום ל{cur.name}</b>
              <span>
                {cur.jobs.length} משלוחים, אסף במזומן {ils(cur.cashMonth)}
              </span>
            </div>
            <b className="mlist-amt">{ils(cur.pay)}</b>
          </div>
        </li>
      </ul>
      <p className="pa-foot">
        זה הסכום שאמור להופיע בקבלה ש{cur.name} שולח בסוף החודש. המחירים שלו סופיים, בלי מע״מ.
      </p>
    </>
  )
}
