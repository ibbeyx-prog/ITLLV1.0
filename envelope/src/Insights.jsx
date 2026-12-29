import { useMemo, useState } from 'react'
import { daysInMonth, monthKey, monthLabel, monthSummary, shiftMonth, today, fmt, fmt0 } from './store.js'

// Charts that answer "where is my money going?" at a glance.
// One hue (reef) for amounts; coral only for "over budget" (always with the word "over").
const REEF = '#138a8a'
const CORAL = '#e0533d'
const BILLS = '#257de0' // categorical slot 1
const EVERYDAY = '#f47230' // categorical slot 2 (labels always shown beside it)
const SAVED = '#00b894' // categorical slot 3
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function Insights({ data, month, s, onOpen }) {
  const hasData = s.txs.length > 0
  if (!hasData) {
    return (
      <p className="rounded-2xl border border-line bg-white p-5 text-ink-soft">
        No spending logged in {monthLabel(month)} yet. Charts appear as soon as you add an expense.
      </p>
    )
  }
  return (
    <section className="flex flex-col gap-4">
      <Headline s={s} month={month} />
      <Split s={s} />
      <ByCategory s={s} onOpen={onOpen} />
      <VsLastMonth data={data} month={month} s={s} />
      <Daily s={s} month={month} />
      <Weekdays s={s} month={month} />
      <TopShops s={s} />
      <Trend data={data} month={month} />
    </section>
  )
}

function Card({ id, title, sub, children }) {
  return (
    <div id={id} className="rounded-2xl border border-line bg-white p-4">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {sub && <p className="mb-3 text-[13px] text-ink-soft">{sub}</p>}
      {children}
    </div>
  )
}

/* One sentence that says the finding, filled from the numbers. */
function Headline({ s, month }) {
  const top = [...s.cats].filter((c) => c.spent > 0 && !c.saving).sort((a, b) => b.spent - a.spent)[0]
  const share = top && s.spent > 0 ? Math.round((top.spent / s.spent) * 100) : 0
  const over = s.cats.filter((c) => c.left < -0.005 && !c.saving)
  return (
    <div className="rounded-2xl bg-ink p-4 text-white">
      <p className="text-[13px] opacity-80">{monthLabel(month)} so far</p>
      <p className="mt-1 text-[16px] leading-snug">
        You've spent <b className="num">MVR {fmt0(s.spent)}</b>
        {s.income > 0 && <> of <b className="num">{fmt0(s.income)}</b> income</>}.
        {top && <> The biggest share went to <b>{top.name}</b> ({share}%).</>}
        {s.saved > 0 && <> You set aside <b className="num">{fmt0(s.saved)}</b> for savings.</>}
        {over.length > 0 && <> <b>{over.length}</b> {over.length === 1 ? 'category is' : 'categories are'} over budget.</>}
      </p>
    </div>
  )
}

