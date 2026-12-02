/*
 * Pairing people from the staff app with employees in the finance system.
 * Pure functions, no writes. Rules, in order:
 *   1. already linked: employee.staff_id === staff.staff_id (after the first approved save)
 *   2. same full name
 *   3. same first name / closer_name, only when exactly one candidate exists on both sides ("לבדיקה")
 *   4. otherwise the staff person is added as a new employee (after approval)
 * Finance employees left without a partner are hidden (never deleted).
 */

export const norm = (s = '') =>
  String(s)
    .normalize('NFKC')
    .replace(/["'`׳״]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
const firstName = (s) => norm(s).split(' ')[0] || ''

/** Department a new employee lands in: anyone earning commission sits with sales. */
export const deptFor = (s) => (Number(s.commission_pct) > 0 ? 'sales' : 'staff')

/**
 * @returns {Record<string, {empId: string|null, how: 'linked'|'full'|'guess'|'new'}>} keyed by staff_id
 */
export function autoMatch(staff = [], employees = []) {
  const used = new Set()
  const out = {}
  const take = (s, emp, how) => {
    out[s.staff_id] = { empId: emp ? emp.id : null, how }
    if (emp) used.add(emp.id)
  }

  for (const s of staff) {
    const emp = employees.find((e) => e.staff_id && e.staff_id === s.staff_id)
    if (emp) take(s, emp, 'linked')
  }
  for (const s of staff) {
    if (out[s.staff_id]) continue
    const hits = employees.filter((e) => !used.has(e.id) && norm(e.name) === norm(s.name))
    if (hits.length === 1) take(s, hits[0], 'full')
  }
  const keysOf = (s) => [...new Set([norm(s.closer_name), firstName(s.name)].filter(Boolean))]
  const open = staff.filter((s) => !out[s.staff_id])
  for (const s of open) {
    const keys = keysOf(s)
    const hits = employees.filter((e) => !used.has(e.id) && (keys.includes(norm(e.name)) || keys.includes(firstName(e.name))))
    if (hits.length !== 1) continue
    const emp = hits[0]
    // the same finance employee must not fit another open staff person too
    const rivals = open.filter((o) => o !== s && !out[o.staff_id] && keysOf(o).some((k) => k === norm(emp.name) || k === firstName(emp.name)))
    if (rivals.length === 0) take(s, emp, 'guess')
  }
  for (const s of staff) if (!out[s.staff_id]) take(s, null, 'new')
  return out
}

/** Finance employees nobody is paired with: these get hidden. */
export const hiddenOf = (pairs, employees = []) => {
  const taken = new Set(Object.values(pairs).map((p) => p.empId).filter(Boolean))
  return employees.filter((e) => !taken.has(e.id))
}
