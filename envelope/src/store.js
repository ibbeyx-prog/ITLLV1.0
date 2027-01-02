import { useCallback, useEffect, useRef, useState } from 'react'

const KEY = 'envelope-budget-v1'

export const STARTER = {
  app: 'envelope',
  version: 1,
  months: {},
  transactions: [],
  debts: [],
  fund: { target: 15000, saved: 0, history: [] },
  goals: [], // savings goals: { id, name, kind, target, saved, due: 'YYYY-MM', history: [{ id, date, amount, note }] }
  merchantMap: {},
}

export const STARTER_CATEGORIES = [
  'Rent', 'Water & electricity', 'Groceries', 'Transport', 'Kids', 'Medicine', 'Eating out', 'Subscriptions',
].map((name) => ({ name, budget: 0 }))

/* ---------- input hygiene ----------
   Everything that comes from outside the code (typed text, pasted SMS, a backup
   file, storage) passes through these. React already escapes text on screen, so
   this is about keeping data well-formed: plain strings of sane length, finite
   numbers, known shapes, and no surprise keys. */
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
export const cleanText = (v, max = 80) => String(v ?? '').replace(CTRL, '').replace(/[<>]/g, '').trim().slice(0, max)
export const cleanAmount = (v, max = 1e9) => {
  const n = Number(String(v ?? '').replace(/,/g, ''))
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n * 100) / 100, 0), max) : 0
}
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-\d{2}$/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const arr = (v) => (Array.isArray(v) ? v : [])
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const id = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : uid())
const history = (h) => arr(h).slice(0, 2000).map((x) => ({
  id: id(x?.id), date: DATE.test(x?.date) ? x.date : today(), amount: Math.round((Number(x?.amount) || 0) * 100) / 100, note: cleanText(x?.note, 80),
  ...(typeof x?.txId === 'string' ? { txId: id(x.txId) } : {}),
}))
const category = (c) => ({
  name: cleanText(c?.name, 40) || 'Untitled',
  budget: cleanAmount(c?.budget),
  ...(['bill', 'everyday', 'saving'].includes(c?.kind) ? { kind: c.kind } : {}),
  ...(typeof c?.goalId === 'string' ? { goalId: id(c.goalId) } : {}),
  ...(Array.isArray(c?.subs) ? { subs: c.subs.slice(0, 20).map((x) => ({ name: cleanText(x?.name, 40), ...(Number(x?.budget) ? { budget: cleanAmount(x.budget) } : {}) })).filter((x) => x.name) } : {}),
})

// { transactionId: amount } — which budget entries have already been applied to a loan or goal
const txMap = (m) => {
  const out = {}
  for (const [k, v] of Object.entries(obj(m)).slice(0, 20000)) if (/^[\w-]{1,40}$/.test(k) && !BAD_KEYS.has(k)) out[k] = cleanAmount(v)
  return out
}

