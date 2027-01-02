import { useEffect, useMemo, useRef, useState } from 'react'
import {
  useStore, daysInMonth, debtCategory, sanitizeData, cleanText, uid, today, FX_TO_MVR, incomeList, catColor, monthsUntil, goalMonthly, debtFreeMonth, monthKey, shiftMonth, monthLabel, daysLeft, fmt, fmt0, monthSummary, STARTER, STARTER_CATEGORIES,
} from './store.js'
import { parseSms, parseManual } from './sms.js'
import Insights from './Insights.jsx'

const ICONS = {
  budget: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 9l9 6 9-6" /></>,
  insights: <path d="M5 20V10M12 20V4M19 20v-7" />,
  activity: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  plan: <path d="M4 20h4v-5h4v-5h4V5h4" />,
}
const TABS = [
  { id: 'budget', label: 'Budget' },
  { id: 'insights', label: 'Charts' },
  { id: 'activity', label: 'Activity' },
  { id: 'plan', label: 'Plan' },
]
// Money into (+) or out of (−) a goal; goalId 'efund' is the emergency fund.
export function moveGoal(d, goalId, amount, note, txId, date) {
  const entry = { id: uid(), date: date || today(), amount, note, ...(txId ? { txId } : {}) }
  if (goalId === 'efund') {
    const f = d.fund || { target: 15000, saved: 0 }
    return { ...d, fund: { ...f, saved: Math.round(((f.saved || 0) + amount) * 100) / 100, history: [...(f.history || []), entry] } }
  }
  return { ...d, goals: (d.goals || []).map((g) => (g.id === goalId ? { ...g, saved: Math.round(((g.saved || 0) + amount) * 100) / 100, history: [...(g.history || []), entry] } : g)) }
}

// Make sure this month's plan has an envelope for `name`; if it does, make room for
// `amount` more (budget never goes below what is already spent plus the new amount).
export function ensureEnvelope(d, name, amount, extra, m = today().slice(0, 7)) {
  const plan = d.months[m] || { income: 0, categories: [] }
  const spent = d.transactions.filter((t) => t.date.startsWith(m) && t.category.toLowerCase() === name.toLowerCase()).reduce((a, t) => a + t.amount, 0)
  const i = plan.categories.findIndex((c) => c.name.toLowerCase() === name.toLowerCase())
  const categories = [...plan.categories]
  if (i < 0) categories.push({ name, budget: amount, ...extra })
  else categories[i] = { ...categories[i], budget: Math.max(Number(categories[i].budget) || 0, spent + amount) }
  return { ...d, months: { ...d.months, [m]: { ...plan, categories } } }
}

// The date to stamp on an entry made for month `m` from the Plan tab:
// today in the current month, the 1st for a future month, the last day for a past one.
export const dateFor = (m) => {
  const t = today()
  if (t.startsWith(m)) return t
  return m > t.slice(0, 7) ? `${m}-01` : `${m}-${String(daysInMonth(m)).padStart(2, '0')}`
}

// Every amount added to or taken out of any savings fund, newest first.
export function savingsLedger(data) {
  const funds = [{ ...(data.fund || {}), id: 'efund', name: 'Emergency fund' }, ...(data.goals || [])]
  return funds.flatMap((g) => (g.history || []).map((h) => ({ ...h, goalId: g.id, goal: g.name })))
    .sort((a, b) => b.date.localeCompare(a.date) || 0)
}
const shortMonth = (date) => new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short' })
const ledgerKind = (h) =>
  h.txId ? `In ${shortMonth(h.date)} budget` : h.amount < 0 ? (h.note || 'Taken out') : /already/i.test(h.note || '') ? 'Already had' : 'Not in budget'

// Nudge a backup every 2 weeks once there is real data to lose.
const needsBackup = (d) => d.transactions.length >= 10 && (!d.lastBackup || (Date.now() - new Date(d.lastBackup + 'T00:00:00')) / 864e5 > 14)

const TITLES = { insights: 'Charts', activity: 'Activity', plan: 'Plan', settings: 'Settings' }

export default function App() {
  const [data, setData] = useStore()
  const [updateReady, setUpdateReady] = useState(false)
  useEffect(() => {
    const on = () => setUpdateReady(true)
    window.addEventListener('everymvr-update', on)
    return () => window.removeEventListener('everymvr-update', on)
  }, [])
  const [month, setMonth] = useState(() => {
    const cur = monthKey()
    return cur
  })
  const [tab, setTab] = useState('budget')
  const [adding, setAdding] = useState(false)
  const [prefill, setPrefill] = useState('')
  // Opened from an iPhone Shortcut or the Android share sheet: ?sms=<bank message>
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    // Text arrives from outside (a Shortcut, the share sheet, or any link), so keep it plain and short.
    // It only pre-fills the Add sheet; nothing is saved until you tap Save.
    const sms = cleanText(q.get('sms') || q.get('text') || '', 4000)
    if (sms) {
      setPrefill(sms)
      setAdding(true)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])
  const [editing, setEditing] = useState(null) // category name, or '' for new
  const [viewing, setViewing] = useState(null) // category whose details are open
  const [incomeOpen, setIncomeOpen] = useState(false)
  const [fixing, setFixing] = useState(false)
  // Theme: System / Light / Dark, kept on this phone only
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('everymvr-theme') || 'system' } catch { return 'system' } })
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq?.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1b1e' : '#0b3a40')
    }
    apply()
    try { localStorage.setItem('everymvr-theme', theme) } catch {}
    mq?.addEventListener?.('change', apply)
    return () => mq?.removeEventListener?.('change', apply)
  }, [theme])
  const [starting, setStarting] = useState(false)
  const [toast, setToast] = useState(null) // { msg, action? }
  const s = useMemo(() => monthSummary(data, month), [data, month])

  const timer = useRef(null)
  const say = (msg, action) => {
    setToast({ msg, action })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), action ? 6000 : 2600)
  }

  // Budget savings envelope → goal: logged as a "set aside" transaction so the plan balances.
  const setAside = (c, amount) => {
    const a = Math.round(amount * 100) / 100
    if (!(a > 0)) return
    const txId = uid()
    setData((d) => ({ ...d, transactions: [...d.transactions, { id: txId, date: today(), category: c.name, merchant: 'Set aside', amount: a, ref: null, note: '', goalId: c.goalId }] }))
    say(`Set aside ${fmt0(a)} for ${c.name}`, { label: 'Undo', fn: () => setData((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== txId) })) })
  }

  const updatePlan = (fn) =>
    setData((d) => {
      const plan = d.months[month] || { income: 0, categories: [] }
      return { ...d, months: { ...d.months, [month]: fn({ ...plan, categories: [...plan.categories] }) } }
    })

  return (
    <div className="mx-auto min-h-dvh max-w-[520px] pb-36">
      {updateReady && (
        <button onClick={() => location.reload()} className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-reef px-4 text-[14px] font-bold text-white">
          New version ready · tap to update
        </button>
      )}
      <TopBar month={month} setMonth={setMonth} onSettings={() => setTab(tab === 'settings' ? 'budget' : 'settings')} settingsOn={tab === 'settings'} />
      {tab === 'budget' ? <Hero month={month} s={s} onFix={() => setFixing(true)} /> : <h1 className="px-5 pt-1 pb-3 font-display text-[24px] font-bold">{TITLES[tab]}</h1>}

      <main className="px-4">
        {tab === 'budget' && <NextMonthCard data={data} month={month} s={s} onOpen={() => setStarting(true)} />}
        {tab === 'budget' && needsBackup(data) && (
          <button onClick={() => setTab('settings')} className="mb-3 flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-sun/60 bg-[#fdf3dc] px-4 text-left text-[14px]">
            <span><b>Back up your data.</b> {data.lastBackup ? `Last backup ${new Date(data.lastBackup + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.` : 'It only lives on this phone.'}</span>
            <span aria-hidden>›</span>
          </button>
        )}
        {tab === 'budget' && (
          <Budget data={data} month={month} s={s} updatePlan={updatePlan} onEdit={setEditing} onOpen={setViewing} onIncome={() => setIncomeOpen(true)} onSetAside={setAside} say={say} />
        )}
        {tab === 'insights' && <Insights data={data} month={month} s={s} onOpen={setViewing} />}
        {tab === 'activity' && <Activity s={s} setData={setData} cats={s.plan.categories} say={say} />}
        {tab === 'plan' && <Plan data={data} setData={setData} month={month} s={s} updatePlan={updatePlan} say={say} />}
        {tab === 'settings' && <Settings data={data} setData={setData} month={month} s={s} updatePlan={updatePlan} say={say} theme={theme} setTheme={setTheme} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-[520px] grid-cols-5 items-start pt-1.5">
          {TABS.slice(0, 2).map((t) => <TabBtn key={t.id} t={t} tab={tab} setTab={setTab} />)}
          <div className="flex justify-center">
            <button
              onClick={() => setAdding(true)}
              aria-label="Add expense"
              className="-mt-6 grid h-[58px] w-[58px] place-items-center rounded-full bg-ink text-white shadow-[0_6px_18px_-6px_rgba(11,58,64,.6)] active:scale-95"
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </div>
          {TABS.slice(2).map((t) => <TabBtn key={t.id} t={t} tab={tab} setTab={setTab} />)}
        </div>
      </nav>

      {adding && <AddSheet data={data} setData={setData} updatePlan={updatePlan} month={month} initialText={prefill} onClose={() => { setAdding(false); setPrefill('') }} say={say} />}
      {starting && <NextMonthSheet data={data} setData={setData} month={month} s={s} onDone={(m) => { setStarting(false); if (m) setMonth(m) }} say={say} />}
      {fixing && <JobSheet data={data} month={month} s={s} updatePlan={updatePlan} onClose={() => setFixing(false)} say={say} />}
      {incomeOpen && (
        <Sheet title={`Income · ${monthLabel(month)}`} onClose={() => setIncomeOpen(false)}>
          <IncomeEditor s={s} month={month} updatePlan={updatePlan} say={say} />
        </Sheet>
      )}
      {viewing !== null && (
        <CategorySheet
          name={viewing}
          month={month}
          s={s}
          setData={setData}
          say={say}
          onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null) }}
        />
      )}
      {editing !== null && (
        <EditSheet name={editing} month={month} s={s} updatePlan={updatePlan} setData={setData} onClose={() => setEditing(null)} say={say} />
      )}
      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-24 z-50 mx-auto flex w-fit max-w-[90%] items-center gap-3 rounded-full bg-ink py-2 pr-2 pl-4 text-sm text-white">
          <span>{toast.msg}</span>
          {toast.action ? (
            <button
              className="rounded-full bg-white/15 px-3 py-1 font-bold"
              onClick={() => { toast.action.fn(); setToast(null) }}
            >
              {toast.action.label}
            </button>
          ) : <span className="pr-2" />}
        </div>
      )}
    </div>
  )
}

function TabBtn({ t, tab, setTab }) {
  const on = tab === t.id
  return (
    <button
      onClick={() => setTab(t.id)}
      aria-current={on ? 'page' : undefined}
      className={`flex min-h-[52px] flex-col items-center gap-0.5 pb-2 text-[12px] ${on ? 'font-bold text-ink' : 'text-ink-soft'}`}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[t.id]}</svg>
      {t.label}
    </button>
  )
}

/* ---------- top bar: settings · month ---------- */
function TopBar({ month, setMonth, onSettings, settingsOn }) {
  return (
    <div className="flex items-center justify-between px-3 pt-[max(env(safe-area-inset-top),12px)]">
      <button aria-label={settingsOn ? 'Close settings' : 'Settings'} aria-current={settingsOn ? 'page' : undefined} onClick={onSettings}
        className={`grid h-11 w-11 place-items-center rounded-full ${settingsOn ? 'bg-ink text-white' : 'text-ink-soft'}`}>
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
      </button>
      <div className="flex items-center">
        <button aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="h-11 w-11 rounded-full text-xl text-ink-soft">‹</button>
        <p className="min-w-[9.5rem] text-center font-display text-[17px] font-bold">{monthLabel(month)}</p>
        <button aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} className="h-11 w-11 rounded-full text-xl text-ink-soft">›</button>
      </div>
      <span className="w-11" />
    </div>
  )
}

/* ---------- hero (Budget tab only): the one bold moment ---------- */
function Hero({ month, s, onFix }) {
  const hasPlan = s.plan.categories.length > 0
  const dl = daysLeft(month)
  const d = s.daily
  const status =
    !hasPlan
      ? { text: 'No plan yet for this month', cls: 'text-ink-soft' }
      : Math.abs(s.unassigned) < 0.005
        ? { text: '✓ Every rufiyaa has a job', cls: 'text-reef' }
        : s.unassigned > 0
          ? { text: `MVR ${fmt(s.unassigned)} still needs a job`, cls: 'text-sun' }
          : { text: `Plan is MVR ${fmt(-s.unassigned)} over income`, cls: 'text-coral' }

  let label, big, sub, bigCls = ''
  if (!hasPlan) {
    label = 'Safe to spend today'; big = 0; sub = 'Plan this month to see your daily number.'
  } else if (d.when === 'past') {
    label = `Spent in ${monthLabel(month)}`; big = s.spent
    sub = `of ${fmt0(s.income)} income · ${fmt0(Math.max(0, s.income - s.spent))} not spent`
  } else if (d.when === 'future') {
    label = 'Daily allowance'; big = d.allowance
    sub = 'for everyday spending once this month starts'
  } else if (d.safe >= 0) {
    label = 'Safe to spend today'; big = d.safe
    sub = d.spentToday ? `${fmt0(d.spentToday)} spent so far of ${fmt0(d.allowance)} for today` : 'Nothing spent yet today'
  } else {
    label = 'Over today’s allowance by'; big = -d.safe; bigCls = 'text-coral'
    const tomorrow = dl > 1 ? (d.everydayLeft) / (dl - 1) : 0
    sub = dl > 1 ? `Tomorrow's allowance drops to ${fmt0(tomorrow)}` : 'Last day of the month'
  }

  return (
    <header className="px-5 pt-2 pb-5">
      <p className="text-[15px] text-ink-soft">{label}</p>
      <p className={`num font-display text-[52px] leading-none font-bold tracking-tight ${bigCls}`}>
        <span className="mr-1 align-top text-[18px] font-medium text-ink-soft">MVR</span>{fmt0(big)}
      </p>
      <p className="num mt-1.5 text-[14px] text-ink-soft">{sub}</p>
      {hasPlan && <Glance s={s} />}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className={`text-[14px] font-bold ${status.cls}`}>{status.text}</p>
        {hasPlan && Math.abs(s.unassigned) >= 0.005 && (
          <button onClick={onFix} className="min-h-[40px] shrink-0 rounded-full bg-ink px-4 text-[14px] font-bold text-white">{s.unassigned > 0 ? 'Give it a job' : 'Fix the plan'}</button>
        )}
      </div>
      {hasPlan && d.when === 'now' && (
        <p className="num text-[14px] text-ink-soft">{fmt0(d.everydayLeft)} left for everyday · {dl} {dl === 1 ? 'day' : 'days'} to go</p>
      )}
    </header>
  )
}

