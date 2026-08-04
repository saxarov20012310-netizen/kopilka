import { calcMonthPace } from '../src/utils/calc.ts'

// Цель на 464 000 ₽: старт 1 июня 2026, дедлайн 18 января 2027.
const goal = { id: 'g1', title: 'Мечта', target: 464000, deadline: '2027-01-18', startDate: '2026-06-01', celebratedPct: 0 }
const settings = { salaryAmount: 25000, advanceAmount: 12000, salaryDay: 5, advanceDay: 20, savingRate: 0.4, shiftsPerMonth: 18, tipsPerShift: 2900 }

const tx = (id, amount, date, goalId = 'g1', kind = 'income') => ({
  id, kind, amount, date, category: 'other', counts: true, createdAt: 1, goalId,
})

/** state с заданным балансом на начало месяца и отложенным в этом месяце. */
const mk = (before, thisMonth) => ({
  goals: [goal],
  activeGoalId: 'g1',
  settings,
  transactions: [
    tx('before', before, '2026-06-15'),
    ...(thisMonth ? [tx('now', thisMonth, todayIso())] : []),
    // шум: другая цель и расход мимо копилки — в расчёт не идут
    tx('other-goal', 99000, '2026-06-16', 'g2'),
    { id: 'sp', kind: 'expense', amount: 5000, date: '2026-06-17', category: 'spending', counts: true, createdAt: 2 },
  ],
  onboarded: true,
  skazka: null,
})

function todayIso() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const A = (n, c) => { if (!c) { console.error('FAIL:', n); process.exit(1) } }

// A. Недоложил в прошлые месяцы → долг переезжает в этот месяц.
const behind = calcMonthPace(mk(100000, 0))
// B. Переложил сверх плана → запас уменьшает норму этого месяца.
const ahead = calcMonthPace(mk(150000, 0))
// C. Сильно впереди → норма месяца обнуляется.
const far = calcMonthPace(mk(400000, 0))
// D. Тот же долг, но часть уже отложена в этом месяце.
const partial = calcMonthPace(mk(100000, 30000))

console.log(JSON.stringify({ behind, ahead, far, partial }, null, 2))

A('долг > 0 при отставании', behind.carry > 0)
A('запас < 0 при опережении', ahead.carry < 0)
A('needed = base + carry', behind.needed === behind.base + behind.carry)
A('needed = base + carry (запас)', ahead.needed === ahead.base + ahead.carry)
A('база месяца одинакова', behind.base === ahead.base && ahead.base === far.base)
// Перенос ровно на разницу баланса: +50 000 к началу месяца → −50 000 к норме (±1 на округлении).
A('перенос ровно на разницу', Math.abs((behind.needed - ahead.needed) - 50000) <= 1)
A('норма не уходит в минус', far.needed === 0 && far.met === true)
A('remaining = needed − saved', partial.remaining === Math.max(0, partial.needed - 30000))
A('saved этого месяца = 30 000', partial.saved === 30000)
A('percent 0..100', [behind, ahead, far, partial].every((m) => m.percent >= 0 && m.percent <= 100))
A('perDay добивает норму', behind.perDay * behind.daysLeft >= behind.remaining)
A('прошлый месяц подписан', typeof behind.prevMonthNom === 'string' && typeof behind.prevMonthGen === 'string')

// E. Цель достигнута → нормы нет.
const done = calcMonthPace(mk(464000, 0))
A('цель достигнута → needed 0', done.needed === 0 && done.met === true)

console.log(
  `\nMONTHPACE OK ✓ база=${behind.base} | долг=${behind.carry} → норма=${behind.needed} | запас=${ahead.carry} → норма=${ahead.needed}`
)