// Rebuild data from an untrusted source (storage or a backup file), keeping only known fields.
export function sanitizeData(raw) {
  const j = obj(raw)
  const months = {}
  for (const [k, m] of Object.entries(obj(j.months))) {
    if (!MONTH.test(k) || BAD_KEYS.has(k)) continue
    const p = obj(m)
    months[k] = {
      ...(Number(p.income) ? { income: cleanAmount(p.income) } : {}),
      ...(Array.isArray(p.incomes) ? { incomes: p.incomes.slice(0, 50).map((i) => ({ id: id(i?.id), source: cleanText(i?.source, 40), amount: cleanAmount(i?.amount), date: DATE.test(i?.date) ? i.date : '' })) } : {}),
      categories: arr(p.categories).slice(0, 100).map(category),
      ...(p.carried === true ? { carried: true } : {}),
    }
  }
  const transactions = arr(j.transactions).slice(0, 50000).filter((t) => DATE.test(t?.date)).map((t) => ({
    id: id(t.id), date: t.date, category: cleanText(t.category, 40) || 'Other', amount: cleanAmount(t.amount),
    merchant: cleanText(t.merchant, 80), note: cleanText(t.note, 120), ref: t.ref == null ? null : cleanText(t.ref, 40),
    ...(t.sub ? { sub: cleanText(t.sub, 40) } : {}),
    ...(typeof t.goalId === 'string' ? { goalId: id(t.goalId) } : {}),
    ...(typeof t.debtId === 'string' ? { debtId: id(t.debtId) } : {}),
    ...(t.currency ? { currency: cleanText(t.currency, 3).toUpperCase(), original: cleanAmount(t.original) } : {}),
    ...(t.estimate ? { estimate: true } : {}),
  }))
  const debts = arr(j.debts).slice(0, 50).map((d) => {
    const out = { ...obj(d) }
    for (const k of Object.keys(out)) if (BAD_KEYS.has(k) || (typeof out[k] === 'object' && k !== 'payments')) delete out[k]
    for (const k of Object.keys(out)) if (typeof out[k] === 'string') out[k] = cleanText(out[k], 80)
    return {
      ...out, id: id(d?.id), name: cleanText(d?.name, 40) || 'Debt', balance: cleanAmount(d?.balance, 1e10), payment: cleanAmount(d?.payment),
      ...(d?.kind === 'home' ? { kind: 'home' } : {}),
      ...(d?.paidTx ? { paidTx: txMap(d.paidTx) } : {}),
      ...(Array.isArray(d?.payments) ? { payments: history(d.payments) } : {}),
    }
  })
  const f = obj(j.fund)
  const goals = arr(j.goals).slice(0, 50).map((g) => ({
    id: id(g?.id), name: cleanText(g?.name, 40) || 'Goal', target: cleanAmount(g?.target, 1e10), saved: Math.round((Number(g?.saved) || 0) * 100) / 100,
    due: MONTH.test(g?.due) ? g.due : '', history: history(g?.history),
    ...(g?.fromTx ? { fromTx: txMap(g.fromTx) } : {}),
  }))
  const merchantMap = {}
  for (const [k, v] of Object.entries(obj(j.merchantMap)).slice(0, 2000)) if (!BAD_KEYS.has(k) && typeof v === 'string') merchantMap[cleanText(k, 80)] = cleanText(v, 40)
  return {
    app: 'envelope', version: 1, months, transactions, debts, goals, merchantMap,
    fund: { target: cleanAmount(f.target ?? 15000), saved: Math.round((Number(f.saved) || 0) * 100) / 100, history: history(f.history), ...(f.fromTx ? { fromTx: txMap(f.fromTx) } : {}) },
    ...(DATE.test(j.lastBackup) ? { lastBackup: j.lastBackup } : {}),
  }
}

/* ---------- keep the Plan and the Budget in step ----------
   A loan payment or a savings entry logged in the Budget (by SMS, by hand, or from
   the Plan tab) is one transaction. This works out, after every change, which
   transactions belong to which loan or goal and moves the balances to match:
   a new entry lowers the loan / raises the goal, an edited amount adjusts it, a
   deleted entry puts it back. Each loan and goal remembers what it has already
   counted (paidTx / fromTx), so nothing is counted twice.
   The first time a loan or goal is seen, entries that already exist are treated
   as already counted, because their balance was entered by hand. */
const norm = (x) => String(x || '').trim().toLowerCase()
export const debtCategory = (debt) => debt.category || debt.name