/* ---------- month at a glance: where this month's income is planned to go ---------- */
const GLANCE = [
  { k: 'Bills', c: '#257de0' },
  { k: 'Everyday', c: '#f47230' },
  { k: 'Saved', c: '#00b894' },
]
function Glance({ s }) {
  const sum = (f) => s.cats.filter(f).reduce((a, c) => a + (Number(c.budget) || 0), 0)
  const parts = [sum((c) => c.bill), sum((c) => !c.bill && !c.saving), sum((c) => c.saving)]
  const free = Math.max(0, s.unassigned)
  const whole = Math.max(s.income, parts[0] + parts[1] + parts[2]) || 1
  const rows = [...GLANCE.map((g, i) => ({ ...g, v: parts[i] })), { k: 'Not planned', c: 'transparent', v: free }].filter((r) => r.v > 0)
  return (
    <figure className="mt-4" aria-label="Where this month's income is planned to go">
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-line/60">
        {rows.map((r) => (
          <span key={r.k} title={`${r.k}: ${fmt0(r.v)}`} className={r.k === 'Not planned' ? 'glance-free' : ''} style={{ width: `${(r.v / whole) * 100}%`, background: r.c === 'transparent' ? undefined : r.c }} />
        ))}
      </div>
      <figcaption className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink-soft">
        {rows.map((r) => (
          <span key={r.k} className="num inline-flex items-center gap-1">
            <span aria-hidden className={`h-2 w-2 rounded-full ${r.k === 'Not planned' ? 'glance-free border border-ink-soft/40' : ''}`} style={r.k === 'Not planned' ? undefined : { background: r.c }} />
            {r.k} {fmt0(r.v)}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}

/* ---------- give every rufiyaa a job: suggestions to balance the plan ---------- */
function JobSheet({ data, month, s, updatePlan, onClose, say }) {
  const extra = Math.round(s.unassigned * 100) / 100
  const over = -extra
  const fund = { target: 15000, saved: 0, ...(data.fund || {}) }
  const debts = (data.debts || []).filter((d) => d.kind !== 'home' && d.balance > 0).sort((a, b) => a.balance - b.balance)
  const give = (name, extraProps) => {
    updatePlan((p) => {
      const i = p.categories.findIndex((c) => c.name.toLowerCase() === name.toLowerCase())
      if (i < 0) return { ...p, categories: [...p.categories, { name, budget: extra, ...extraProps }] }
      return { ...p, categories: p.categories.map((c, j) => (j === i ? { ...c, budget: Math.round(((Number(c.budget) || 0) + extra) * 100) / 100 } : c)) }
    })
    say(`Gave ${fmt0(extra)} to ${name}`); onClose()
  }
  const trim = (name, amt) => {
    updatePlan((p) => ({ ...p, categories: p.categories.map((c) => (c.name === name ? { ...c, budget: Math.round(((Number(c.budget) || 0) - amt) * 100) / 100 } : c)) }))
    say(`Took ${fmt0(amt)} from ${name}`)
  }
  const options = []
  if (extra > 0) {
    if (fund.saved < fund.target) {
      const cat = s.cats.find((c) => c.saving && c.goalId === 'efund')?.name || 'Emergency fund'
      options.push({ t: `Emergency fund`, sub: `Baby Step 1 · ${fmt0(fund.saved)} of ${fmt0(fund.target)} saved`, go: () => give(cat, { kind: 'saving', goalId: 'efund' }), best: true })
    }
    if (debts[0]) {
      const cat = debts[0].category || debts[0].name
      options.push({ t: `Extra on ${debts[0].name}`, sub: `Smallest debt · ${fmt0(debts[0].balance)} left`, go: () => give(cat, { kind: 'bill' }), best: fund.saved >= fund.target })
    }
    for (const g of data.goals || []) if ((g.saved || 0) < g.target) {
      const cat = s.cats.find((c) => c.saving && c.goalId === g.id)?.name || g.name
      options.push({ t: g.name, sub: `${fmt0(g.saved || 0)} of ${fmt0(g.target)} saved`, go: () => give(cat, { kind: 'saving', goalId: g.id }) })
    }
    for (const c of s.cats.filter((c) => !c.bill && !c.saving && c.left < 0)) options.push({ t: c.name, sub: `Over by ${fmt0(-c.left)}`, go: () => give(c.name) })
  }
  const trims = over > 0 ? s.cats.filter((c) => !c.bill && !c.saving && c.budget - Math.max(0, c.spent) > 0.5)
    .map((c) => ({ c, room: Math.round((c.budget - Math.max(0, c.spent)) * 100) / 100 })).sort((a, b) => b.room - a.room) : []
  return (
    <Sheet title={extra > 0 ? `Give ${fmt0(extra)} a job` : `Plan is ${fmt0(over)} over income`} onClose={onClose}>
      {extra > 0 ? (
        <>
          <p className="mb-3 text-[14px] text-ink-soft">Ramsey order: emergency fund first, then the smallest debt. Tap one to put all {fmt0(extra)} there.</p>
          <ul className="flex flex-col gap-2">
            {options.map((o) => (
              <li key={o.t}>
                <button onClick={o.go} className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left ${o.best ? 'border-reef bg-shallow/60' : 'border-line bg-white'}`}>
                  <span><span className="block font-bold">{o.t}{o.best && <span className="ml-2 text-[12px] font-normal text-reef">suggested</span>}</span><span className="num block text-[13px] text-ink-soft">{o.sub}</span></span>
                  <span aria-hidden>›</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] text-ink-soft">Or open any category in the budget and raise it yourself.</p>
        </>
      ) : (
        <>
          <p className="mb-3 text-[14px] text-ink-soft">Take money from categories that still have room. Bills and savings are left alone.</p>
          <ul className="flex flex-col gap-2">
            {trims.map(({ c, room }) => {
              const amt = Math.min(room, Math.round(-s.unassigned * 100) / 100)
              return (
                <li key={c.name} className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-2">
                  <span><span className="block font-bold">{c.name}</span><span className="num block text-[13px] text-ink-soft">{fmt0(room)} not spent yet</span></span>
                  {amt > 0 ? <button onClick={() => trim(c.name, amt)} className="min-h-[44px] rounded-lg border border-ink px-3 text-[14px] font-bold">Take {fmt0(amt)}</button> : <span className="text-reef">✓</span>}
                </li>
              )
            })}
          </ul>
          {!trims.length && <p className="text-[14px]">No category has room left. Add income, or lower a bill or saving.</p>}
        </>
      )}
    </Sheet>
  )
}

/* ---------- month end: start the next month and give the leftover a job ---------- */
const leftoverOf = (s) => Math.round((s.cats.filter((c) => !c.bill && !c.saving).reduce((a, c) => a + Math.max(0, c.left), 0) + Math.max(0, s.unassigned)) * 100) / 100
function NextMonthCard({ data, month, s, onOpen }) {
  const cur = monthKey()
  const plan = data.months[month]
  if (!plan?.categories.length || plan.carried) return null
  const next = shiftMonth(month, 1)
  const has = data.months[next]?.categories.length > 0
  const ended = month < cur
  // the leftover is only known once the month is over; in its last days, offer to plan the next one
  if (!(ended || (month === cur && daysLeft(month) <= 5 && !has))) return null
  const left = ended ? leftoverOf(s) : 0
  return (
    <button onClick={onOpen} className="mb-3 flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-reef bg-shallow/50 px-4 py-2 text-left">
      <span>
        <span className="block font-bold">{has ? `Carry ${monthLabel(month).split(' ')[0]} over` : `Start ${monthLabel(next)}`}</span>
        <span className="num block text-[13px] text-ink-soft">{left > 0 ? `${fmt0(left)} left over to give a job` : has ? 'Close this month' : 'Copy this plan to next month'}</span>
      </span>
      <span aria-hidden>›</span>
    </button>
  )
}
function NextMonthSheet({ data, setData, month, s, onDone, say }) {
  const next = shiftMonth(month, 1)
  const has = data.months[next]?.categories.length > 0
  const ended = month < monthKey()
  const left = ended ? leftoverOf(s) : 0
  const fund = { target: 15000, saved: 0, ...(data.fund || {}) }
  const debts = (data.debts || []).filter((d) => d.kind !== 'home' && d.balance > 0).sort((a, b) => a.balance - b.balance)
  const dests = [
    ...(fund.saved < fund.target ? [{ id: 'efund', t: 'Emergency fund', sub: 'Baby Step 1', cat: { name: s.cats.find((c) => c.goalId === 'efund')?.name || 'Emergency fund', kind: 'saving', goalId: 'efund' } }] : []),
    ...(debts[0] ? [{ id: 'debt', t: `Extra on ${debts[0].name}`, sub: 'Smallest debt', cat: { name: debts[0].category || debts[0].name, kind: 'bill' } }] : []),
    ...(data.goals || []).filter((g) => (g.saved || 0) < g.target).map((g) => ({ id: g.id, t: g.name, sub: 'Savings goal', cat: { name: s.cats.find((c) => c.goalId === g.id)?.name || g.name, kind: 'saving', goalId: g.id } })),
    { id: 'none', t: 'Decide later', sub: `Shows as money to give a job in ${monthLabel(next)}`, cat: null },
  ]
  const [dest, setDest] = useState(dests[0].id)
  const go = () => {
    const pick = dests.find((x) => x.id === dest)
    setData((d) => {
      const src = d.months[month]
      let plan = d.months[next]?.categories.length ? { ...d.months[next] } : {
        incomes: incomeList(src).filter((i) => !/^left over/i.test(i.source)).map((i) => ({ ...i, id: uid(), date: '' })),
        categories: src.categories.map((c) => ({ ...c })),
      }
      if (left > 0) {
        plan = { ...plan, incomes: [...incomeList(plan), { id: uid(), source: `Left over from ${monthLabel(month)}`, amount: left, date: '' }] }
        delete plan.income
        if (pick?.cat) {
          const i = plan.categories.findIndex((c) => c.name.toLowerCase() === pick.cat.name.toLowerCase())
          plan.categories = i < 0 ? [...plan.categories, { ...pick.cat, budget: left }]
            : plan.categories.map((c, j) => (j === i ? { ...c, budget: Math.round(((Number(c.budget) || 0) + left) * 100) / 100 } : c))
        }
      }
      return { ...d, months: { ...d.months, [month]: ended ? { ...src, carried: true } : src, [next]: plan } }
    })
    say(`${has ? '' : `${monthLabel(next)} is planned. `}${left > 0 ? `${fmt0(left)} carried over${pick?.cat ? ` to ${pick.cat.name}` : ''}.` : ''}`.trim())
    onDone(next)
  }
  return (
    <Sheet title={has ? `Close ${monthLabel(month)}` : `Start ${monthLabel(next)}`} onClose={() => onDone(null)}>
      {!has && <p className="mb-3 text-[14px]">Copies this month's income and categories to {monthLabel(next)}. You can change anything after.</p>}
      {left > 0 ? (
        <>
          <p className="num mb-2 text-[14px]"><b>{fmt0(left)}</b> was not spent in {monthLabel(month)}. Where should it go?</p>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Where should the leftover go</legend>
            {dests.map((x, i) => (
              <label key={x.id} className={`flex min-h-[56px] items-center gap-3 rounded-xl border px-4 py-2 ${dest === x.id ? 'border-reef bg-shallow/50' : 'border-line bg-white'}`}>
                <input type="radio" name="dest" className="h-5 w-5 accent-[#138a8a]" checked={dest === x.id} onChange={() => setDest(x.id)} />
                <span><span className="block font-bold">{x.t}{i === 0 && x.id !== 'none' && <span className="ml-2 text-[12px] font-normal text-reef">Ramsey pick</span>}</span><span className="block text-[13px] text-ink-soft">{x.sub}</span></span>
              </label>
            ))}
          </fieldset>
          <p className="mt-2 text-[12px] text-ink-soft">It is added to {monthLabel(next)} as income ("Left over from {monthLabel(month)}") and given that job.</p>
        </>
      ) : <p className="mb-2 text-[14px] text-ink-soft">{ended ? 'Nothing left over this month.' : `Once ${monthLabel(month)} ends, you can carry what's left over into ${monthLabel(next)}.`}</p>}
      <button onClick={go} className="mt-4 min-h-[48px] w-full rounded-xl bg-ink font-bold text-white">{has ? 'Carry over' : `Start ${monthLabel(next)}`}</button>
    </Sheet>
  )
}

/* ---------- budget ---------- */
function Budget({ data, month, s, updatePlan, onEdit, onOpen, onIncome, onSetAside, say }) {
  const [showPaid, setShowPaid] = useState(false)
  const prevKey = useMemo(() => {
    const keys = Object.keys(data.months).filter((k) => k < month && data.months[k].categories.length).sort()
    return keys[keys.length - 1]
  }, [data.months, month])

  if (s.plan.categories.length === 0) {
    return (
      <section className="rounded-2xl border border-line bg-white p-5">
        <h2 className="font-display text-xl font-bold">Plan {monthLabel(month)} before it starts</h2>
        <p className="mt-2 text-ink-soft">Zero-based budgeting: give every rufiyaa of income a job, so income minus the plan is 0.</p>
        <div className="mt-4 flex flex-col gap-2">
          {prevKey && (
            <button
              className="rounded-xl bg-ink px-4 py-3 font-bold text-white"
              onClick={() => { updatePlan(() => structuredClone(data.months[prevKey])); say(`Copied ${monthLabel(prevKey)}'s plan`) }}
            >
              Copy {monthLabel(prevKey)}'s plan
            </button>
          )}
          <button
            className="rounded-xl border border-line px-4 py-3 font-bold"
            onClick={() => updatePlan((p) => ({ ...p, categories: STARTER_CATEGORIES.map((c) => ({ ...c })) }))}
          >
            Start from a basic list
          </button>
        </div>
      </section>
    )
  }

  const dl = daysLeft(month)
  const urgency = (c) => (c.left < -0.005 ? -1 : c.budget > 0 && c.left <= 0.005 ? 3 : c.budget > 0 ? Math.max(0, c.left) / c.budget : 2)
  const everyday = s.cats.filter((c) => !c.bill && !c.saving).sort((x, y) => urgency(x) - urgency(y))
  const savings = s.cats.filter((c) => c.saving)
  // goals (and the emergency fund) with nothing planned this month still show here
  const allGoals = [{ ...(data.fund || { target: 15000, saved: 0 }), id: 'efund', name: 'Emergency fund' }, ...(data.goals || [])]
  const unbudgeted = allGoals.filter((g) => !savings.some((c) => c.goalId === g.id) && !(g.target > 0 && (g.saved || 0) >= g.target))
  const bills = s.cats.filter((c) => c.bill)
  const paid = bills.filter((c) => c.budget > 0 && c.left <= 0.005)
  const unpaid = bills.filter((c) => !paid.includes(c))
  return (
    <section>
      <h2 className="mb-2 flex items-baseline justify-between">
        <span className="font-display text-lg font-bold">Everyday</span>
        <span className="text-[13px] text-ink-soft">running out first</span>
      </h2>
      <ul className="flex flex-col gap-2">
        {everyday.map((c) => <Envelope key={c.name} c={c} dl={dl} onOpen={onOpen} />)}
      </ul>

      {(savings.length > 0 || unbudgeted.length > 0) && (
        <>
          <h2 className="mt-6 mb-2 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold">Savings</span>
            <span className="num text-[13px] text-ink-soft">{savings.length ? `${fmt0(s.saved)} of ${fmt0(savings.reduce((a, c) => a + (Number(c.budget) || 0), 0))} set aside this month` : ''}</span>
          </h2>
          <div className="-mt-1 mb-2"><SavingsTotal data={data} month={month} compact /></div>
          <ul className="flex flex-col gap-2">
            {savings.map((c) => <SavingRow key={c.name} c={c} month={month} goal={c.goalId === 'efund' ? { ...(data.fund || {}), name: 'Emergency fund' } : (data.goals || []).find((g) => g.id === c.goalId)} onOpen={onOpen} onSetAside={onSetAside} />)}
            {unbudgeted.map((g) => (
              <li key={g.id} className="rounded-2xl border border-dashed border-line bg-white px-4 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold">{g.name}</span>
                  <span className="num text-[13px] text-ink-soft">{fmt0(g.saved || 0)} of {fmt0(g.target || 0)} saved</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foam"><div className="h-full rounded-full bg-reef" style={{ width: `${g.target > 0 ? Math.min(100, ((g.saved || 0) / g.target) * 100) : 0}%` }} /></div>
                <button onClick={() => {
                  const amt = goalMonthly(g) ?? Math.max(0, Math.ceil((g.target - (g.saved || 0)) / 6))
                  updatePlan((p) => ({ ...p, categories: [...p.categories, { name: p.categories.some((c) => c.name === g.name) ? `${g.name} (saving)` : g.name, budget: amt, kind: 'saving', goalId: g.id }] }))
                  say(`Added ${g.name} to ${monthLabel(month)} with ${fmt0(amt)}`)
                }} className="mt-2 min-h-[44px] w-full rounded-xl bg-shallow font-bold">Save for this in {monthLabel(month)}</button>
              </li>
            ))}
          </ul>
        </>
      )}

      {bills.length > 0 && (
        <>
          <h2 className="mt-6 mb-2 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold">Bills</span>
            <span className="num text-[13px] text-ink-soft">{paid.length} of {bills.length} paid</span>
          </h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
            {unpaid.map((c) => <BillRow key={c.name} c={c} onOpen={onOpen} />)}
            {showPaid && paid.map((c) => <BillRow key={c.name} c={c} onOpen={onOpen} />)}
            {paid.length > 0 && (
              <li>
                <button onClick={() => setShowPaid(!showPaid)} className="w-full px-4 py-2.5 text-left text-[14px] text-ink-soft" aria-expanded={showPaid}>
                  {showPaid ? 'Hide paid bills' : `Show ${paid.length} paid ${paid.length === 1 ? 'bill' : 'bills'} ✓`}
                </button>
              </li>
            )}
          </ul>
        </>
      )}

      <button onClick={() => onEdit('')} className="mt-3 w-full rounded-2xl border border-dashed border-line py-3 text-ink-soft">
        Add a category
      </button>
      <dl className="num mt-6 grid grid-cols-3 gap-2 text-center text-[13px]">
        <button onClick={onIncome} className="rounded-xl bg-white/60 py-2" aria-label="See and add income">
          <dt className="text-ink-soft">Income ›</dt>
          <dd className="font-bold">{fmt0(s.income)}</dd>
        </button>
        <Stat label="Planned" value={s.budgeted} />
        <Stat label="Spent" value={s.spent} />
      </dl>
    </section>
  )
}
function Envelope({ c, dl, onOpen }) {
  const share = c.budget > 0 ? Math.max(0, c.left) / c.budget : 0
  const over = c.left < -0.005
  const done = !over && c.budget > 0 && Math.abs(c.left) < 0.005
  const low = !over && !done && c.budget > 0 && share < 0.15
  const perDay = dl > 0 && c.left > 0 ? c.left / dl : null
  return (
    <li>
      <button
        onClick={() => onOpen(c.name)}
        style={{ '--level': `${Math.round(share * 100)}%` }}
        className={`tank ${over ? 'over' : low ? 'low' : ''} flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{c.name}{c.unplanned && <span className="ml-2 text-xs font-normal text-coral">not in plan</span>}</span>
          <span className="num block text-[13px] text-ink-soft">
            {over ? `${fmt0(c.spent)} spent of ${fmt0(c.budget)}` : `of ${fmt0(c.budget)}`}{perDay ? ` · about ${fmt0(perDay)} a day` : ''}
          </span>
        </span>
        {done ? (
          <span className="text-right text-[14px] font-bold text-ink-soft">Done ✓</span>
        ) : (
          <span className={`num text-right font-display text-lg font-bold ${over ? 'text-coral' : low ? 'text-[#9a6a00]' : ''}`}>
            {fmt0(Math.abs(c.left))}
            <span className={`block text-[12px] font-normal ${over ? 'text-coral' : 'text-ink-soft'}`}>{over ? 'over' : 'left'}</span>
          </span>
        )}
      </button>
    </li>
  )
}

function BillRow({ c, onOpen }) {
  const over = c.left < -0.005
  const isPaid = c.budget > 0 && !over && c.left <= 0.005
  const partly = !isPaid && c.spent > 0
  return (
    <li>
      <button onClick={() => onOpen(c.name)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[13px] ${isPaid || over ? 'border-reef bg-reef text-white' : 'border-line'}`}>
          {isPaid || over ? '✓' : ''}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${isPaid ? 'text-ink-soft' : 'font-bold'}`}>{c.name}</span>
          {partly && <span className="num block text-[12px] text-ink-soft">{fmt0(c.spent)} paid so far</span>}
        </span>
        <span className={`num text-right text-[14px] ${over ? 'font-bold text-coral' : isPaid ? 'text-ink-soft' : 'font-bold'}`}>
          {over ? `${fmt0(-c.left)} over` : isPaid ? `${fmt0(c.budget)} paid` : `${fmt0(c.left)} due`}
        </span>
      </button>
    </li>
  )
}

function SavingRow({ c, goal, month, onOpen, onSetAside }) {
  const left = Math.max(0, c.budget - c.spent)
  // money taken back out of the fund this month, so "set aside" doesn't look like a duplicate
  const takenOut = (goal?.history || []).filter((h) => h.amount < 0 && h.date.startsWith(month)).reduce((a, h) => a - h.amount, 0)
  const pct = goal && goal.target > 0 ? Math.min(100, ((goal.saved || 0) / goal.target) * 100) : 0
  return (
    <li className="rounded-2xl border border-line bg-white px-4 py-3">
      <button onClick={() => onOpen(c.name)} className="flex w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{c.name}</span>
          <span className="num block text-[13px] text-ink-soft">
            {goal ? `${fmt0(Math.max(0, goal.saved || 0))} of ${fmt0(goal.target || 0)} in the fund now` : 'Not linked to a goal'}
          </span>
          {takenOut > 0 && (
            <span className="num block text-[13px] text-[#9a6a00]">{fmt0(c.spent)} set aside this month, {fmt0(takenOut)} taken out again. Keep both: they are separate steps.</span>
          )}
        </span>
        <span className="num text-right font-display text-lg font-bold">
          {left > 0 ? fmt0(left) : '✓'}
          <span className="block text-[12px] font-normal text-ink-soft">{left > 0 ? 'to set aside' : 'set aside'}</span>
        </span>
      </button>
      {goal && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foam"><div className="h-full rounded-full bg-reef" style={{ width: `${pct}%` }} /></div>}
      {left > 0 && c.goalId && (
        <button onClick={() => onSetAside(c, left)} className="mt-2 min-h-[44px] w-full rounded-xl bg-shallow font-bold text-ink">
          Set aside {fmt0(left)}
        </button>
      )}
    </li>
  )
}

const Stat = ({ label, value }) => (
  <div className="rounded-xl bg-white/60 py-2">
    <dt className="text-ink-soft">{label}</dt>
    <dd className="font-bold">{fmt0(value)}</dd>
  </div>
)

/* ---------- edit / move money ---------- */
function EditSheet({ name, month, s, updatePlan, setData, onClose, say }) {
  const isNew = name === ''
  const cat = s.cats.find((c) => c.name === name) || { name: '', budget: 0, spent: 0, left: 0 }
  const [n, setN] = useState(cat.name)
  const [b, setB] = useState(String(cat.budget || ''))
  const [bill, setBill] = useState(isNew ? false : !!cat.bill)
  const [subs, setSubs] = useState(() => (cat.subs || []).map((x) => ({ name: x.name, budget: x.budget ? String(x.budget) : '' })))
  // Sub-category rows: pick how many (1–5, or add more), then type the names.
  const blank = { name: '', budget: '' }
  const setCount = (k) => {
    if (k >= subs.length) return setSubs([...subs, ...Array.from({ length: k - subs.length }, () => ({ ...blank }))])
    const dropped = subs.slice(k).filter((x) => x.name.trim())
    if (dropped.length && !confirm(`Remove ${dropped.map((x) => x.name).join(', ')}?`)) return
    setSubs(subs.slice(0, k))
  }
  // Clean list for saving: empty rows dropped, "Fish, Vegetables" in one box becomes two, duplicates merged.
  const withPending = (list) => {
    const out = []
    for (const x of list) {
      const names = x.name.split(/[,\n]/).map((y) => y.trim()).filter(Boolean)
      names.forEach((nm, k) => {
        if (!out.some((y) => y.name.toLowerCase() === nm.toLowerCase())) out.push({ name: nm, budget: k === 0 ? x.budget : '' })
      })
    }
    return out
  }
  const [moveAmt, setMoveAmt] = useState(cat.left < 0 ? String(Math.round(-cat.left * 100) / 100) : '')
  const others = s.plan.categories.filter((c) => c.name !== name)
  const [from, setFrom] = useState(() => {
    const best = s.cats.filter((c) => c.name !== name && c.left > 0).sort((a, z) => z.left - a.left)[0]
    return best?.name || ''
  })

  const available = s.cats.find((c) => c.name === from)?.left ?? 0

  const save = () => {
    const budget = Number(b) || 0
    const newName = n.trim()
    if (!newName) return say('Give the category a name')
    const clash = s.plan.categories.find((c) => c.name !== name && c.name.toLowerCase() === newName.toLowerCase())
    if (clash) return say(`${clash.name} already exists – pick another name or move money into it`)
    updatePlan((p) => {
      const i = p.categories.findIndex((c) => c.name === name)
      const kind = p.categories[i]?.kind === 'saving' ? 'saving' : bill ? 'bill' : 'everyday'
      const cleanSubs = withPending(subs).filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), ...(Number(x.budget) ? { budget: Number(x.budget) } : {}) }))
      if (i >= 0) p.categories[i] = { ...p.categories[i], name: newName, budget, kind, subs: cleanSubs }
      else p.categories.push({ name: newName, budget, kind, subs: cleanSubs })
      return p
    })
    if (!isNew && newName !== name) {
      setData((d) => ({ ...d, transactions: d.transactions.map((t) => (t.category === name && t.date.startsWith(month) ? { ...t, category: newName } : t)) }))
    }
    say(isNew ? `Added ${newName}` : 'Saved')
    onClose()
  }
  const remove = () => {
    updatePlan((p) => ({ ...p, categories: p.categories.filter((c) => c.name !== name) }))
    say(`Removed ${name} from this month's plan`)
    onClose()
  }
  const move = () => {
    const amt = Math.round(Number(moveAmt) * 100) / 100
    if (!amt || amt < 0 || !from) return say('Enter an amount to move')
    if (amt > available + 0.004) return say(`${from} only has ${fmt(Math.max(0, available))} left to move`)
    updatePlan((p) => {
      p.categories = p.categories.map((c) =>
        c.name === from ? { ...c, budget: Math.round((c.budget - amt) * 100) / 100 }
          : c.name === name ? { ...c, budget: Math.round((c.budget + amt) * 100) / 100 } : c)
      if (!p.categories.find((c) => c.name === name)) p.categories.push({ name, budget: amt })
      return p
    })
    say(`Moved ${fmt(amt)} from ${from} to ${name}`)
    onClose()
  }

  return (
    <Sheet title={isNew ? 'New category' : name} onClose={onClose}>
      <Field label="Name"><input maxLength={80} className="input" value={n} onChange={(e) => setN(e.target.value)} /></Field>
      <Field label="Budget for the month (MVR)">
        <input maxLength={14} className="input num" inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} />
      </Field>
      <label className="mb-3 flex items-center gap-3 rounded-xl bg-foam px-3 py-2.5">
        <input type="checkbox" className="h-5 w-5 accent-[#138a8a]" checked={bill} onChange={(e) => setBill(e.target.checked)} />
        <span>
          <span className="block font-bold">This is a bill</span>
          <span className="block text-[13px] text-ink-soft">Paid once a month, like rent or a loan. Bills aren't counted in “safe to spend today”.</span>
        </span>
      </label>
      <div className="mb-3 rounded-xl border border-line p-3">
        <p className="font-bold">Sub-categories <span className="font-normal text-ink-soft">(optional)</span></p>
        <p className="text-[13px] text-ink-soft">Track what's inside this envelope, e.g. Groceries › Fish, Vegetables. Targets are a guide; the envelope budget above is what counts.</p>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[13px] text-ink-soft">How many?</span>
          <div className="flex gap-1" role="group" aria-label="Number of sub-categories">
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <button key={k} aria-pressed={subs.length === k} onClick={() => setCount(k)}
                className={`h-9 w-9 rounded-full border text-[14px] font-bold ${subs.length === k ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>{k}</button>
            ))}
          </div>
        </div>
        {subs.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {subs.map((x, i) => (
              <li key={i} className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2">
                <input maxLength={80} className="input" value={x.name} placeholder={`Sub-category ${i + 1}`} aria-label={`Sub-category ${i + 1} name`}
                  onChange={(e) => setSubs(subs.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
                <input maxLength={14} className="input num" inputMode="decimal" placeholder="Target" value={x.budget} aria-label={`Target for sub-category ${i + 1}`}
                  onChange={(e) => setSubs(subs.map((y, j) => (j === i ? { ...y, budget: e.target.value } : y)))} />
                <button className="h-8 w-8 rounded-full text-ink-soft" aria-label={`Remove sub-category ${i + 1}`} onClick={() => setSubs(subs.filter((_, j) => j !== i))}>✕</button>
              </li>
            ))}
          </ul>
        )}
        <button onClick={() => setSubs([...subs, { ...blank }])} className="mt-2 text-[14px] font-bold text-reef">+ Add another sub-category</button>
        {subs.some((x) => Number(x.budget)) && (
          <p className="num mt-2 text-[12px] text-ink-soft">
            Targets add up to {fmt0(subs.reduce((a, x) => a + (Number(x.budget) || 0), 0))} of the {fmt0(Number(b) || 0)} budget.
          </p>
        )}
      </div>
      <button onClick={save} className="mt-2 w-full rounded-xl bg-ink py-3 font-bold text-white">{isNew ? 'Add category' : 'Save'}</button>

      {!isNew && others.length > 0 && (
        <div className="mt-6 rounded-xl bg-foam p-3">
          <p className="font-bold">Move money into {name}</p>
          <p className="text-[13px] text-ink-soft">Ramsey rule: when an envelope is empty, take from another one. Your total plan stays the same.</p>
          <div className="mt-2 flex gap-2">
            <select className="input flex-1" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Take from">
              {others.map((c) => {
                const left = s.cats.find((x) => x.name === c.name)?.left ?? 0
                return <option key={c.name} value={c.name}>{c.name} ({fmt0(left)} left)</option>
              })}
            </select>
            <input maxLength={14} className="input num w-28" inputMode="decimal" placeholder="Amount" value={moveAmt} onChange={(e) => setMoveAmt(e.target.value)} />
          </div>
          {from && <p className="num mt-1 text-[12px] text-ink-soft">You can move up to {fmt(Math.max(0, available))} from {from}.</p>}
          <button onClick={move} disabled={available <= 0} className="mt-2 w-full rounded-xl border border-ink py-2.5 font-bold disabled:opacity-40">Move money</button>
        </div>
      )}
      {!isNew && <button onClick={remove} className="mt-4 w-full py-2 text-coral">Remove from this month</button>}
    </Sheet>
  )
}

/* ---------- add expense ---------- */
function AddSheet({ data, setData, updatePlan, month, onClose, say, initialText = '' }) {
  const plan = data.months[month] || { categories: [] }
  const catNames = plan.categories.map((c) => c.name)
  const subsOf = (name) => (plan.categories.find((c) => c.name === name)?.subs || []).map((x) => x.name)
  const [mode, setMode] = useState('sms')
  const [text, setText] = useState('')
  const recent = useMemo(() => {
    const counts = {}
    const since = shiftMonth(month, -1)
    data.transactions.forEach((t) => { if (t.date >= since && catNames.includes(t.category)) counts[t.category] = (counts[t.category] || 0) + 1 })
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([c]) => c)
    return [...top, ...catNames.filter((c) => !top.includes(c))].slice(0, 6)
  }, [data.transactions, month])
  const [lines, setLines] = useState([])
  const [warn, setWarn] = useState('')
  const [manual, setManual] = useState({ amount: '', category: '', parts: [], merchant: '', date: today() })

  const guess = (merchant) => {
    const m = merchant.toLowerCase()
    const last = [...data.transactions].reverse().find((t) => (t.merchant || '').toLowerCase() === m)
    const category = data.merchantMap?.[m] || (last && catNames.includes(last.category) ? last.category : '')
    const sub = last && last.category === category && subsOf(category).includes(last.sub) ? last.sub : ''
    return { category, sub }
  }

  const read = (t) => {
    setText(t)
    const { found, otp } = parseSms(t)
    const known = new Set(data.transactions.map((x) => `${x.ref}|${x.amount}`))
    setLines(found.map((f) => {
      const foreign = f.currency !== 'MVR'
      const rate = FX_TO_MVR[f.currency]
      const amount = foreign ? (rate ? Math.round(f.amount * rate * 100) / 100 : 0) : f.amount
      return {
        ...f,
        key: uid(),
        original: foreign ? `${f.currency} ${fmt(f.amount)}` : '',
        rate: foreign ? rate || null : null,
        amount,
        ...(({ category, sub }) => ({ category, parts: sub ? [{ name: sub, amount }] : [] }))(guess(f.merchant)),
        dup: f.ref && (known.has(`${f.ref}|${amount}`) || (foreign && data.transactions.some((x) => x.ref === f.ref))),
      }
    }))
    setWarn(otp && !found.length ? 'That looks like a one-time password, not a payment. Only paste messages that say "was processed" – and never share OTPs.' : '')
  }
  useEffect(() => { if (initialText) read(initialText) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // If the phone has already allowed clipboard reading, pick up a copied bank SMS by itself.
  useEffect(() => {
    if (initialText || !navigator.permissions?.query || !navigator.clipboard?.readText) return
    navigator.permissions.query({ name: 'clipboard-read' }).then((p) => {
      if (p.state !== 'granted') return
      navigator.clipboard.readText().then((t) => { if (/was processed/i.test(t)) read(t) }).catch(() => {})
    }).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Shops you use most (last 2 months): one tap fills shop, category and the usual amount.
  const usual = useMemo(() => {
    const since = shiftMonth(month, -1)
    const by = {}
    for (const t of data.transactions) {
      if (t.date < since || !t.merchant || /^(entered (manually|by hand)|set aside|loan payment)$/i.test(t.merchant) || t.goalId || t.debtId) continue
      const k = t.merchant
      by[k] ||= { merchant: k, n: 0, last: t }
      by[k].n++
      if (t.date >= by[k].last.date) by[k].last = t
    }
    return Object.values(by).filter((x) => catNames.includes(x.last.category)).sort((a, b) => b.n - a.n).slice(0, 8)
  }, [data.transactions, month]) // eslint-disable-line react-hooks/exhaustive-deps

  const pasteClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText()
      if (!t.trim()) return say('Your clipboard is empty – copy the bank SMS first')
      read(t)
    } catch {
      say('Clipboard blocked – long-press the box and choose Paste')
    }
  }

  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const split = (key) =>
    setLines((ls) => {
      const i = ls.findIndex((l) => l.key === key)
      const half = Math.round((ls[i].amount / 2) * 100) / 100
      const a = { ...ls[i], amount: half, split: true }
      const b = { ...ls[i], key: uid(), amount: Math.round((ls[i].amount - half) * 100) / 100, category: '', parts: [], split: true }
      return [...ls.slice(0, i), a, b, ...ls.slice(i + 1)]
    })

  // One expense, or one per sub-category when it is split across several.
  const expand = (base, parts, total) =>
    parts.length > 1
      ? parts.map((x) => ({ ...base, id: uid(), sub: x.name, amount: Number(x.amount) || 0, note: [base.note, `Split bill (${fmt(total)} total)`].filter(Boolean).join(' · ') }))
      : [{ ...base, id: uid(), amount: total, ...(parts[0] ? { sub: parts[0].name } : {}) }]
  const partsOk = (parts, total) => parts.length < 2 || Math.abs(parts.reduce((a, x) => a + (Number(x.amount) || 0), 0) - total) < 0.01

  const saveSms = () => {
    const keep = lines.filter((l) => !l.dup && l.category && l.amount > 0)
    if (!keep.length) return
    const bad = keep.find((l) => !partsOk(l.parts || [], l.amount))
    if (bad) return say(`${bad.merchant}: the sub-category amounts must add up to ${fmt(bad.amount)}`)
    setData((d) => {
      const map = { ...(d.merchantMap || {}) }
      keep.forEach((l) => { map[l.merchant.toLowerCase()] = l.category })
      return {
        ...d,
        merchantMap: map,
        transactions: [
          ...d.transactions,
          ...keep.flatMap((l) => expand({ date: l.date, category: l.category, merchant: l.merchant, ref: l.ref, note: [l.original, l.split && 'Split bill'].filter(Boolean).join(' · ') }, l.parts || [], l.amount)),
        ],
      }
    })
    say(`Logged ${keep.length} ${keep.length === 1 ? 'expense' : 'expenses'}`)
    onClose()
  }
  const saveManual = () => {
    const amount = parseManual(String(manual.amount))
    if (!amount) return say('Enter the amount')
    if (!manual.category) return say('Pick a category')
    if (!partsOk(manual.parts, amount)) return say(`The sub-category amounts must add up to ${fmt(amount)}`)
    setData((d) => ({ ...d, transactions: [...d.transactions, ...expand({ date: manual.date, category: manual.category, merchant: manual.merchant.trim(), ref: null, note: 'Entered by hand' }, manual.parts, amount)] }))
    say(`Logged ${fmt(amount)} to ${manual.category}${manual.parts.length ? ` › ${manual.parts.map((x) => x.name).join(', ')}` : ''}`)
    onClose()
  }

  const ready = lines.filter((l) => !l.dup && l.category).length
  return (
    <Sheet title={mode === 'income' ? 'Add income' : 'Add expense'} onClose={onClose}>
      <div className="mb-3 grid grid-cols-3 rounded-xl bg-foam p-1 text-sm">
        {[['sms', 'Bank SMS'], ['manual', 'Type it in'], ['income', 'Income']].map(([id, label]) => (
          <button key={id} onClick={() => setMode(id)} className={`rounded-lg py-2 ${mode === id ? 'bg-white font-bold shadow-sm' : 'text-ink-soft'}`}>{label}</button>
        ))}
      </div>

      {mode === 'sms' ? (
        <>
          <button onClick={pasteClipboard} className="mb-2 w-full rounded-xl bg-ink py-3 font-bold text-white">Paste bank SMS</button>
          <textarea maxLength={4000}
            className="input min-h-24"
            placeholder="…or paste here. One or more “Transaction from … was processed” messages"
            value={text}
            onChange={(e) => read(e.target.value)}
          />
          {warn && <p className="mt-2 text-sm text-coral">{warn}</p>}
          {text && !lines.length && !warn && <p className="mt-2 text-sm text-ink-soft">No payment found. Check the message says “was processed”, or use Type it in.</p>}
          <ul className="mt-3 flex flex-col gap-2">
            {lines.map((l) => (
              <li key={l.key} className={`rounded-xl border p-3 ${l.dup ? 'border-line opacity-60' : 'border-line'}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-bold">{l.merchant}</span>
                  <input maxLength={14}
                    aria-label="Amount"
                    className="num w-24 rounded-md border border-line px-2 py-1 text-right"
                    inputMode="decimal"
                    value={l.amount}
                    onChange={(e) => setLine(l.key, { amount: Number(e.target.value) || 0 })}
                  />
                </div>
                <p className="text-[12px] text-ink-soft">{l.date} {l.time}</p>
                {l.original && (
                  <p className="mt-1 rounded-md bg-[#fbe7bd] px-2 py-1 text-[12px]">
                    Charged {l.original}. {l.rate ? `Estimated at ${l.rate} MVR each` : 'No rate known – type the MVR amount'}; check your statement and correct the amount if needed.
                  </p>
                )}
                {l.dup ? (
                  <p className="mt-1 text-sm text-ink-soft">Already logged – it will be skipped.</p>
                ) : (
                  <div className="mt-2">
                    <CategoryChips value={l.category} onChange={(v) => setLine(l.key, { category: v, parts: [] })} recent={recent} all={catNames} />
                    <SubSplit subs={subsOf(l.category)} total={l.amount} value={l.parts || []} onChange={(v) => setLine(l.key, { parts: v })} />
                    <button onClick={() => split(l.key)} className="mt-2 text-[13px] font-bold text-reef">Split this bill across categories</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {lines.length > 0 && (
            <button disabled={!ready} onClick={saveSms} className="mt-4 w-full rounded-xl bg-ink py-3 font-bold text-white disabled:opacity-40">
              {ready ? `Log ${ready} ${ready === 1 ? 'expense' : 'expenses'}` : 'Choose a category to log'}
            </button>
          )}
          {!catNames.length && <p className="mt-3 text-sm text-coral">Plan this month first so there are categories to choose.</p>}
        </>
      ) : mode === 'income' ? (
        <IncomeEditor s={monthSummary(data, month)} month={month} updatePlan={updatePlan} say={say} />
      ) : (
        <>
          {usual.length > 0 && (
            <div className="mb-3">
              <span className="mb-1 block text-[13px] text-ink-soft">Your usual shops</span>
              <div className="flex flex-wrap gap-2">
                {usual.map((u) => (
                  <button key={u.merchant} onClick={() => setManual({ ...manual, merchant: u.merchant, category: u.last.category, parts: [], amount: manual.amount || String(u.last.amount) })}
                    aria-pressed={manual.merchant === u.merchant}
                    className={`min-h-[40px] max-w-full truncate rounded-full border px-3 text-[14px] ${manual.merchant === u.merchant ? 'border-ink bg-ink font-bold text-white' : 'border-line bg-white'}`}>
                    {u.merchant.length > 22 ? u.merchant.slice(0, 21) + '…' : u.merchant}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Field label="Amount (MVR)"><input maxLength={14} className="input num" inputMode="decimal" value={manual.amount} onChange={(e) => setManual({ ...manual, amount: e.target.value })} /></Field>
          <div className="mb-3">
            <span className="mb-1 block text-[13px] text-ink-soft">Category</span>
            <CategoryChips value={manual.category} onChange={(v) => setManual({ ...manual, category: v, parts: [] })} recent={recent} all={catNames} />
            <SubSplit subs={subsOf(manual.category)} total={parseManual(String(manual.amount)) || 0} value={manual.parts} onChange={(v) => setManual({ ...manual, parts: v })} />
          </div>
          <Field label="Where (optional)"><input maxLength={80} className="input" value={manual.merchant} onChange={(e) => setManual({ ...manual, merchant: e.target.value })} /></Field>
          <Field label="Date"><input type="date" className="input" value={manual.date} onChange={(e) => setManual({ ...manual, date: e.target.value })} /></Field>
          <button onClick={saveManual} className="mt-2 w-full rounded-xl bg-ink py-3 font-bold text-white">Log expense</button>
        </>
      )}
    </Sheet>
  )
}

/* ---------- category chips: most-used first, the rest behind "More" ---------- */
function CategoryChips({ value, onChange, recent, all }) {
  const [more, setMore] = useState(false)
  const shown = value && !recent.includes(value) ? [...recent, value] : recent
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
        {shown.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={value === c}
            onClick={() => onChange(c)}
            className={`rounded-full border px-3 py-1.5 text-[14px] ${value === c ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}
          >
            {c}
          </button>
        ))}
        {all.length > shown.length && (
          <button onClick={() => setMore(!more)} className="rounded-full border border-dashed border-line px-3 py-1.5 text-[14px] text-ink-soft" aria-expanded={more}>
            {more ? 'Less' : 'More…'}
          </button>
        )}
      </div>
      {more && (
        <select className="input mt-2" value={value} onChange={(e) => { onChange(e.target.value); setMore(false) }} aria-label="All categories">
          <option value="">Choose category…</option>
          {all.map((c) => <option key={c}>{c}</option>)}
        </select>
      )}
    </div>
  )
}

/* ---------- sub-categories: pick one, or several to split the amount ---------- */
function SubSplit({ subs, total, value, onChange }) {
  if (!subs.length) return null
  const even = (names) => {
    const each = names.length ? Math.floor((total / names.length) * 100) / 100 : 0
    return names.map((name, i) => ({ name, amount: i === names.length - 1 ? Math.round((total - each * (names.length - 1)) * 100) / 100 : each }))
  }
  const names = value.map((x) => x.name)
  const toggle = (nm) => {
    const next = names.includes(nm) ? names.filter((x) => x !== nm) : [...names, nm]
    onChange(even(next))
  }
  const setAmt = (nm, v) => onChange(value.map((x) => (x.name === nm ? { ...x, amount: v } : x)))
  const sum = value.reduce((a, x) => a + (Number(x.amount) || 0), 0)
  const diff = Math.round((total - sum) * 100) / 100
  return (
    <div className="mt-2 border-l-2 border-shallow pl-2">
      {value.length < 2 && <p className="mb-1 text-[12px] text-ink-soft">Sub-category (optional) – tap 2 or more to split the amount</p>}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sub-categories">
        {subs.map((x) => (
          <button key={x} aria-pressed={names.includes(x)} onClick={() => toggle(x)}
            className={`rounded-full border px-2.5 py-1 text-[13px] ${names.includes(x) ? 'border-reef bg-reef text-white' : 'border-line bg-white'}`}>{x}</button>
        ))}
      </div>
      {value.length > 1 && (
        <div className="mt-2 flex flex-col gap-1.5">
          <p className="text-[12px] text-ink-soft">Split between {value.length} sub-categories:</p>
          {value.map((x) => (
            <label key={x.name} className="flex items-center gap-2 text-[14px]">
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              <input maxLength={14} className="num w-24 rounded-md border border-line px-2 py-1 text-right" inputMode="decimal" value={x.amount}
                aria-label={`Amount for ${x.name}`} onChange={(e) => setAmt(x.name, e.target.value)} />
            </label>
          ))}
          <p className={`num text-[12px] ${Math.abs(diff) < 0.01 ? 'text-reef' : 'text-coral'}`}>
            {Math.abs(diff) < 0.01 ? `Adds up to ${fmt(total)} ✓` : diff > 0 ? `${fmt(diff)} still to assign` : `${fmt(-diff)} too much`}
          </p>
        </div>
      )}
    </div>
  )
}

/* ---------- one transaction (tap to recategorise or delete) ---------- */
function TxRow({ t, open, onToggle, cats, setData, say, showCategory = true, showDate = false, dot }) {
  const manual = !t.merchant || /^entered manually$/i.test(t.merchant)
  const title = manual ? (t.note || t.sub || t.category) : t.merchant
  const sub = [
    showDate && new Date(t.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
    showCategory ? (t.sub ? `${t.category} › ${t.sub}` : t.category) : t.sub,
    t.note && !manual ? t.note : '',
  ].filter(Boolean).join(' · ')
  return (
    <li className="px-4 py-2.5">
      <button className="flex min-h-[44px] w-full items-center gap-3 text-left" onClick={onToggle} aria-expanded={open}>
        {dot && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{title}</span>
          {sub && <span className="block text-[12px] text-ink-soft">{sub}</span>}
        </span>
        <span className="num font-bold">{fmt(t.amount)}</span>
      </button>
      {open && (
        <div className="mt-2 flex gap-2">
          <select
            className="input flex-1"
            aria-label="Change category"
            value={t.category}
            onChange={(e) => { const v = e.target.value; setData((d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === t.id ? { ...x, category: v, sub: undefined } : x)) })); say(`Moved to ${v}`) }}
          >
            {[...new Set([t.category, ...cats.map((c) => c.name)])].map((c) => <option key={c}>{c}</option>)}
          </select>
          {(cats.find((c) => c.name === t.category)?.subs || []).length > 0 && (
            <select
              className="input w-32"
              aria-label="Sub-category"
              value={t.sub || ''}
              onChange={(e) => { const v = e.target.value || undefined; setData((d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === t.id ? { ...x, sub: v } : x)) })) }}
            >
              <option value="">No sub</option>
              {cats.find((c) => c.name === t.category).subs.map((x) => <option key={x.name}>{x.name}</option>)}
            </select>
          )}
          <button
            className="rounded-lg border border-coral px-3 text-sm text-coral"
            onClick={() => {
              // Loans and goals linked to this entry are put back automatically. If money from
              // a "Set aside" was already taken out of its fund, deleting it would push the fund
              // below zero, so the fund is balanced back to 0 instead (and Undo restores everything).
              const snap = setData.peek()
              const plan = snap.months[t.date.slice(0, 7)]
              const goalId = t.goalId || plan?.categories.find((c) => c.kind === 'saving' && c.name === t.category)?.goalId
              const g = !goalId ? null : goalId === 'efund' ? { ...(snap.fund || {}), name: 'Emergency fund' } : (snap.goals || []).find((x) => x.id === goalId)
              const short = g ? Math.round((t.amount - Math.max(0, g.saved || 0)) * 100) / 100 : 0
              const fundName = g?.name || 'the fund'
              if (short > 0.004 && !window.confirm(`${fmt0(short)} of this was already taken out of ${fundName}.\n\nThe "Set aside" and the "Taken out" are two separate steps, not a duplicate. Deleting the set-aside will not bring that money back; ${fundName} will show 0.\n\nDelete anyway?`)) return
              setData((d) => {
                const out = { ...d, transactions: d.transactions.filter((x) => x.id !== t.id) }
                return short > 0.004 ? moveGoal(out, goalId, short, 'Balanced: set-aside deleted after money was taken out') : out
              })
              say(short > 0.004 ? `Deleted. ${fmt0(short)} of it had already been taken out of ${fundName}, so it now shows 0.` : `Deleted ${fmt(t.amount)}`, { label: 'Undo', fn: () => snap && setData(snap) })
            }}
          >
            Delete
          </button>
        </div>
      )}
    </li>
  )
}

/* ---------- category details ---------- */
function CategorySheet({ name, month, s, setData, say, onClose, onEdit }) {
  const [open, setOpen] = useState(null)
  const cat = s.cats.find((c) => c.name === name) || { name, budget: 0, spent: 0, left: 0 }
  const txs = useMemo(
    () => s.txs.filter((t) => t.category === name).sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount),
    [s.txs, name],
  )
  const dl = daysLeft(month)
  const over = cat.left < -0.005
  const usedPct = cat.budget > 0 ? Math.min(100, (cat.spent / cat.budget) * 100) : cat.spent > 0 ? 100 : 0
  const biggest = txs.reduce((m, t) => (t.amount > (m?.amount ?? 0) ? t : m), null)
  const shops = useMemo(() => {
    const g = {}
    txs.forEach((t) => { const k = t.merchant || t.note || 'Other'; g[k] = (g[k] || 0) + t.amount })
    return Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 3)
  }, [txs])

  return (
    <Sheet title={name} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-foam py-2"><p className="text-[12px] text-ink-soft">Budget</p><p className="num font-bold">{fmt0(cat.budget)}</p></div>
        <div className="rounded-xl bg-foam py-2"><p className="text-[12px] text-ink-soft">Spent</p><p className="num font-bold">{fmt0(cat.spent)}</p></div>
        <div className={`rounded-xl py-2 ${over ? 'bg-[#fbdcd6]' : 'bg-shallow'}`}>
          <p className="text-[12px] text-ink-soft">{over ? 'Over' : 'Left'}</p>
          <p className={`num font-bold ${over ? 'text-coral' : ''}`}>{fmt(Math.abs(cat.left))}</p>
        </div>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-foam">
        <div className={`h-full rounded-full ${over ? 'bg-coral' : 'bg-reef'}`} style={{ width: `${usedPct}%` }} />
      </div>
      <p className="num mt-2 text-[13px] text-ink-soft">
        {txs.length} {txs.length === 1 ? 'payment' : 'payments'}
        {cat.budget > 0 && ` · ${Math.round((cat.spent / cat.budget) * 100)}% of budget used`}
        {dl > 0 && cat.left > 0 && ` · ${fmt0(cat.left / dl)}/day for ${dl} ${dl === 1 ? 'day' : 'days'}`}
      </p>

      {(cat.subs?.length > 0 || Object.keys(cat.subSpent || {}).some((k) => k)) && (
        <div className="mt-4">
          <p className="mb-1 text-[13px] text-ink-soft">By sub-category</p>
          <ul className="flex flex-col gap-2">
            {[...(cat.subs || []).map((x) => x.name), ...Object.keys(cat.subSpent || {}).filter((k) => k && !(cat.subs || []).some((x) => x.name === k)), '']
              .filter((k, i, arr) => arr.indexOf(k) === i)
              .filter((k) => k || (cat.subSpent || {})['']) // show "Not split" only if it has spending
              .map((k) => {
                const spent = (cat.subSpent || {})[k] || 0
                const target = Number((cat.subs || []).find((x) => x.name === k)?.budget) || 0
                const pct = target > 0 ? Math.min(100, (spent / target) * 100) : 0
                return (
                  <li key={k || '_none'}>
                    <div className="flex items-baseline justify-between gap-2 text-[14px]">
                      <span className={k ? 'font-bold' : 'text-ink-soft'}>{k || 'Not split'}</span>
                      <span className="num">
                        <b>{fmt(spent)}</b>
                        {target > 0 && <span className={`text-ink-soft ${spent > target ? 'text-coral' : ''}`}> of {fmt0(target)}</span>}
                      </span>
                    </div>
                    {target > 0 && (
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foam">
                        <div className={`h-full rounded-full ${spent > target ? 'bg-coral' : 'bg-reef'}`} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </li>
                )
              })}
          </ul>
        </div>
      )}

      {shops.length > 1 && (
        <div className="mt-4">
          <p className="mb-1 text-[13px] text-ink-soft">Where it went</p>
          <ul className="flex flex-col gap-1">
            {shops.map(([shop, amt]) => (
              <li key={shop} className="flex items-center gap-2 text-[14px]">
                <span className="min-w-0 flex-1 truncate">{shop}</span>
                <span className="num font-bold">{fmt(amt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 mb-1 text-[13px] text-ink-soft">
        All payments{biggest && txs.length > 1 ? ` · biggest ${fmt(biggest.amount)}` : ''}
      </p>
      {txs.length ? (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {txs.map((t) => (
            <TxRow key={t.id} t={t} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)}
              cats={s.plan.categories} setData={setData} say={say} showCategory={false} showDate />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-foam p-3 text-ink-soft">Nothing spent here in {monthLabel(month)} yet.</p>
      )}

      <button onClick={onEdit} className="mt-4 w-full rounded-xl border border-ink py-3 font-bold">Edit budget or move money</button>
    </Sheet>
  )
}

/* ---------- activity ---------- */
function Activity({ s, setData, cats, say }) {
  const [open, setOpen] = useState(null)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const kindOf = useMemo(() => Object.fromEntries(s.cats.map((c) => [c.name, c.saving ? 'saving' : c.bill ? 'bill' : 'everyday'])), [s.cats])
  const byDay = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const g = {}
    ;[...s.txs]
      .filter((t) => kind === 'all' || (kindOf[t.category] || 'everyday') === kind)
      .filter((t) => !needle || [t.merchant, t.category, t.sub, t.note, String(t.amount)].some((x) => x && String(x).toLowerCase().includes(needle)))
      .sort((a, b) => b.date.localeCompare(a.date))
      .forEach((t) => (g[t.date] ||= []).push(t))
    return Object.entries(g)
  }, [s.txs, q, kind, kindOf])
  if (!s.txs.length) return <p className="rounded-2xl bg-white p-5 text-ink-soft">Nothing logged this month yet. Tap + and paste a bank SMS.</p>
  const chips = [['all', 'All'], ['everyday', 'Everyday'], ['bill', 'Bills'], ['saving', 'Savings']]
  return (
    <section className="flex flex-col gap-4">
      <div>
        <input maxLength={80} className="input w-full" type="search" placeholder="Search shop, category or amount" aria-label="Search activity" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 flex gap-2 overflow-x-auto" role="group" aria-label="Filter">
          {chips.map(([id, label]) => (
            <button key={id} onClick={() => setKind(id)} aria-pressed={kind === id}
              className={`min-h-[40px] shrink-0 rounded-full border px-4 text-[14px] ${kind === id ? 'border-ink bg-ink font-bold text-white' : 'border-line bg-white'}`}>{label}</button>
          ))}
        </div>
      </div>
      {!byDay.length && <p className="rounded-2xl bg-white p-5 text-ink-soft">No entries match. Try another word or filter.</p>}
      {byDay.map(([day, list]) => (
        <div key={day}>
          <h3 className="mb-1 flex justify-between text-[13px] text-ink-soft">
            <span>{new Date(day + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
            <span className="num">{fmt(list.reduce((a, t) => a + t.amount, 0))}</span>
          </h3>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
            {list.map((t) => (
              <TxRow key={t.id} t={t} dot={catColor(t.category, cats)} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} cats={cats} setData={setData} say={say} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/* ---------- Ramsey baby steps ---------- */
const STEPS = [
  'Save a starter emergency fund',
  'Pay off all debt (except the house) with the debt snowball',
  'Save 3–6 months of expenses in a full emergency fund',
  'Invest 15% of household income for retirement',
  "Save for your children's education",
  'Pay off your home early',
  'Build wealth and give',
]

function Plan({ data, setData, month, s, updatePlan, say }) {
  const fund = { target: 15000, saved: 0, ...(data.fund || {}) }
  const goals = data.goals || []
  const debts = [...(data.debts || [])].filter((d) => d.kind !== 'home' && d.balance > 0).sort((a, b) => a.balance - b.balance)
  const homes = (data.debts || []).filter((d) => d.kind === 'home' && d.balance > 0)
  const sections = [['savings', 'Savings'], ['debts', 'Debts'], ...(homes.length ? [['home', 'Home']] : [])]
  const [view, setView] = useState('savings')
  const current = fund.saved < fund.target ? 0 : debts.length ? 1 : 2
  const [newDebt, setNewDebt] = useState({ name: '', balance: '', payment: '', home: false })
  const [openDebt, setOpenDebt] = useState(null)
  const [newGoal, setNewGoal] = useState(null) // form state while adding a goal
  const freeAt = useMemo(() => debtFreeMonth(data.debts), [data.debts])
  const sooner = useMemo(() => debtFreeMonth(data.debts, 500), [data.debts])
  const totalDebt = debts.reduce((a, d) => a + d.balance, 0)
  const plannedFor = (goalId) => s.plan.categories.find((c) => c.kind === 'saving' && c.goalId === goalId)

  const move = (goalId, amount, note, date) => setData((d) => moveGoal(d, goalId, amount, note, undefined, date))
  const when = (date) => (/^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : dateFor(month))
  // Money saved from this month's income is a "Set aside" entry in the Budget, so it
  // shows there and lowers what is left to spend; the goal follows it automatically.
  const addMoney = (goalId, name, amount, fromBudget, date) => {
    const a = Math.round(amount * 100) / 100
    const day = when(date)
    if (!fromBudget) { move(goalId, a, 'Already had', day); return say(`Added ${fmt0(a)} to ${name}`) }
    const m = day.slice(0, 7)
    const cats = (data.months[m] || { categories: [] }).categories
    let cat = cats.find((c) => c.kind === 'saving' && c.goalId === goalId)?.name
    if (!cat) cat = cats.some((c) => c.name.toLowerCase() === name.toLowerCase()) ? `${name} (saving)` : name
    const txId = uid()
    setData((d) => ({
      ...ensureEnvelope(d, cat, a, { kind: 'saving', goalId }, m),
      transactions: [...d.transactions, { id: txId, date: day, category: cat, merchant: 'Set aside', amount: a, ref: null, note: '', goalId }],
    }))
    say(`Set aside ${fmt0(a)} for ${name} · shows in the ${monthLabel(m)} budget`, { label: 'Undo', fn: () => setData((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== txId) })) })
  }
  // Taking money out: either it was spent on an emergency (the fund just goes down;
  // the expense itself is logged as usual) or it goes back into this month's budget
  // (the month's set-aside entries shrink, so the money is free to give a new job).
  const takeOut = (goalId, name, amount, how, date) => {
    const g = goalId === 'efund' ? fund : goals.find((x) => x.id === goalId)
    let a = Math.min(Math.round(amount * 100) / 100, g?.saved || 0)
    if (!(a > 0)) return
    const day = when(date)
    if (how === 'spent') { move(goalId, -a, 'Spent on an emergency', day); return say(`Took ${fmt0(a)} out of ${name}`) }
    const month = day.slice(0, 7) // put back into the budget of the month picked
    const mine = data.transactions.filter((t) => t.goalId === goalId && t.date.startsWith(month)).sort((x, y) => y.date.localeCompare(x.date))
    const room = mine.reduce((s2, t) => s2 + t.amount, 0)
    if (room <= 0) return say(`Nothing was set aside for ${name} in ${monthLabel(month)}, so there is nothing to put back. Use "Spent on an emergency" instead.`)
    a = Math.min(a, room)
    const before = data
    setData((d) => {
      let left = a
      const change = {}
      for (const t of mine) { if (left <= 0) break; const cut = Math.min(t.amount, left); change[t.id] = t.amount - cut; left -= cut }
      const transactions = d.transactions.flatMap((t) => (t.id in change ? (change[t.id] > 0.004 ? [{ ...t, amount: Math.round(change[t.id] * 100) / 100 }] : []) : [t]))
      const plan = d.months[month]
      const categories = plan.categories.map((c) => (c.kind === 'saving' && c.goalId === goalId ? { ...c, budget: Math.max(0, Math.round(((Number(c.budget) || 0) - a) * 100) / 100) } : c))
      return { ...d, transactions, months: { ...d.months, [month]: { ...plan, categories } } }
    })
    say(`${fmt0(a)} is back in the ${monthLabel(month)} budget. Give it a job.`, { label: 'Undo', fn: () => setData(before) })
  }
  // Change the date of a savings move. A budget entry moves to that month's budget
  // (its envelope there grows, the old month's shrinks); other moves just get the new date.
  const redate = (h, date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date === h.date) return
    const before = data
    setData((d) => {
      const fixHist = (x) => ({ ...x, history: (x.history || []).map((e) => (e.id === h.id ? { ...e, date } : e)) })
      let d2 = h.goalId === 'efund' ? { ...d, fund: fixHist(d.fund) } : { ...d, goals: d.goals.map((x) => (x.id === h.goalId ? fixHist(x) : x)) }
      if (!h.txId) return d2
      const t = d2.transactions.find((x) => x.id === h.txId)
      if (!t) return d2
      const from = t.date.slice(0, 7), to = date.slice(0, 7)
      if (from !== to) {
        d2 = ensureEnvelope(d2, t.category, t.amount, { kind: 'saving', goalId: h.goalId }, to)
        const p = d2.months[from]
        if (p) d2 = { ...d2, months: { ...d2.months, [from]: { ...p, categories: p.categories.map((c) => (c.kind === 'saving' && c.goalId === h.goalId ? { ...c, budget: Math.max(0, Math.round(((Number(c.budget) || 0) - t.amount) * 100) / 100) } : c)) } } }
      }
      return { ...d2, transactions: d2.transactions.map((x) => (x.id === t.id ? { ...x, date } : x)) }
    })
    say(h.txId && date.slice(0, 7) !== h.date.slice(0, 7) ? `Moved to ${new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · now in the ${monthLabel(date.slice(0, 7))} budget` : 'Date changed', { label: 'Undo', fn: () => setData(before) })
  }

  // Fix money that was added before the Plan was linked to the Budget: count it as
  // set aside in the month it was added, so it shows in that month's budget.
  const countInBudget = (h) => {
    const g = h.goalId === 'efund' ? { ...fund, name: 'Emergency fund' } : goals.find((x) => x.id === h.goalId)
    if (!g) return
    const m = h.date.slice(0, 7)
    const cats = (data.months[m] || { categories: [] }).categories
    let cat = cats.find((c) => c.kind === 'saving' && c.goalId === h.goalId)?.name
    if (!cat) cat = cats.some((c) => c.name.toLowerCase() === g.name.toLowerCase()) ? `${g.name} (saving)` : g.name
    const before = data
    setData((d) => {
      // take the plain entry out, then add it back as a budget entry (the store re-adds it to the fund)
      const strip = (x) => ({ ...x, saved: Math.round(((x.saved || 0) - h.amount) * 100) / 100, history: (x.history || []).filter((e) => e.id !== h.id) })
      const d2 = h.goalId === 'efund' ? { ...d, fund: strip(d.fund) } : { ...d, goals: d.goals.map((x) => (x.id === h.goalId ? strip(x) : x)) }
      return { ...ensureEnvelope(d2, cat, h.amount, { kind: 'saving', goalId: h.goalId }, m), transactions: [...d2.transactions, { id: uid(), date: h.date, category: cat, merchant: 'Set aside', amount: h.amount, ref: null, note: '', goalId: h.goalId }] }
    })
    say(`${fmt0(h.amount)} for ${g.name} now counts in the ${monthLabel(m)} budget`, { label: 'Undo', fn: () => setData(before) })
  }

  const addToBudget = (goalId, name, amount) => {
    if (plannedFor(goalId)) return
    let label = name
    if (s.plan.categories.some((c) => c.name === label)) label = `${name} (saving)`
    updatePlan((p) => ({ ...p, categories: [...p.categories, { name: label, budget: amount, kind: 'saving', goalId }] }))
    say(`Added ${label} to ${monthLabel(month)} with ${fmt0(amount)}`)
  }
  const saveGoal = () => {
    const g = newGoal
    const target = Number(g.target)
    if (!g.name.trim() || !(target > 0)) return say('Give the goal a name and an amount')
    const saved = Number(g.saved) || 0
    const goal = { id: uid(), name: g.name.trim(), target, saved, due: g.due || '', history: saved ? [{ id: uid(), date: today(), amount: saved, note: 'Already saved' }] : [] }
    setData((d) => ({ ...d, goals: [...(d.goals || []), goal] }))
    setNewGoal(null)
    say(`Goal added: ${goal.name}`)
  }
  const add = () => {
    const b = Number(newDebt.balance); if (!newDebt.name.trim() || !b) return
    setData((d) => ({ ...d, debts: [...(d.debts || []), { id: uid(), name: newDebt.name.trim(), balance: b, payment: Number(newDebt.payment) || 0, ...(newDebt.home ? { kind: 'home' } : {}) }] }))
    say(newDebt.home ? `Added ${newDebt.name.trim()} as your home` : `Added ${newDebt.name.trim()}`)
    setNewDebt({ name: '', balance: '', payment: '', home: false })
  }

  return (
    <section className="flex flex-col gap-4">
      <div role="tablist" aria-label="Plan sections" className="grid rounded-xl bg-line/50 p-1 text-[14px]" style={{ gridTemplateColumns: `repeat(${sections.length}, 1fr)` }}>
        {sections.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)}
            className={`min-h-[44px] rounded-lg ${view === id ? 'bg-white font-bold shadow-sm' : 'text-ink-soft'}`}>{label}</button>
        ))}
      </div>
      <p className="-mt-1 text-[13px] text-ink-soft">Baby Step {current + 1} of 7: {STEPS[current].toLowerCase()}</p>

      {view === 'savings' && (<>
      <SavingsTotal data={data} month={month} onFix={countInBudget} onRedate={redate} />
      <GoalCard
        goal={{ ...fund, id: 'efund', name: 'Emergency fund' }}
        note={fund.saved >= fund.target ? 'Starter fund done. Baby Step 2: attack the debts.' : 'Baby Step 1. Keep it in a separate account and only use it for real emergencies.'}
        planned={plannedFor('efund')}
        month={month}
        onMove={(a, note) => move('efund', a, note)}
        onAdd={(a, fromBudget, date) => addMoney('efund', 'Emergency fund', a, fromBudget, date)}
        onTake={(a, how, date) => takeOut('efund', 'Emergency fund', a, how, date)}
        onBudget={(a) => addToBudget('efund', 'Emergency fund', a)}
        onTarget={(t) => setData((d) => ({ ...d, fund: { ...fund, target: t } }))}
      />

      <div>
        <h2 className="mb-2 flex items-baseline justify-between">
          <span className="font-display text-lg font-bold">Savings goals</span>
          <span className="num text-[13px] text-ink-soft">{goals.length ? `${fmt0(goals.reduce((a, g) => a + (g.saved || 0), 0))} saved` : ''}</span>
        </h2>
        <ul className="flex flex-col gap-3">
          {goals.map((g) => (
            <li key={g.id}>
              <GoalCard
                goal={g}
                planned={plannedFor(g.id)}
                month={month}
                onMove={(a, note) => move(g.id, a, note)}
                onAdd={(a, fromBudget, date) => addMoney(g.id, g.name, a, fromBudget, date)}
                onTake={(a, how, date) => takeOut(g.id, g.name, a, how, date)}
                onBudget={(a) => addToBudget(g.id, g.name, a)}
                onTarget={(t) => setData((d) => ({ ...d, goals: d.goals.map((x) => (x.id === g.id ? { ...x, target: t } : x)) }))}
                onDelete={() => {
                  const keep = data.goals
                  setData((d) => ({ ...d, goals: d.goals.filter((x) => x.id !== g.id) }))
                  say(`Removed ${g.name}`, { label: 'Undo', fn: () => setData((d) => ({ ...d, goals: keep })) })
                }}
              />
            </li>
          ))}
        </ul>
        {newGoal ? (
          <div className="mt-3 rounded-2xl border border-line bg-white p-4">
            <h3 className="font-display font-bold">New goal</h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Field label="What for"><input maxLength={80} className="input w-full" placeholder="Holiday trip" value={newGoal.name} onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })} /></Field>
              <Field label="Amount (MVR)"><input maxLength={14} className="input num w-full" inputMode="decimal" placeholder="20000" value={newGoal.target} onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })} /></Field>
              <Field label="By when"><input className="input w-full" type="month" value={newGoal.due} onChange={(e) => setNewGoal({ ...newGoal, due: e.target.value })} /></Field>
              <Field label="Already saved"><input maxLength={14} className="input num w-full" inputMode="decimal" placeholder="0" value={newGoal.saved} onChange={(e) => setNewGoal({ ...newGoal, saved: e.target.value })} /></Field>
            </div>
            {Number(newGoal.target) > 0 && newGoal.due && (
              <p className="num mt-2 text-[14px] text-ink-soft">That is about <b className="text-ink">{fmt0(goalMonthly({ target: Number(newGoal.target), saved: Number(newGoal.saved) || 0, due: newGoal.due }))} a month</b> for {monthsUntil(newGoal.due)} {monthsUntil(newGoal.due) === 1 ? 'month' : 'months'}.</p>
            )}
            {current < 2 && <p className="mt-2 text-[13px] text-[#9a6a00]">Ramsey tip: while you still have debts, keep goals small and short so the snowball keeps rolling.</p>}
            <div className="mt-3 flex gap-2">
              <button onClick={() => setNewGoal(null)} className="min-h-[44px] flex-1 rounded-xl border border-line font-bold">Cancel</button>
              <button onClick={saveGoal} className="min-h-[44px] flex-[2] rounded-xl bg-ink font-bold text-white">Save goal</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setNewGoal({ name: '', target: '', due: '', saved: '' })} className="mt-3 min-h-[48px] w-full rounded-2xl border border-dashed border-line text-ink-soft">
            + New savings goal
          </button>
        )}
      </div>

      </>)}
      {view === 'debts' && (<>
      <div className="rounded-2xl border border-line bg-white p-4">
        <h2 className="font-display text-lg font-bold">Debt snowball</h2>
        <p className="num text-ink-soft">{debts.length ? `${fmt0(totalDebt)} left across ${debts.length} ${debts.length === 1 ? 'debt' : 'debts'}. Smallest first; when one is gone, its payment rolls into the next.` : 'No debts listed. Add one below, or celebrate.'}</p>
        {freeAt && (
          <div className="mt-3 rounded-xl bg-shallow/70 px-4 py-3">
            <p className="text-[13px] text-ink-soft">Debt-free by</p>
            <p className="font-display text-[26px] leading-tight font-bold">{monthLabel(freeAt)}</p>
            {sooner && sooner !== freeAt && <p className="num text-[13px] text-ink-soft">An extra 500 a month brings it to {monthLabel(sooner)}</p>}
          </div>
        )}
        <ul className="mt-3 flex flex-col gap-2">
          {debts.map((d, i) => {
            const months = d.payment ? Math.ceil(d.balance / d.payment) : null
            return (
              <li key={d.id} className={`rounded-xl border p-3 ${i === 0 ? 'border-reef' : 'border-line'}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold">{d.name}{i === 0 && <span className="ml-2 text-[12px] font-normal text-reef">attack this one</span>}</span>
                  <span className="num font-display text-lg font-bold">{fmt0(d.balance)}</span>
                </div>
                <p className="num text-[13px] text-ink-soft">
                  {d.payment ? `${fmt0(d.payment)}/month · ${months} ${months === 1 ? 'payment' : 'payments'} to go` : 'No monthly payment set'}
                  {d.payment ? ` · done ${monthLabel(shiftMonth(d.start && d.start > monthKey() ? d.start : monthKey(), months - 1))}` : ''}
                </p>
                {d.deadline && <p className="text-[13px] text-[#9a6a00]">Must be cleared by {monthLabel(d.deadline)}</p>}
                {d.total > 0 && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foam">
                    <div className="h-full rounded-full bg-reef" style={{ width: `${Math.min(100, ((d.total - d.balance) / d.total) * 100)}%` }} />
                  </div>
                )}
                {!d.total && <p className="mt-1 text-[13px] text-[#9a6a00]">Add the loan details to see the true cost and end date.</p>}
                <button onClick={() => setOpenDebt(d.id)} className="mt-2 min-h-[44px] rounded-lg border border-ink px-3 text-sm font-bold">{d.total ? 'Loan details & payments' : 'Add loan details'}</button>
              </li>
            )
          })}
        </ul>
        {openDebt && (data.debts || []).find((x) => x.id === openDebt) && (
          <DebtSheet debt={data.debts.find((x) => x.id === openDebt)} catNames={[...new Set(Object.values(data.months).flatMap((p) => p.categories.map((c) => c.name)))]} setData={setData} say={say} onClose={() => setOpenDebt(null)} />
        )}
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-ink-soft">Add a debt</summary>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <input maxLength={80} className="input col-span-3" placeholder="Name" value={newDebt.name} onChange={(e) => setNewDebt({ ...newDebt, name: e.target.value })} />
            <input maxLength={14} className="input num col-span-2" inputMode="decimal" placeholder="Balance" value={newDebt.balance} onChange={(e) => setNewDebt({ ...newDebt, balance: e.target.value })} />
            <input maxLength={14} className="input num" inputMode="decimal" placeholder="Monthly" value={newDebt.payment} onChange={(e) => setNewDebt({ ...newDebt, payment: e.target.value })} />
          </div>
          <label className="mt-2 flex min-h-[44px] items-center gap-3 text-[14px]">
            <input type="checkbox" className="h-5 w-5 accent-[#138a8a]" checked={newDebt.home} onChange={(e) => setNewDebt({ ...newDebt, home: e.target.checked })} />
            <span>This is my home <span className="text-ink-soft">(kept out of the snowball, Baby Step 6)</span></span>
          </label>
          <button onClick={add} className="mt-2 w-full rounded-xl border border-ink py-2 font-bold">Add debt</button>
        </details>
      </div>

      <details className="rounded-2xl border border-line bg-white">
        <summary className="flex min-h-[48px] cursor-pointer flex-col justify-center px-4 py-2">
          <span className="font-display font-bold">Baby Steps</span>
          <span className="text-[13px] text-ink-soft">You are on step {current + 1} of 7: {STEPS[current].toLowerCase()}</span>
        </summary>
        <ol className="border-t border-line">
          {STEPS.map((t, i) => (
            <li key={i} className={`flex gap-3 border-b border-line px-4 py-3 last:border-0 ${i === current ? 'bg-shallow/60' : ''} ${i < current ? 'text-ink-soft line-through decoration-reef/60' : ''}`}>
              <span className="num w-5 font-display font-bold text-reef">{i + 1}</span>
              <span className={i === current ? 'font-bold' : ''}>{t}{i === current && <span className="ml-2 text-[12px] font-normal text-reef">you are here</span>}</span>
            </li>
          ))}
        </ol>
      </details>
      </>)}
      {view === 'home' && (<>
      {homes.map((h) => {
        const left = h.payment ? Math.ceil(h.balance / h.payment) : null
        const start = h.start && h.start > monthKey() ? h.start : monthKey()
        const pct = h.total > 0 ? Math.min(100, ((h.total - h.balance) / h.total) * 100) : null
        return (
          <div key={h.id} className="rounded-2xl border border-line bg-white p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-bold">Your home</h2>
              <span className="text-[13px] text-ink-soft">Baby Step 6</span>
            </div>
            <p className="font-bold">{h.name}</p>
            <p className="num"><span className="font-display text-[22px] font-bold">{fmt0(h.balance)}</span> <span className="text-ink-soft">left to pay</span></p>
            {pct != null && <div className="mt-2 h-3 overflow-hidden rounded-full bg-foam"><div className="h-full rounded-full bg-reef" style={{ width: `${pct}%` }} /></div>}
            {left && (
              <div className="mt-3 rounded-xl bg-shallow/70 px-4 py-3">
                <p className="text-[13px] text-ink-soft">Yours outright by</p>
                <p className="font-display text-[24px] leading-tight font-bold">{monthLabel(shiftMonth(start, left - 1))}</p>
                <p className="num text-[13px] text-ink-soft">{fmt0(h.payment)} a month · {left} payments (about {Math.round(left / 12)} years)</p>
              </div>
            )}
            <p className="mt-2 text-[13px] text-ink-soft">Keep paying the normal amount for now. Extra payments here come after the other debts are gone and the full emergency fund is saved.</p>
            <button onClick={() => setOpenDebt(h.id)} className="mt-2 min-h-[44px] rounded-lg border border-ink px-3 text-sm font-bold">Details & payments</button>
          </div>
        )
      })}

      </>)}
    </section>
  )
}

/* ---------- all savings together: total, this month, every move ---------- */
function SavingsTotal({ data, month, onFix, onRedate, compact = false }) {
  const [editing, setEditing] = useState(null)
  const ledger = savingsLedger(data)
  const total = Math.max(0, data.fund?.saved || 0) + (data.goals || []).reduce((a, g) => a + Math.max(0, g.saved || 0), 0)
  const thisMonth = ledger.filter((h) => h.date.startsWith(month))
  const added = thisMonth.filter((h) => h.amount > 0).reduce((a, h) => a + h.amount, 0)
  const taken = thisMonth.filter((h) => h.amount < 0).reduce((a, h) => a - h.amount, 0)
  // Money moved outside any budget, per fund. A "Taken out" that cancels an earlier
  // "Added" leaves nothing to count, so the fix button only shows while the net is positive.
  const looseNet = {}
  for (const h of ledger) if (!h.txId && !/already/i.test(h.note || '')) looseNet[h.goalId] = (looseNet[h.goalId] || 0) + h.amount
  const canFix = (h) => ledgerKind(h) === 'Not in budget' && (looseNet[h.goalId] || 0) >= h.amount - 0.005
  const loose = ledger.filter(canFix)
  if (compact) return (
    <p className="num text-[13px] text-ink-soft">{fmt0(total)} saved in total{added || taken ? ` · this month +${fmt0(added)}${taken ? ` −${fmt0(taken)}` : ''}` : ''}</p>
  )
  return (
    <div className="rounded-2xl bg-ink p-4 text-white">
      <p className="text-[14px] text-white/75">Total saved</p>
      <p className="num font-display text-[34px] leading-tight font-bold">{fmt0(total)}</p>
      <p className="num text-[14px] text-white/80">{monthLabel(month)}: +{fmt0(added)} added{taken ? ` · −${fmt0(taken)} taken out` : ''}</p>
      {loose.length > 0 && (
        <p className="mt-2 rounded-lg bg-white/10 px-3 py-2 text-[13px]">
          {loose.length === 1 ? '1 amount was' : `${loose.length} amounts were`} added without a budget entry. Open the history to count {loose.length === 1 ? 'it' : 'them'} in the budget.
        </p>
      )}
      {ledger.length > 0 && (
        <details className="mt-2" open={loose.length > 0}>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] font-bold">Savings history</summary>
          <ul className="divide-y divide-white/15 rounded-xl bg-white text-ink">
            {ledger.slice(0, 60).map((h) => {
              const kind = ledgerKind(h)
              return (
                <li key={h.id} className="px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate"><b>{h.goal}</b>{' '}
                      {onRedate ? (
                        editing === h.id
                          ? <input type="date" autoFocus className="input mt-1 inline-block w-auto py-1 text-[13px]" defaultValue={h.date} aria-label={`New date for ${h.goal} ${fmt0(Math.abs(h.amount))}`}
                              onChange={(e) => { if (e.target.value) { onRedate(h, e.target.value); setEditing(null) } }} onBlur={() => setEditing(null)} />
                          : <button onClick={() => setEditing(h.id)} className="inline-flex min-h-[32px] items-center px-1 text-[12px] text-ink-soft underline decoration-dotted underline-offset-2" aria-label={`Change date, now ${h.date}`}>· {new Date(h.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</button>
                      ) : <span className="text-[12px] text-ink-soft">· {new Date(h.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
                    </span>
                    <span className={`num shrink-0 font-bold ${h.amount < 0 ? 'text-coral' : ''}`}>{h.amount < 0 ? '−' : '+'}{fmt0(Math.abs(h.amount))}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[12px] ${canFix(h) ? 'font-bold text-[#9a6a00]' : 'text-ink-soft'}`}>{kind === 'Not in budget' && !canFix(h) ? 'Cancelled out by a "Taken out"' : kind}</span>
                    {(canFix(h) || kind === 'Already had') && onFix && (
                      <button onClick={() => onFix(h)} className={`min-h-[40px] shrink-0 rounded-lg px-3 text-[13px] font-bold ${kind === 'Not in budget' ? 'border border-ink' : 'text-reef underline'}`}>Count in {shortMonth(h.date)} budget</button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </details>
      )}
    </div>
  )
}

/* ---------- one savings goal (or the emergency fund) ---------- */
function GoalCard({ goal, note, planned, month, onMove, onAdd, onTake, onBudget, onTarget, onDelete }) {
  const [how, setHow] = useState('spent')
  const [day, setDay] = useState(() => dateFor(month))
  useEffect(() => setDay(dateFor(month)), [month])
  const dayMonth = monthLabel(day.slice(0, 7))
  const [mode, setMode] = useState(null) // 'add' | 'take' | 'target' | 'history'
  const [amt, setAmt] = useState('')
  const [fromBudget, setFromBudget] = useState(true)
  const saved = Math.max(0, goal.saved || 0)
  const pct = goal.target > 0 ? Math.min(100, (saved / goal.target) * 100) : 0
  const done = goal.target > 0 && saved >= goal.target
  const monthly = goalMonthly(goal)
  const suggest = monthly ?? Math.max(0, Math.ceil((goal.target - saved) / 6))
  const submit = () => {
    const a = Number(amt)
    if (!(a > 0)) return
    if (mode === 'add') onAdd(a, fromBudget, day)
    if (mode === 'take') onTake(a, how, day)
    if (mode === 'target') onTarget(a)
    setAmt(''); setMode(null)
  }
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-bold">{goal.name}</h3>
        <span className="num text-[13px] text-ink-soft">{goal.due ? `by ${monthLabel(goal.due)}` : ''}</span>
      </div>
      <p className="num"><span className="font-display text-[22px] font-bold">{fmt0(saved)}</span> <span className="text-ink-soft">of {fmt0(goal.target)}</span>{done && <span className="ml-2 font-bold text-reef">Reached ✓</span>}</p>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-foam" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${goal.name} progress`}>
        <div className="h-full rounded-full bg-reef" style={{ width: `${pct}%` }} />
      </div>
      {!done && monthly != null && <p className="num mt-1.5 text-[13px] text-ink-soft">Needs about {fmt0(monthly)} a month to finish on time</p>}
      {note && <p className="mt-1.5 text-[13px] text-ink-soft">{note}</p>}
      {!done && (planned
        ? <p className="num mt-2 text-[13px] text-reef">In the {monthLabel(month)} budget: {fmt0(planned.budget)}</p>
        : suggest > 0 && <button onClick={() => onBudget(suggest)} className="mt-2 min-h-[44px] w-full rounded-xl bg-shallow font-bold">Add {fmt0(suggest)} to {monthLabel(month)} budget</button>)}
      {mode && mode !== 'history' ? (
        <div className="mt-2 flex gap-2">
          <input maxLength={14} autoFocus className="input num flex-1" inputMode="decimal" placeholder={mode === 'target' ? 'New target' : 'Amount'} aria-label={mode === 'target' ? 'New target' : mode === 'add' ? 'Amount to add' : 'Amount to take out'} value={amt} onChange={(e) => setAmt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          <button onClick={() => { setMode(null); setAmt('') }} className="min-h-[44px] rounded-xl border border-line px-3">Cancel</button>
          <button onClick={submit} className={`min-h-[44px] rounded-xl px-4 font-bold text-white ${mode === 'take' ? 'bg-coral' : 'bg-ink'}`}>{mode === 'add' ? 'Add' : mode === 'take' ? 'Take out' : 'Save'}</button>
        </div>
      ) : null}
      {(mode === 'add' || mode === 'take') && (
        <label className="mt-2 flex items-center gap-3 text-[14px]">
          <span className="w-12 text-ink-soft">Date</span>
          <input type="date" className="input flex-1" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label={mode === 'add' ? 'Date added' : 'Date taken out'} />
        </label>
      )}
      {mode === 'take' && (
        <fieldset className="mt-1 text-[14px]">
          <legend className="sr-only">Why are you taking it out?</legend>
          {[['spent', 'Spent on an emergency', 'The fund goes down. Log the expense itself as usual.'], ['back', `Put it back into the ${dayMonth} budget`, `Undoes money set aside in ${dayMonth}, so you can use it elsewhere.`]].map(([v, t, sub]) => (
            <label key={v} className="flex min-h-[44px] items-start gap-3 py-1">
              <input type="radio" name={`how-${goal.id}`} className="mt-1 h-5 w-5 accent-[#138a8a]" checked={how === v} onChange={() => setHow(v)} />
              <span><span className="block">{t}</span><span className="block text-[12px] text-ink-soft">{sub}</span></span>
            </label>
          ))}
        </fieldset>
      )}
      {mode === 'add' && (
        <label className="mt-1 flex min-h-[44px] items-center gap-3 text-[14px]">
          <input type="checkbox" className="h-5 w-5 accent-[#138a8a]" checked={fromBudget} onChange={(e) => setFromBudget(e.target.checked)} />
          <span>{fromBudget ? `From the ${dayMonth} budget (shows there)` : 'Money I already had (not from a budget)'}</span>
        </label>
      )}
      {mode && mode !== 'history' ? (
        null
      ) : (
        <div className="mt-2 flex flex-wrap gap-2 text-[14px]">
          <button onClick={() => setMode('add')} className="min-h-[44px] rounded-xl border border-ink px-4 font-bold">Add money</button>
          {saved > 0 && <button onClick={() => setMode('take')} className="min-h-[44px] rounded-xl border border-line px-4">Take out</button>}
          <button onClick={() => setMode('target')} className="min-h-[44px] rounded-xl border border-line px-4">Change target</button>
          {(goal.history || []).length > 0 && <button onClick={() => setMode(mode === 'history' ? null : 'history')} className="min-h-[44px] rounded-xl border border-line px-4" aria-expanded={mode === 'history'}>History</button>}
          {onDelete && <button onClick={onDelete} className="min-h-[44px] rounded-xl px-3 text-coral">Remove</button>}
        </div>
      )}
      {mode === 'history' && (
        <ul className="mt-2 divide-y divide-line text-[14px]">
          {[...goal.history].reverse().map((h) => (
            <li key={h.id} className="num flex justify-between py-2">
              <span className="text-ink-soft">{new Date(h.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {h.note}</span>
              <span className={`font-bold ${h.amount < 0 ? 'text-coral' : ''}`}>{h.amount < 0 ? '−' : '+'}{fmt0(Math.abs(h.amount))}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------- one loan: details, edit, payments ---------- */
// Yearly cost of a fixed-instalment loan: the monthly rate r where
// principal = payment × (1 − (1 + r)^−n) / r, found by bisection.
function yearlyCost(principal, payment, n) {
  if (!(principal > 0 && payment > 0 && n > 0) || payment * n <= principal) return null
  let lo = 0, hi = 1
  for (let i = 0; i < 100; i++) {
    const r = (lo + hi) / 2
    const pv = (payment * (1 - Math.pow(1 + r, -n))) / r
    if (pv > principal) lo = r; else hi = r
  }
  return ((lo + hi) / 2) * 12
}

function DebtSheet({ debt, setData, say, onClose, catNames = [] }) {
  const [edit, setEdit] = useState(!debt.total)
  const [f, setF] = useState({
    name: debt.name || '', lender: debt.lender || '', principal: debt.principal ? String(debt.principal) : '',
    total: debt.total ? String(debt.total) : String(debt.balance || ''), balance: String(debt.balance ?? ''),
    payment: debt.payment ? String(debt.payment) : '', term: debt.term ? String(debt.term) : '',
    start: debt.start || shiftMonth(monthKey(), 1), deadline: debt.deadline || '',
    category: debtCategory(debt),
  })
  const [payAmt, setPayAmt] = useState(String(debt.payment || ''))
  const upd = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const total = Number(debt.total) || 0
  const paid = total ? total - debt.balance : 0
  const left = debt.payment ? Math.ceil(debt.balance / debt.payment) : null
  const profit = debt.principal && total ? total - debt.principal : null
  const yc = yearlyCost(Number(debt.principal), Number(debt.payment), Number(debt.term))
  const end = debt.start && debt.term ? shiftMonth(debt.start, Number(debt.term) - 1) : null

  const save = () => {
    const n = (v) => Math.round((Number(v) || 0) * 100) / 100
    if (!f.name.trim()) return say('Give the loan a name')
    if (!n(f.balance)) return say('Enter what is still owed')
    setData((d) => ({
      ...d,
      debts: d.debts.map((x) => (x.id === debt.id ? {
        ...x, name: f.name.trim(), lender: f.lender.trim(), principal: n(f.principal), total: n(f.total), balance: n(f.balance),
        payment: n(f.payment), term: Math.round(Number(f.term) || 0), start: f.start, deadline: f.deadline,
        // renaming must not unlink payments already logged under the old name
        category: f.category || x.category || x.name,
      } : x)),
    }))
    setEdit(false); say('Loan details saved')
  }
  const pay = () => {
    const a = Math.round((Number(payAmt) || 0) * 100) / 100
    if (!a) return say('Enter the payment amount')
    // One entry in this month's budget; the loan balance follows it automatically.
    const txId = uid()
    const cat = debtCategory(debt)
    setData((d) => ({
      ...ensureEnvelope(d, cat, a, { kind: 'bill' }),
      transactions: [...d.transactions, { id: txId, date: today(), category: cat, merchant: 'Loan payment', amount: a, ref: null, note: '', debtId: debt.id }],
    }))
    say(`Paid ${fmt(a)} to ${debt.name} · logged under ${cat}`, { label: 'Undo', fn: () => setData((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== txId) })) })
  }
  const remove = () => {
    if (!confirm(`Remove ${debt.name} from your debts? Your logged payments stay.`)) return
    setData((d) => ({ ...d, debts: d.debts.filter((x) => x.id !== debt.id) })); onClose(); say('Debt removed')
  }

  const Row = ({ k, v, strong }) => (
    <div className="flex justify-between gap-3 py-1.5 text-[14px]">
      <span className="text-ink-soft">{k}</span>
      <span className={`num text-right ${strong ? 'font-bold' : ''}`}>{v}</span>
    </div>
  )

  return (
    <Sheet title={debt.name} onClose={onClose}>
      {!edit ? (
        <>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-foam py-2"><p className="text-[12px] text-ink-soft">Still owed</p><p className="num font-display text-xl font-bold">{fmt0(debt.balance)}</p></div>
            <div className="rounded-xl bg-shallow py-2"><p className="text-[12px] text-ink-soft">Paid so far</p><p className="num font-display text-xl font-bold">{fmt0(paid)}</p></div>
          </div>
          {total > 0 && (
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-foam">
              <div className="h-full rounded-full bg-reef" style={{ width: `${Math.min(100, (paid / total) * 100)}%` }} />
            </div>
          )}
          <div className="mt-3 divide-y divide-line">
            {debt.lender && <Row k="Lender" v={debt.lender} />}
            {debt.principal > 0 && <Row k="Cash received" v={fmt(debt.principal)} />}
            {profit > 0 && <Row k="Profit / interest" v={fmt(profit)} />}
            {total > 0 && <Row k="Total to repay" v={fmt(total)} strong />}
            {debt.payment > 0 && <Row k="Monthly payment" v={fmt(debt.payment)} />}
            {debt.term > 0 && <Row k="Term" v={`${debt.term} months`} />}
            {debt.start && <Row k="First payment" v={monthLabel(debt.start)} />}
            {end && <Row k="Last payment" v={monthLabel(end)} />}
            {left != null && <Row k="Payments left" v={`${left}`} strong />}
            {yc && <Row k="Real yearly cost" v={`about ${(yc * 100).toFixed(1)}%`} />}
            {debt.deadline && <Row k="Must be cleared by" v={monthLabel(debt.deadline)} />}
          </div>
          {debt.deadline && debt.payment > 0 && (
            <p className="mt-2 text-[13px] text-ink-soft">
              At {fmt0(debt.payment)}/month it is cleared by {monthLabel(shiftMonth(debt.start && debt.start > monthKey() ? debt.start : monthKey(), left - 1))}
              {shiftMonth(debt.start && debt.start > monthKey() ? debt.start : monthKey(), left - 1) > debt.deadline ? ' – after the deadline, pay more each month.' : ' – on time.'}
            </p>
          )}

          <div className="mt-4 rounded-xl bg-foam p-3">
            <p className="font-bold">Record a payment</p>
            <div className="mt-2 flex gap-2">
              <input maxLength={14} className="input num flex-1" inputMode="decimal" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} aria-label="Payment amount" />
              <button onClick={pay} className="rounded-xl bg-ink px-4 font-bold text-white">Pay</button>
            </div>
            <p className="mt-1 text-[12px] text-ink-soft">Logged in your budget under “{debtCategory(debt)}” and taken off what you owe. Payments you log in the Budget under “{debtCategory(debt)}” (by SMS or by hand) come off automatically too.</p>
          </div>
          <button onClick={() => setEdit(true)} className="mt-3 w-full rounded-xl border border-ink py-3 font-bold">Edit loan details</button>
          <button onClick={remove} className="mt-2 w-full py-2 text-coral">Remove this debt</button>
        </>
      ) : (
        <>
          <Field label="Name"><input maxLength={80} className="input" value={f.name} onChange={upd('name')} /></Field>
          <Field label="Lender (optional)"><input maxLength={80} className="input" placeholder="e.g. BML Islamic" value={f.lender} onChange={upd('lender')} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cash received"><input maxLength={14} className="input num" inputMode="decimal" value={f.principal} onChange={upd('principal')} /></Field>
            <Field label="Total to repay"><input maxLength={14} className="input num" inputMode="decimal" value={f.total} onChange={upd('total')} /></Field>
            <Field label="Monthly payment"><input maxLength={14} className="input num" inputMode="decimal" value={f.payment} onChange={upd('payment')} /></Field>
            <Field label="Term (months)"><input maxLength={14} className="input num" inputMode="numeric" value={f.term} onChange={upd('term')} /></Field>
            <Field label="Still owed now"><input maxLength={14} className="input num" inputMode="decimal" value={f.balance} onChange={upd('balance')} /></Field>
            <Field label="First payment"><input type="month" className="input" value={f.start} onChange={upd('start')} /></Field>
          </div>
          <Field label="Must be cleared by (optional)"><input type="month" className="input" value={f.deadline} onChange={upd('deadline')} /></Field>
          <Field label="Budget category for its payments">
            <select className="input w-full" value={f.category} onChange={upd('category')}>
              {[...new Set([f.category, ...catNames])].filter(Boolean).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <p className="text-[12px] text-ink-soft">Any expense in this category lowers what you owe; deleting it puts it back.</p>
          {Number(f.principal) > 0 && Number(f.total) > 0 && (
            <p className="num mb-2 text-[13px] text-ink-soft">
              Profit / interest: {fmt(Number(f.total) - Number(f.principal))}
              {Number(f.payment) > 0 && Number(f.term) > 0 && Math.abs(Number(f.payment) * Number(f.term) - Number(f.total)) > 1 &&
                ` · note: ${fmt0(Number(f.payment))} × ${f.term} = ${fmt0(Number(f.payment) * Number(f.term))}, not ${fmt0(Number(f.total))}`}
            </p>
          )}
          <button onClick={save} className="w-full rounded-xl bg-ink py-3 font-bold text-white">Save loan details</button>
          {debt.total > 0 && <button onClick={() => setEdit(false)} className="mt-2 w-full py-2 text-ink-soft">Cancel</button>}
        </>
      )}
    </Sheet>
  )
}

/* ---------- income: several entries per month ---------- */
function IncomeEditor({ s, month, updatePlan, say }) {
  const sources = [...new Set(['Salary', ...s.incomes.map((i) => i.source).filter(Boolean)])]
  const [source, setSource] = useState('Salary')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today())
  const setIncomes = (fn) => updatePlan((p) => {
    const incomes = fn(incomeList(p).map((i) => ({ ...i })))
    return { ...p, incomes, income: incomes.reduce((a, i) => a + (Number(i.amount) || 0), 0) }
  })
  const add = () => {
    const a = parseManual(String(amount))
    if (!a) return say('Enter the amount')
    const entry = { id: uid(), source: source.trim() || 'Income', amount: a, date }
    setIncomes((list) => [...list, entry])
    setAmount('')
    say(`Added ${fmt(a)} income – give it a job in your budget`)
  }
  const remove = (entry) => {
    setIncomes((list) => list.filter((i) => i.id !== entry.id))
    say(`Removed ${fmt(entry.amount)} ${entry.source}`, { label: 'Undo', fn: () => setIncomes((list) => [...list, entry]) })
  }
  return (
    <div>
      {s.incomes.length ? (
        <ul className="mb-3 divide-y divide-line rounded-xl border border-line">
          {s.incomes.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{i.source || 'Income'}</span>
                {i.date && <span className="block text-[12px] text-ink-soft">{new Date(i.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
              </span>
              <span className="num font-bold">{fmt(i.amount)}</span>
              <button onClick={() => remove(i)} className="h-8 w-8 rounded-full text-ink-soft" aria-label={`Remove ${i.source}`}>✕</button>
            </li>
          ))}
          <li className="flex justify-between px-3 py-2.5 text-[14px]">
            <span className="text-ink-soft">Total for {monthLabel(month)}</span>
            <span className="num font-bold">{fmt(s.income)}</span>
          </li>
        </ul>
      ) : (
        <p className="mb-3 text-[14px] text-ink-soft">No income added for {monthLabel(month)} yet.</p>
      )}
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Income source">
        {sources.map((src) => (
          <button key={src} role="radio" aria-checked={source === src} onClick={() => setSource(src)}
            className={`rounded-full border px-3 py-1.5 text-[14px] ${source === src ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>{src}</button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_7rem] gap-2">
        <input maxLength={80} className="input" placeholder="Source (e.g. Side job)" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source" />
        <input maxLength={14} className="input num" inputMode="decimal" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" />
      </div>
      <input type="date" className="input mt-2" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date received" />
      <button onClick={add} className="mt-2 w-full rounded-xl bg-ink py-3 font-bold text-white">Add income</button>
      {Math.abs(s.unassigned) > 0.005 && s.plan.categories.length > 0 && (
        <p className={`num mt-2 text-[13px] ${s.unassigned > 0 ? 'text-[#9a6a00]' : 'text-coral'}`}>
          {s.unassigned > 0 ? `${fmt(s.unassigned)} still needs a job – add it to a category or your emergency fund.` : `Your plan is ${fmt(-s.unassigned)} more than this income – trim a category.`}
        </p>
      )}
    </div>
  )
}

/* ---------- settings ---------- */
function Settings({ data, setData, month, s, updatePlan, say, theme, setTheme }) {
  const fileRef = useRef(null)
  const [target, setTarget] = useState(String(data.fund?.target || 15000))

  useEffect(() => {
    setTarget(String(data.fund?.target ?? 15000))
  }, [data.fund?.target])

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `everymvr-backup-${today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    setData((d) => ({ ...d, lastBackup: today() }))
    say('Backup downloaded')
  }
  const importJson = async (e) => {
    const f = e.target.files?.[0]; if (!f) return
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error('too big')
      const j = JSON.parse(await f.text())
      if (j?.app !== 'envelope' || !j.months) throw new Error()
      if (!confirm('Replace everything on this phone with the backup?')) return
      setData(sanitizeData(j)); say('Backup restored')
    } catch { say('That file is not an EveryMVR backup') }
    e.target.value = ''
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-2xl border border-line bg-white p-4">
        <h2 className="mb-2 font-display text-lg font-bold">Look</h2>
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 rounded-xl bg-foam p-1 text-[14px]">
          {[['system', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => (
            <button key={v} role="radio" aria-checked={theme === v} onClick={() => setTheme(v)} className={`min-h-[44px] rounded-lg ${theme === v ? 'bg-white font-bold shadow-sm' : 'text-ink-soft'}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-line bg-white p-4">
        <h2 className="mb-2 font-display text-lg font-bold">Income for {monthLabel(month)}</h2>
        <IncomeEditor s={s} month={month} updatePlan={updatePlan} say={say} />
        <div className="mt-4" />
        <Field label="Starter emergency fund goal (MVR)">
          <div className="flex gap-2">
            <input maxLength={14} className="input num flex-1" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
            <button className="rounded-xl bg-ink px-4 font-bold text-white" onClick={() => { setData((d) => ({ ...d, fund: { ...(d.fund || {}), saved: d.fund?.saved || 0, target: Number(target) || 0 } })); say('Goal saved') }}>Save</button>
          </div>
        </Field>
      </div>

      <div className="rounded-2xl border border-line bg-white p-4">
        <h2 className="font-display text-lg font-bold">Log from a bank SMS in one tap</h2>
        <p className="mt-1 text-[14px] text-ink-soft">
          Open this app with the message added to the link and the Add expense screen opens already filled in:
        </p>
        <p className="mt-2 rounded-lg bg-foam px-3 py-2 text-[13px] break-all">{window.location.origin}/?sms=<span className="text-ink-soft">[message text]</span></p>
        <p className="mt-2 text-[14px] text-ink-soft">
          iPhone: in Shortcuts, make an automation for messages containing “was processed” that opens this link with the message. Android: once installed, share an SMS to EveryMVR.
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-white p-4">
        <h2 className="font-display text-lg font-bold">Your data</h2>
        <p className="mt-1 text-[14px] text-ink-soft">Everything is stored only on this device, in this browser. Download a backup now and then; restore it to move to a new phone.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={exportJson} className="rounded-xl border border-ink py-2.5 font-bold">Download backup</button>
          <button onClick={() => fileRef.current?.click()} className="rounded-xl border border-ink py-2.5 font-bold">Restore backup</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importJson} />
      </div>

      <button
        className="py-2 text-coral"
        onClick={() => { if (confirm('Delete all budgets, expenses and debts on this device? This cannot be undone.')) { setData(structuredClone(STARTER)); say('Everything deleted') } }}
      >
        Delete all data on this device
      </button>
      <p className="text-center text-[12px] text-ink-soft">EveryMVR · version {__BUILD__}</p>
    </section>
  )
}

/* ---------- shared bits ---------- */
function Sheet({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sheet-in max-h-[88dvh] w-full max-w-[520px] overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <button onClick={onClose} className="h-9 w-9 rounded-full bg-foam text-ink-soft" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}
const Field = ({ label, children }) => (
  <label className="mb-3 block">
    <span className="mb-1 block text-[13px] text-ink-soft">{label}</span>
    {children}
  </label>
)
