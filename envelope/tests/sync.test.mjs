// Run: node tests/sync.test.mjs  — checks that the Plan follows the Budget.
import assert from 'node:assert/strict'
import { reconcile, sanitizeData } from '../src/store.js'

const tidy = (d) => reconcile(sanitizeData(d))
const base = tidy({
  app: 'envelope',
  months: { '2027-01': { income: 30000, categories: [
    { name: 'Car loan', budget: 2000, kind: 'bill' },
    { name: 'Emergency fund', budget: 3000, kind: 'saving', goalId: 'efund' },
  ] } },
  transactions: [{ id: 'old1', date: '2026-12-05', category: 'Car loan', amount: 2000, merchant: 'x' }],
  debts: [{ id: 'd1', name: 'Car loan', balance: 16000, payment: 2000 }],
  fund: { target: 15000, saved: 1000 },
})
// 1. existing entries are treated as already counted
assert.equal(base.debts[0].balance, 16000)
assert.equal(base.fund.saved, 1000)

// 2. a loan payment logged in the Budget lowers the loan
const tx = { id: 'p1', date: '2027-01-03', category: 'Car loan', amount: 2000, merchant: 'Bank' }
let d = tidy({ ...base, transactions: [...base.transactions, tx] })
assert.equal(d.debts[0].balance, 14000)
// running the check again changes nothing (no double counting)
assert.equal(tidy(d).debts[0].balance, 14000)

// 3. editing the amount adjusts, deleting puts it back
d = tidy({ ...d, transactions: d.transactions.map((t) => (t.id === 'p1' ? { ...t, amount: 2500 } : t)) })
assert.equal(d.debts[0].balance, 13500)
d = tidy({ ...d, transactions: d.transactions.filter((t) => t.id !== 'p1') })
assert.equal(d.debts[0].balance, 16000)

// 4. renaming the loan keeps the link (category stays the old name)
d = tidy({ ...d, debts: d.debts.map((x) => ({ ...x, name: 'Bank car loan', category: x.category || x.name })) })
d = tidy({ ...d, transactions: [...d.transactions, tx] })
assert.equal(d.debts[0].balance, 14000)

// 5. money logged in a savings envelope fills the emergency fund, with history
d = tidy({ ...d, transactions: [...d.transactions, { id: 's1', date: '2027-01-04', category: 'Emergency fund', amount: 1500, merchant: 'Set aside' }] })
assert.equal(d.fund.saved, 2500)
assert.ok(d.fund.history.some((h) => h.txId === 's1' && h.amount === 1500))
d = tidy({ ...d, transactions: d.transactions.filter((t) => t.id !== 's1') })
assert.equal(d.fund.saved, 1000)
assert.ok(!d.fund.history.some((h) => h.txId === 's1'))

// 6. the house is linked the same way
d = tidy({ ...d, debts: [...d.debts, { id: 'h1', name: 'My flat', category: 'Rent', kind: 'home', balance: 500000, payment: 10600 }] })
d = tidy({ ...d, transactions: [...d.transactions, { id: 'r1', date: '2027-01-01', category: 'Rent', amount: 10600, merchant: 'Landlord' }] })
assert.equal(d.debts[1].balance, 489400)

console.log('All Plan ↔ Budget sync checks passed')
