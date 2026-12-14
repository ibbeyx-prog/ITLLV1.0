import { useEffect, useState } from 'react'

const KEY = 'envelope-budget-v1'

export const STARTER = {
  app: 'envelope',
  version: 1,
  months: {},
  transactions: [],
  debts: [],
  fund: { target: 15000, saved: 0 },
  merchantMap: {},
}

export const STARTER_CATEGORIES = [
  'Rent', 'Water & electricity', 'Groceries', 'Transport', 'Kids', 'Medicine', 'Eating out', 'Subscriptions',
].map((name) => ({ name, budget: 0 }))

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...STARTER, ...JSON.parse(raw) }
  } catch {}
  return STARTER
}

export function useStore() {
  const [data, setData] = useState(load)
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
    return { ...c, subs: c.subs || [], subSpent, spent, left: c.budget - spent, bill: isBill(c) }
  })
  // spending in categories that aren't in the plan
  for (const [name, spent] of Object.entries(spentBy)) {
    if (!cats.find((c) => c.name === name)) cats.push({ name, budget: 0, spent, left: -spent, unplanned: true, bill: false, subs: [], subSpent: {} })
  }
  const budgeted = plan.categories.reduce((s, c) => s + (Number(c.budget) || 0), 0)
  const spent = txs.reduce((s, t) => s + t.amount, 0)
  // "Safe to spend today": what's left in everyday envelopes, spread over the days left.
  const nowKey = monthKey()
  const everyday = cats.filter((c) => !c.bill)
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
    income: planIncome(plan),
    incomes: incomeList(plan),
    unassigned: Math.round((planIncome(plan) - budgeted) * 100) / 100,
    left: planIncome(plan) - spent,
  }
}
