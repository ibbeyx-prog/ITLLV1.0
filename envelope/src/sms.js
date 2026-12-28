// Parses BML-style card SMS:
// "Transaction from 1234 on 01/01/27 at 12:00:00 for MVR100.00 at EXAMPLE SHOP was processed. Reference No:000000000000, Approval Code:000000." (made-up example)
const TX = /Transactions? from \d+ on (\d{2})\/(\d{2})\/(\d{2,4}) at (\d{2}:\d{2}:\d{2}) for ([A-Z]{3})\s?([\d,]+(?:\.\d+)?) at ([\s\S]+?)\s+was processed\.?\s*Reference No:\s*(\d+)/gi

const titleCase = (s) =>
  s.replace(/\s+/g, ' ').trim().replace(/['’]$/, '')
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Ma|Mas|Pvt|Ltd|Mwsc|Stelco|Jj|J J)\b/g, (m) => (['Mwsc', 'Stelco'].includes(m) ? m.toUpperCase() : m))

export function parseSms(text) {
  const found = []
  const otp = /one time password|\bOTP\b/i.test(text)
  let m
  TX.lastIndex = 0
  while ((m = TX.exec(text))) {
    const [, dd, mm, yy, time, currency, amt, merchant, ref] = m
    const year = yy.length === 2 ? '20' + yy : yy
    found.push({
      date: `${year}-${mm}-${dd}`,
      time,
      currency: currency.toUpperCase(),
      amount: Number(amt.replace(/,/g, '')),
      merchant: titleCase(merchant),
      ref,
    })
  }
  return { found, otp }
}

// "Groceries 432/-" or "432" → amount
export function parseManual(text) {
  const m = text.match(/([\d,]+(?:\.\d+)?)\s*(?:\/-)?/)
  return m ? Number(m[1].replace(/,/g, '')) : null
}
