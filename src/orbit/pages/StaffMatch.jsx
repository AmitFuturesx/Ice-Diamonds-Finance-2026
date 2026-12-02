/*
 * התאמת עובדים: who in the staff app is who in the finance system.
 * Reads the staff app list through /api/staff-roster. Nothing is written until Amit presses
 * the approve button and confirms; then /api/staff-link saves links, adds and hides in one step.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '../Icon'
import { Avatar, Pill, Select } from '../kit'
import { ils } from '../lib'
import { dbService } from '../../lib/supabase'
import { autoMatch, deptFor, hiddenOf } from '../staffMatch'

const DEPT_LABEL = { sales: 'אנשי מכירות', staff: 'עובדים נוספים' }
const NEW = '__new'
const HOW = {
  linked: { tone: 'teal', text: 'כבר מקושר' },
  full: { tone: 'green', text: 'שם זהה' },
  guess: { tone: 'orange', text: 'לבדוק: לפי שם פרטי' },
  manual: { tone: 'teal', text: 'נבחר ידנית' }
}
const EMPLOYMENT = { payslip: 'תלוש', exempt: 'עוסק פטור' }

const payLine = (s) => {
  const parts = []
  if (s.hourly_rate > 0) parts.push(`${ils(s.hourly_rate)} לשעה`)
  if (s.monthly_salary > 0) parts.push(`${ils(s.monthly_salary)} קבוע`)
  if (s.commission_pct > 0) parts.push(`עמלה ${s.commission_pct}%`)
  if (EMPLOYMENT[s.employment_type]) parts.push(EMPLOYMENT[s.employment_type])
  return parts.join(', ')
}
const monthLabel = (m) => {
  const [y, mo] = String(m || '').split('-').map(Number)
  return y && mo ? new Date(y, mo - 1, 1).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' }) : ''
}

export default function StaffMatch({ employees = [], close, onSaved, notify }) {
  const [state, setState] = useState({ loading: true })
  const [pairs, setPairs] = useState({})
  const [step, setStep] = useState('review') // review -> confirm -> saving
  const [saveError, setSaveError] = useState('')

  const load = useCallback(async () => {
    setState({ loading: true })
    const res = await dbService.getStaffRoster()
    if (!res.ok) return setState({ error: res.error || 'שגיאה בקריאה מאפליקציית העובדים' })
    setState({ data: res })
    setPairs(autoMatch(res.employees, employees))
  }, [employees])
  useEffect(() => {
    load()
  }, [load])

  const staff = state.data?.employees || []
  const hidden = useMemo(() => hiddenOf(pairs, employees), [pairs, employees])
  const count = (how) => staff.filter((s) => pairs[s.staff_id]?.how === how).length
  const choose = (s, value) => setStep('review') || setPairs((p) => ({ ...p, [s.staff_id]: value === NEW ? { empId: null, how: 'new' } : { empId: value, how: 'manual' } }))
  const save = async () => {
    setStep('saving')
    setSaveError('')
    const body = Object.fromEntries(staff.map((s) => [s.staff_id, pairs[s.staff_id]?.empId || null]))
    const res = await dbService.applyStaffLinks(body)
    if (!res.ok) {
      setSaveError(res.error || 'השמירה נכשלה, לא השתנה כלום')
      return setStep('confirm')
    }
    notify?.(res.sync?.ok === false ? `ההתאמה נשמרה, אבל משיכת השכר נכשלה: ${res.sync.message}` : 'ההתאמה נשמרה והשכר עודכן מהאפליקציה', { tone: res.sync?.ok === false ? 'error' : 'success', duration: 9000 })
    onSaved?.()
    close()
  }
  const optionsFor = (s) => {
    const takenByOthers = new Set(Object.entries(pairs).filter(([id, p]) => id !== s.staff_id && p.empId).map(([, p]) => p.empId))
    return [{ id: NEW, label: 'עובד חדש (יתווסף)' }, ...employees.filter((e) => !takenByOthers.has(e.id)).map((e) => ({ id: e.id, label: e.name }))]
  }

  return (
    <div className="ice-match">
      <header className="fm-head">
        <span className="fm-ic">
          <Icon name="link" />
        </span>
        <div>
          <h3>התאמת עובדים לאפליקציה</h3>
          <p>שום דבר לא נשמר עד שתאשר.</p>
        </div>
        <button type="button" className="icon-btn" onClick={close} aria-label="סגירה">
          <Icon name="x" />
        </button>
      </header>

      {state.loading && (
        <p className="ice-match-wait">
          <Icon name="refresh" /> טוען את רשימת העובדים מהאפליקציה
        </p>
      )}

      {state.error && (
        <div className="ice-match-err" role="alert">
          <b>לא הצלחתי לקרוא את האפליקציה</b>
          <span>{state.error}</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={load}>
            <Icon name="refresh" /> לנסות שוב
          </button>
        </div>
      )}

      {state.data && (
        <>
          <div className="ice-match-sum">
            <span>
              <b>{count('linked') + count('full') + count('manual')}</b> מותאמים
            </span>
            <span className={count('guess') ? 'is-warn' : ''}>
              <b>{count('guess')}</b> לבדיקה
            </span>
            <span>
              <b>{count('new')}</b> יתווספו
            </span>
            <span>
              <b>{hidden.length}</b> יוסתרו
            </span>
          </div>

          <h4 className="ice-match-h">מאפליקציית העובדים{state.data.month ? `, נתוני ${monthLabel(state.data.month)}` : ''}</h4>
          <ul className="ice-match-list">
            {staff.map((s) => {
              const p = pairs[s.staff_id] || { empId: null, how: 'new' }
              const how = p.how === 'new' ? { tone: 'purple', text: `יתווסף ל${DEPT_LABEL[deptFor(s)]}` } : HOW[p.how]
              return (
                <li key={s.staff_id} className={`ice-match-row ${p.how === 'guess' ? 'is-guess' : ''}`}>
                  <span className="person">
                    <Avatar name={s.name} />
                    <span className="person-text">
                      <b>
                        {s.name}
                        {!s.active && <em className="ice-match-off">לא פעיל</em>}
                      </b>
                      <span>{payLine(s) || 'אין הגדרות שכר'}</span>
                    </span>
                  </span>
                  <span className="ice-match-arrow" aria-hidden="true">
                    <Icon name="chevronLeft" />
                  </span>
                  <span className="ice-match-pick">
                    <Select value={p.empId || NEW} options={optionsFor(s)} onChange={(v) => choose(s, v)} label="במערכת:" />
                    <Pill tone={how.tone}>{how.text}</Pill>
                  </span>
                  <span className="ice-match-amt">
                    <b>{ils(s.total)}</b>
                    {s.commission_waiting > 0 && <small>עוד {ils(s.commission_waiting, 2)} ממתינים</small>}
                  </span>
                </li>
              )
            })}
          </ul>
          {staff.length === 0 && <p className="empty">האפליקציה לא החזירה עובדים</p>}

          <h4 className="ice-match-h">רק במערכת הכספים</h4>
          {hidden.length ? (
            <ul className="ice-match-list">
              {hidden.map((e) => (
                <li key={e.id} className="ice-match-row is-hidden">
                  <span className="person">
                    <Avatar name={e.name} />
                    <span className="person-text">
                      <b>{e.name}</b>
                      <span>{e.role || 'בלי תפקיד'}</span>
                    </span>
                  </span>
                  <span className="ice-match-pick">
                    <Pill tone="grey">יוסתר</Pill>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ice-match-note">כל העובדים במערכת הכספים מותאמים לאפליקציה.</p>
          )}
          <p className="ice-match-note">מי שמסומן "יוסתר" לא נמחק. הוא פשוט לא יופיע במסך ובחישובי השכר.</p>
        </>
      )}

      {state.data && step !== 'review' && (
        <div className="ice-match-confirm" role="alert">
          <b>לשמור את ההתאמה?</b>
          <span>
            {count('linked') + count('full') + count('manual') + count('guess')} יקושרו, {count('new')} יתווספו, {hidden.length} יוסתרו. אף אחד לא נמחק, והסטטוס "שולם" נשאר כמו שהוא.
          </span>
          {saveError && <span className="ice-match-save-err">{saveError}</span>}
        </div>
      )}

      <footer className="fm-actions">
        {state.data && staff.length > 0 && step === 'review' && (
          <button type="button" className="btn btn--primary" onClick={() => setStep('confirm')}>
            <Icon name="check" /> אישור ושמירה
          </button>
        )}
        {step !== 'review' && (
          <button type="button" className="btn btn--primary" onClick={save} disabled={step === 'saving'}>
            <Icon name={step === 'saving' ? 'refresh' : 'check'} /> {step === 'saving' ? 'שומר' : 'כן, לשמור'}
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={step === 'confirm' ? () => setStep('review') : close} disabled={step === 'saving'}>
          {step === 'confirm' ? 'חזרה' : 'סגירה'}
        </button>
      </footer>
    </div>
  )
}
