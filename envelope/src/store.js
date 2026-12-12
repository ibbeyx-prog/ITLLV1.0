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

export function monthSummary(data, key) {
  const plan = data.months[key] || { income: 0, categories: [] }
  const txs = data.transactions.filter((t) => t.date?.startsWith(key))
  const spentBy = {}
  for (const t of txs) spentBy[t.category] = (spentBy[t.category] || 0) + t.amount
  const cats = plan.categories.map((c) => {
    const spent = spentBy[c.name] || 0
    return { ...c, spent, left: c.budget - spent }
  })
  // spending in categories that aren't in the plan
  for (const [name, spent] of Object.entries(spentBy)) {
    if (!cats.find((c) => c.name === name)) cats.push({ name, budget: 0, spent, left: -spent, unplanned: true })
  }
  const budgeted = plan.categories.reduce((s, c) => s + (Number(c.budget) || 0), 0)
  const spent = txs.reduce((s, t) => s + t.amount, 0)
  return {
    plan,
    txs,
    cats,
    budgeted,
    spent,
    income: Number(plan.income) || 0,
    unassigned: Math.round(((Number(plan.income) || 0) - budgeted) * 100) / 100,
    left: (Number(plan.income) || 0) - spent,
  }
}