export function reconcile(d) {
  const txs = d.transactions || []
  // savings envelope → goal, per month
  const goalOfCat = {}
  for (const [m, p] of Object.entries(d.months || {}))
    for (const c of p.categories || []) if (c.kind === 'saving' && c.goalId) goalOfCat[`${m}|${norm(c.name)}`] = c.goalId
  const goalOf = (t) => t.goalId || goalOfCat[`${t.date.slice(0, 7)}|${norm(t.category)}`]

  const debts = (d.debts || []).map((debt) => {
    const cat = norm(debtCategory(debt))
    const now = {}
    for (const t of txs) if (t.debtId ? t.debtId === debt.id : norm(t.category) === cat) now[t.id] = t.amount
    if (!debt.paidTx) return { ...debt, paidTx: now } // first look: balance already reflects these
    let change = 0
    for (const [id, a] of Object.entries(now)) change += a - (debt.paidTx[id] ?? 0)
    for (const [id, a] of Object.entries(debt.paidTx)) if (!(id in now)) change -= a
    if (Math.abs(change) < 0.005 && Object.keys(now).length === Object.keys(debt.paidTx).length) return debt
    return { ...debt, balance: Math.max(0, Math.round((debt.balance - change) * 100) / 100), paidTx: now }
  })

  const syncGoal = (g, id) => {
    const now = {}
    for (const t of txs) if (goalOf(t) === id) now[t.id] = t.amount
    if (!g.fromTx) return { ...g, fromTx: now }
    let change = 0
    let hist = g.history || []
    for (const [tid, a] of Object.entries(now)) {
      const before = g.fromTx[tid]
      if (before == null) {
        const t = txs.find((x) => x.id === tid)
        hist = [...hist, { id: uid(), date: t.date, amount: a, note: 'From budget', txId: tid }]
      } else if (before !== a) hist = hist.map((h) => (h.txId === tid ? { ...h, amount: a } : h))
      change += a - (before ?? 0)
    }
    for (const [tid, a] of Object.entries(g.fromTx)) if (!(tid in now)) { change -= a; hist = hist.filter((h) => h.txId !== tid) }
    if (Math.abs(change) < 0.005 && Object.keys(now).length === Object.keys(g.fromTx).length) return g
    return { ...g, saved: Math.round(((g.saved || 0) + change) * 100) / 100, history: hist, fromTx: now }
  }
  return {
    ...d,
    debts,
    fund: syncGoal({ target: 15000, saved: 0, ...(d.fund || {}) }, 'efund'),
    goals: (d.goals || []).map((g) => syncGoal(g, g.id)),
  }
}
const tidy = (raw) => reconcile(sanitizeData(raw))

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return tidy(JSON.parse(raw))
  } catch {}
  return STARTER
}

export function useStore() {
  const [data, setRaw] = useState(load)
  // Every change is re-checked before it is kept, so bad input can never be stored.
  const setData = useCallback((v) => setRaw((prev) => tidy(typeof v === 'function' ? v(prev) : v)), [])
  // setData.peek() reads the current data right away (for messages that depend on it)
  const ref = useRef(data)
  ref.current = data
  setData.peek = () => ref.current
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(data)) } catch {}
  }, [data])
  return [data, setData]
}

// Today's date in the phone's own time zone (toISOString would use UTC and give
// yesterday's date between midnight and 5 am in the Maldives).
export const today = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Rough MVR rates for card charges in other currencies. The SMS gives the foreign
// amount only, so the app estimates and asks you to check the statement.
export const FX_TO_MVR = { USD: 15.42 }

export const uid = () => Math.random().toString(36).slice(2, 10)
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
export const shiftMonth = (key, n) => {
  const [y, m] = key.split('-').map(Number)
  return monthKey(new Date(y, m - 1 + n, 1))
}
export const monthLabel = (key) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString('en-GB', { month: 'long', year: 'numeric' })
}
export const daysInMonth = (key) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}
export const daysLeft = (key) => {
  const now = new Date()
  const cur = monthKey(now)
  if (key < cur) return 0
  if (key > cur) return daysInMonth(key)
  return daysInMonth(key) - now.getDate() + 1
}