/* Bills vs everyday vs not spent: one stacked bar of the month's income. */
function Split({ s }) {
  const bills = s.cats.filter((c) => c.bill).reduce((a, c) => a + c.spent, 0)
  const everyday = s.cats.filter((c) => !c.bill && !c.saving).reduce((a, c) => a + c.spent, 0)
  const saved = s.saved || 0
  const base = Math.max(s.income, bills + everyday + saved)
  const left = Math.max(0, base - bills - everyday - saved)
  const parts = [
    { k: 'Bills', v: bills, c: BILLS },
    { k: 'Everyday', v: everyday, c: EVERYDAY },
    { k: 'Saved', v: saved, c: SAVED },
    { k: 'Not spent yet', v: left, c: '#dfe9e7' },
  ].filter((p) => p.v > 0)
  return (
    <Card id="split" title="Where your income went" sub="Bills, everyday spending and money set aside">
      <div className="flex h-7 gap-[2px] overflow-hidden rounded-md" role="img"
        aria-label={parts.map((p) => `${p.k} ${fmt0(p.v)}`).join(', ')}>
        {parts.map((p) => (
          <div key={p.k} style={{ width: `${(p.v / base) * 100}%`, background: p.c }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
        {parts.map((p) => (
          <li key={p.k}>
            <span className="flex items-center gap-1.5 text-ink-soft">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.c }} />{p.k}
            </span>
            <span className="num font-bold">{fmt0(p.v)}</span>
            <span className="num text-ink-soft"> · {Math.round((p.v / base) * 100)}%</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/* Spending by category, biggest first, with each budget as a tick. Tap a bar for details. */
function ByCategory({ s, onOpen }) {
  const rows = s.cats.filter((c) => c.spent > 0 && !c.saving).sort((a, b) => b.spent - a.spent)
  const max = Math.max(...rows.map((c) => Math.max(c.spent, c.budget)), 1)
  return (
    <Card id="by-category" title="Spending by category" sub="Bar = spent · line = budget · tap a bar for details">
      <ul className="flex flex-col gap-2.5">
        {rows.map((c) => {
          const over = c.left < -0.005
          return (
            <li key={c.name}>
              <button onClick={() => onOpen(c.name)} className="block w-full text-left">
                <span className="flex items-baseline justify-between gap-2 text-[14px]">
                  <span className="min-w-0 truncate">{c.name}</span>
                  <span className="num shrink-0">
                    <b>{fmt0(c.spent)}</b>
                    {c.budget > 0 && <span className="text-ink-soft"> / {fmt0(c.budget)}</span>}
                    {over && <span className="ml-1 font-bold text-coral">over</span>}
                  </span>
                </span>
                <span className="relative mt-1 block h-3 rounded-[4px] bg-foam">
                  <span className="absolute inset-y-0 left-0 rounded-[4px]"
                    style={{ width: `${(c.spent / max) * 100}%`, background: over ? CORAL : REEF }} />
                  {c.budget > 0 && (
                    <span className="absolute -top-1 -bottom-1 w-[2px] rounded bg-ink" style={{ left: `calc(${(c.budget / max) * 100}% - 1px)` }} />
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/* This month next to last month, per category. In the current month the
   comparison stops at the same day of last month, so it is fair mid-month. */
const LAST = '#9fb3b1'
function VsLastMonth({ data, month, s }) {
  const prev = shiftMonth(month, -1)
  const cur = monthKey()
  const day = month === cur ? Number(today().slice(8, 10)) : 31
  const cutoff = `${prev}-${String(Math.min(day, daysInMonth(prev))).padStart(2, '0')}`
  const savingNames = new Set(Object.values(data.months).flatMap((p) => p.categories.filter((c) => c.kind === 'saving').map((c) => c.name)))
  const then = {}
  for (const t of data.transactions) if (t.date.startsWith(prev) && t.date <= cutoff && !savingNames.has(t.category) && !t.goalId) then[t.category] = (then[t.category] || 0) + t.amount
  if (!Object.keys(then).length) return null
  const nowBy = {}
  for (const c of s.cats) if (!c.saving && c.spent > 0) nowBy[c.name] = c.spent
  const names = [...new Set([...Object.keys(nowBy), ...Object.keys(then)])]
  const rows = names.map((n) => ({ n, a: nowBy[n] || 0, b: then[n] || 0 })).sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b)).slice(0, 10)
  const max = Math.max(...rows.map((r) => Math.max(r.a, r.b)), 1)
  const totA = Object.values(nowBy).reduce((x, y) => x + y, 0)
  const totB = Object.values(then).reduce((x, y) => x + y, 0)
  const diff = totA - totB
  return (
    <Card id="vs-last" title={`Compared with ${monthLabel(prev).split(' ')[0]}`} sub={month === cur ? `Up to day ${day} of each month` : 'Whole month'}>
      <p className="num mb-3 text-[15px]">
        <b>{fmt0(Math.abs(diff))} {diff > 0 ? 'more' : 'less'}</b> spent than {monthLabel(prev).split(' ')[0]} {month === cur ? 'by this point' : ''} ({fmt0(totA)} vs {fmt0(totB)})
      </p>
      <p className="mb-2 flex gap-4 text-[12px] text-ink-soft">
        <span className="inline-flex items-center gap-1"><span aria-hidden className="h-2 w-3 rounded-sm" style={{ background: REEF }} />{monthLabel(month).split(' ')[0]}</span>
        <span className="inline-flex items-center gap-1"><span aria-hidden className="h-2 w-3 rounded-sm" style={{ background: LAST }} />{monthLabel(prev).split(' ')[0]}</span>
      </p>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const d = r.a - r.b
          return (
            <li key={r.n}>
              <span className="flex items-baseline justify-between gap-2 text-[14px]">
                <span className="min-w-0 truncate">{r.n}</span>
                <span className="num shrink-0 text-ink-soft">{Math.abs(d) < 1 ? 'same' : `${d > 0 ? '+' : '−'}${fmt0(Math.abs(d))}`}</span>
              </span>
              <span className="mt-1 flex flex-col gap-[2px]" title={`${monthLabel(month)}: ${fmt0(r.a)} · ${monthLabel(prev)}: ${fmt0(r.b)}`}>
                <span className="block h-2.5 rounded-r-[4px]" style={{ width: `${Math.max(r.a ? 1 : 0, (r.a / max) * 100)}%`, background: REEF }} />
                <span className="block h-2.5 rounded-r-[4px]" style={{ width: `${Math.max(r.b ? 1 : 0, (r.b / max) * 100)}%`, background: LAST }} />
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/* Everyday spending per day, against the daily allowance. */
function Daily({ s, month }) {
  const [active, setActive] = useState(null)
  const dim = daysInMonth(month)
  const everyday = new Set(s.cats.filter((c) => !c.bill && !c.saving).map((c) => c.name))
  const t0 = today()
  const days = useMemo(() => {
    const out = Array.from({ length: dim }, (_, i) => ({ d: i + 1, v: 0 }))
    for (const t of s.txs) if (everyday.has(t.category)) out[Number(t.date.slice(8, 10)) - 1].v += t.amount
    return out
  }, [s.txs, dim]) // eslint-disable-line react-hooks/exhaustive-deps
  const budget = s.cats.filter((c) => !c.bill && !c.saving).reduce((a, c) => a + (Number(c.budget) || 0), 0)
  const allowance = budget / dim
  const max = Math.max(...days.map((x) => x.v), allowance, 1)
  const isFuture = (d) => `${month}-${String(d).padStart(2, '0')}` > t0
  const overDays = days.filter((x) => !isFuture(x.d) && allowance > 0 && x.v > allowance).length
  const shown = active ?? days.reduce((m, x) => (x.v > m.v ? x : m), days[0])
  return (
    <Card id="daily" title="Everyday spending per day" sub={allowance > 0 ? `Dashed line = even daily share of your everyday budget (${fmt0(allowance)}). Bills not included.` : 'Bills not included.'}>
      <p className="num mb-2 text-[13px]">
        <b>{new Date(`${month}-${String(shown.d).padStart(2, '0')}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</b>
        {' · '}{fmt(shown.v)}{active == null && ' (biggest day)'}
        {allowance > 0 && shown.v > allowance && <span className="font-bold text-coral"> · over by {fmt0(shown.v - allowance)}</span>}
      </p>
      <div className="relative h-36" role="img" aria-label={`Daily everyday spending; ${overDays} days above the daily share`}>
        {allowance > 0 && (
          <div className="absolute inset-x-0 border-t-2 border-dashed border-ink/40" style={{ bottom: `${(allowance / max) * 100}%` }} />
        )}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {days.map((x) => {
            const over = allowance > 0 && x.v > allowance
            return (
              <button key={x.d} className="flex h-full flex-1 items-end" onClick={() => setActive(x)}
                onMouseEnter={() => setActive(x)} aria-label={`Day ${x.d}: ${fmt0(x.v)}`}>
                <span className="block w-full rounded-t-[4px]" style={{
                  height: `${(x.v / max) * 100}%`,
                  background: isFuture(x.d) ? 'transparent' : over ? CORAL : REEF,
                  outline: active?.d === x.d ? '2px solid #0b3a40' : 'none',
                }} />
              </button>
            )
          })}
        </div>
      </div>
      <div className="num mt-1 flex justify-between text-[11px] text-ink-soft"><span>1</span><span>{Math.ceil(dim / 2)}</span><span>{dim}</span></div>
      {overDays > 0 && <p className="mt-2 text-[13px] text-ink-soft"><b className="text-coral">{overDays}</b> {overDays === 1 ? 'day' : 'days'} above the daily share so far (coral).</p>}
    </Card>
  )
}

/* Average everyday spend per weekday: shows patterns like big Fridays. */
function Weekdays({ s, month }) {
  const everyday = new Set(s.cats.filter((c) => !c.bill && !c.saving).map((c) => c.name))
  const t0 = today()
  const dim = daysInMonth(month)
  const totals = Array(7).fill(0)
  const counts = Array(7).fill(0)
  for (let d = 1; d <= dim; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`
    if (key > t0) break
    counts[(new Date(key + 'T00:00:00').getDay() + 6) % 7]++
  }
  for (const t of s.txs) if (everyday.has(t.category)) totals[(new Date(t.date + 'T00:00:00').getDay() + 6) % 7] += t.amount
  const avg = totals.map((v, i) => (counts[i] ? v / counts[i] : 0))
  const max = Math.max(...avg, 1)
  const top = avg.indexOf(Math.max(...avg))
  return (
    <Card id="weekdays" title="Which days cost the most" sub="Average everyday spending per weekday this month">
      <div className="flex h-28 items-end gap-2" role="img" aria-label={WEEKDAYS.map((w, i) => `${w} ${fmt0(avg[i])}`).join(', ')}>
        {avg.map((v, i) => (
          <div key={i} className="flex h-full flex-1 flex-col items-center justify-end">
            <span className="num mb-1 text-[11px] text-ink-soft">{v ? fmt0(v) : ''}</span>
            <span className="block w-full rounded-t-[4px]" style={{ height: `${(v / max) * 80}%`, background: i === top ? '#0b3a40' : REEF }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-center text-[12px] text-ink-soft">
        {WEEKDAYS.map((w, i) => <span key={w} className={`flex-1 ${i === top ? 'font-bold text-ink' : ''}`}>{w}</span>)}
      </div>
    </Card>
  )
}

/* Where the money physically goes: top shops. */
function TopShops({ s }) {
  const g = {}
  for (const t of s.txs) {
    if (!t.merchant || t.goalId || /^(entered manually|set aside|loan payment)$/i.test(t.merchant)) continue
    g[t.merchant] = g[t.merchant] || { v: 0, n: 0 }
    g[t.merchant].v += t.amount; g[t.merchant].n++
  }
  const rows = Object.entries(g).sort((a, b) => b[1].v - a[1].v).slice(0, 8)
  if (!rows.length) return null
  const max = rows[0][1].v
  return (
    <Card id="shops" title="Top places you spend" sub="By total this month (bills paid by hand without a shop name aren't shown)">
      <ul className="flex flex-col gap-2">
        {rows.map(([name, x]) => (
          <li key={name}>
            <span className="flex items-baseline justify-between gap-2 text-[14px]">
              <span className="min-w-0 truncate">{name}</span>
              <span className="num shrink-0"><b>{fmt0(x.v)}</b><span className="text-ink-soft"> · {x.n}×</span></span>
            </span>
            <span className="mt-1 block h-2.5 rounded-[4px] bg-foam">
              <span className="block h-full rounded-[4px]" style={{ width: `${(x.v / max) * 100}%`, background: REEF }} />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/* Month by month: spent vs income for the last 6 months. */
function Trend({ data, month }) {
  const keys = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5))
  const rows = keys.map((k) => {
    const m = monthSummary(data, k)
    return { k, spent: m.spent, income: m.income }
  }).filter((r) => r.spent > 0 || r.income > 0)
  if (rows.length < 2) return null
  const max = Math.max(...rows.map((r) => Math.max(r.spent, r.income)), 1)
  return (
    <Card id="trend" title="Month by month" sub="Bar = spent · line = income">
      <div className="flex h-36 items-end gap-3" role="img" aria-label={rows.map((r) => `${monthLabel(r.k)} spent ${fmt0(r.spent)} of ${fmt0(r.income)}`).join('; ')}>
        {rows.map((r) => {
          const over = r.income > 0 && r.spent > r.income
          return (
            <div key={r.k} className="relative flex h-full flex-1 flex-col items-center justify-end">
              <span className="num mb-1 text-[11px] text-ink-soft">{fmt0(r.spent)}</span>
              <span className="relative block w-full" style={{ height: `${(r.spent / max) * 80}%` }}>
                <span className="absolute inset-0 rounded-t-[4px]" style={{ background: over ? CORAL : r.k === monthKey() ? '#0b3a40' : REEF }} />
              </span>
              {r.income > 0 && (
                <span className="absolute inset-x-0 h-[2px] bg-ink" style={{ bottom: `${(r.income / max) * 80}%` }} />
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-1 flex gap-3 text-center text-[12px] text-ink-soft">
        {rows.map((r) => <span key={r.k} className="flex-1">{monthLabel(r.k).slice(0, 3)}</span>)}
      </div>
    </Card>
  )
}