export const fmt = (n) =>
  (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const fmt0 = (n) => Math.round(n ?? 0).toLocaleString('en-US')

// Bills are paid once a month (rent, utilities, loans…); everything else is everyday spending.
const BILL_WORDS = /rent|water|electric|loan|kids school|school fee|tuition|internet|subscription|insurance|^gas$/i
export const isBill = (c) => (c.kind ? c.kind === 'bill' : BILL_WORDS.test(c.name))
// Savings envelopes move money into a goal (or the emergency fund); they are not spending.
export const isSaving = (c) => c.kind === 'saving'

// Colour dot per category: fixed palette slots by plan order, never cycled; grey after 8.
const SLOTS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const catColor = (name, categories) => {
  const i = (categories || []).findIndex((c) => c.name === name)
  return i >= 0 && i < SLOTS.length ? SLOTS[i] : '#9fb3b1'
}

// Months from this month to `due` (YYYY-MM), counting both ends; at least 1.
export const monthsUntil = (due, from = monthKey()) => {
  if (!due) return null
  const [y1, m1] = from.split('-').map(Number)
  const [y2, m2] = due.split('-').map(Number)
  return Math.max(1, (y2 * 12 + m2) - (y1 * 12 + m1) + 1)
}
export const goalMonthly = (g) => {
  const n = monthsUntil(g.due)
  const need = Math.max(0, (Number(g.target) || 0) - (Number(g.saved) || 0))
  return n ? Math.ceil(need / n) : null
}

// Debt snowball: pay every minimum; when a debt is gone, add its payment to the
// smallest one left. Returns the month the last debt is paid, or null.
export function debtFreeMonth(debts, extra = 0) {
  // The house is Baby Step 6, so it stays out of the snowball.
  let list = (debts || []).filter((d) => d.kind !== 'home' && d.balance > 0 && d.payment > 0).map((d) => ({ ...d }))
  if (!list.length) return null
  let month = monthKey()
  let freed = extra
  for (let i = 0; i < 600 && list.length; i++) {
    list.sort((a, b) => a.balance - b.balance)
    let pool = freed
    for (const d of list) {
      if (d.start && d.start > month) continue
      d.balance -= d.payment
    }
    // extra money goes to the smallest debt
    if (pool > 0 && list[0]) list[0].balance -= pool
    const done = list.filter((d) => d.balance <= 0.005)
    for (const d of done) freed += d.payment
    list = list.filter((d) => d.balance > 0.005)
    if (!list.length) return month
    month = shiftMonth(month, 1)
  }
  return null
}

// Income is a list of entries per month (salary, side income…). Older backups
// stored a single number in plan.income; treat that as one entry.
export const incomeList = (plan) =>
  Array.isArray(plan?.incomes) ? plan.incomes
    : Number(plan?.income) ? [{ id: 'income', source: 'Salary', amount: Number(plan.income), date: '' }] : []
export const planIncome = (plan) => incomeList(plan).reduce((a, i) => a + (Number(i.amount) || 0), 0)

export function monthSummary(data, key) {
  const plan = data.months[key] || { income: 0, categories: [] }
  const txs = data.transactions.filter((t) => t.date?.startsWith(key))
  const spentBy = {}
  for (const t of txs) spentBy[t.category] = (spentBy[t.category] || 0) + t.amount
  const cats = plan.categories.map((c) => {
    const spent = spentBy[c.name] || 0
    const subSpent = {}
    for (const t of txs) if (t.category === c.name) subSpent[t.sub || ''] = (subSpent[t.sub || ''] || 0) + t.amount
    return { ...c, subs: c.subs || [], subSpent, spent, left: c.budget - spent, bill: isBill(c), saving: isSaving(c) }
  })
  // spending in categories that aren't in the plan
  for (const [name, spent] of Object.entries(spentBy)) {
    if (!cats.find((c) => c.name === name)) cats.push({ name, budget: 0, spent, left: -spent, unplanned: true, bill: false, saving: false, subs: [], subSpent: {} })
  }
  const budgeted = plan.categories.reduce((s, c) => s + (Number(c.budget) || 0), 0)
  const savingNames = new Set(cats.filter((c) => c.saving).map((c) => c.name))
  const saved = txs.filter((t) => savingNames.has(t.category)).reduce((s, t) => s + t.amount, 0)
  const spent = txs.reduce((s, t) => s + t.amount, 0) - saved
  // "Safe to spend today": what's left in everyday envelopes, spread over the days left.
  const nowKey = monthKey()
  const everyday = cats.filter((c) => !c.bill && !c.saving)
  const everydayNames = new Set(everyday.map((c) => c.name))
  const t0 = today()
  const spentToday = key === nowKey ? txs.filter((t) => t.date === t0 && everydayNames.has(t.category)).reduce((a, t) => a + t.amount, 0) : 0
  const everydayLeft = everyday.reduce((a, c) => a + Math.max(0, c.left), 0)
  const everydayBudget = everyday.reduce((a, c) => a + (Number(c.budget) || 0), 0)
  const dl = daysLeft(key)
  const allowance = key === nowKey ? (dl > 0 ? (everydayLeft + spentToday) / dl : 0) : key > nowKey ? everydayBudget / daysInMonth(key) : 0
  const daily = { when: key === nowKey ? 'now' : key > nowKey ? 'future' : 'past', allowance, spentToday, safe: allowance - spentToday, everydayLeft }

  return {
    daily,
    plan,
    txs,
    cats,
    budgeted,
    spent,
    saved,
    income: planIncome(plan),
    incomes: incomeList(plan),
    unassigned: Math.round((planIncome(plan) - budgeted) * 100) / 100,
    left: planIncome(plan) - spent - saved,
  }
}
