// Раскладка месячной нормы по поступлениям: инвариант суммы, клампы, статусы.
import { calcAllocation, calcMonthPace, calcProgress, calcPlan } from '../src/utils/calc.ts'
import { TODAY, mkState, tx, makeAssert } from './fixture.mjs'

const { A, done } = makeAssert('ALLOCATION')

const sum = (arr, f) => arr.reduce((acc, x) => acc + f(x), 0)
const by = (alloc, source) => alloc.events.find((e) => e.source === source)

// ── A1. Запас с прошлого месяца: carry < 0, норма меньше базовой.
const s1 = mkState({ before: 135000, thisMonth: [tx(4000, '2026-08-02')] })
const mp1 = calcMonthPace(s1, TODAY)
const a1 = calcAllocation(s1, TODAY)
A('A1 carry = −13 000', mp1.carry === -13000, mp1.carry)
A('A1 base = 62 000', mp1.base === 62000, mp1.base)
A('A1 needed = 49 000', mp1.needed === 49000, mp1.needed)
A('A1 remaining = 45 000', mp1.remaining === 45000, mp1.remaining)
A('A1 pool = 83 400', a1.pool === 83400, a1.pool)
A('A1 Σ = 45 000', sum(a1.events, (e) => e.suggestedTotal) === 45000, sum(a1.events, (e) => e.suggestedTotal))
A('A1 зарплата 13 489', by(a1, 'salary').suggestedTotal === 13489, by(a1, 'salary').suggestedTotal)
A('A1 аванс 6 475', by(a1, 'advance').suggestedTotal === 6475, by(a1, 'advance').suggestedTotal)
A('A1 чай 25 036', by(a1, 'tips').suggestedTotal === 25036, by(a1, 'tips').suggestedTotal)
A('A1 за смену 1 565', by(a1, 'tips').suggested === 1565, by(a1, 'tips').suggested)
A('A1 смен 16', a1.shiftsLeft === 16, a1.shiftsLeft)
A('A1 выплат 2', a1.paymentsLeft === 2, a1.paymentsLeft)
A('A1 status tight', a1.status === 'tight', a1.status)

// ── A2. Недобор прошлого месяца переехал: carry > 0.
const s2 = mkState({ before: 101000 })
const mp2 = calcMonthPace(s2, TODAY)
const a2 = calcAllocation(s2, TODAY)
A('A2 carry = 21 000', mp2.carry === 21000, mp2.carry)
A('A2 needed = 83 000', mp2.needed === 83000, mp2.needed)
A('A2 shortfall = 0', a2.shortfall === 0, a2.shortfall)
A('A2 Σ = 83 000', sum(a2.events, (e) => e.suggestedTotal) === 83000)
A('A2 status tight', a2.status === 'tight', a2.status)

// ── A3. Месяц физически не закрыть: долг больше всего дохода окна.
const s3 = mkState({ before: 90000 })
const mp3 = calcMonthPace(s3, TODAY)
const a3 = calcAllocation(s3, TODAY)
A('A3 needed = 94 000', mp3.needed === 94000, mp3.needed)
A('A3 shortfall = 10 600', a3.shortfall === 10600, a3.shortfall)
A('A3 status impossible', a3.status === 'impossible', a3.status)
A('A3 share = 1', a3.share === 1, a3.share)
A('A3 отдаём всё', a3.events.every((e) => e.suggestedTotal === e.expectedTotal))
A('A3 за смену 2 900', by(a3, 'tips').suggested === 2900, by(a3, 'tips').suggested)
A('A3 смен сверх графика 4', a3.shiftsToCover === 4, a3.shiftsToCover)

// ── A4. Норма месяца закрыта.
const s4 = mkState({ before: 135000, thisMonth: [tx(49000, '2026-08-03')] })
const a4 = calcAllocation(s4, TODAY)
A('A4 status met', a4.status === 'met', a4.status)
A('A4 событий нет', a4.events.length === 0)
A('A4 remaining 0', a4.remaining === 0)

// ── A5. Цель достигнута.
const s5 = mkState({ before: 464000 })
const a5 = calcAllocation(s5, TODAY)
A('A5 status reached', a5.status === 'reached', a5.status)
A('A5 событий нет', a5.events.length === 0)
A('A5 needed 0', a5.needed === 0)

// ── A6/A7/A8. Инварианты по всем сценариям.
for (const [name, st, al] of [['A1', s1, a1], ['A2', s2, a2], ['A3', s3, a3], ['A4', s4, a4], ['A5', s5, a5]]) {
  const total = sum(al.events, (e) => e.suggestedTotal)
  A(`${name}: Σ = min(remaining, pool)`, total === Math.min(al.remaining, al.pool), `${total} vs ${Math.min(al.remaining, al.pool)}`)
  A(`${name}: не больше поступления`, al.events.every((e) => e.suggestedTotal <= e.expectedTotal && e.suggested <= e.expected))
  A(
    `${name}: без NaN/Infinity`,
    [al.remaining, al.pool, al.shortfall, al.perDay, al.share].every(Number.isFinite),
    JSON.stringify({ share: al.share, pool: al.pool })
  )
  // A9: раскладка считает ровно то же число, что карта месяца.
  if (!al.windowIsNextMonth && al.status !== 'overdue') {
    A(`${name}: сходится с картой месяца`, calcMonthPace(st, TODAY).remaining === al.remaining)
  }
}

// ── A10. Ближайшая контрольная точка Плана = норма месяца.
const plan1 = calcPlan(s1, TODAY)
const diff = plan1[0].amount - calcProgress(s1, TODAY).saved
A('A10 точка плана = остаток нормы', diff === mp1.remaining, `${diff} vs ${mp1.remaining}`)
// Та же сверка на «неровных» числах, где округление реально расходилось.
const rough = mkState({ before: 100000, goal: { startDate: '2026-06-01' }, thisMonth: [tx(12000, '2026-08-02')] })
const mpR = calcMonthPace(rough, TODAY)
const diffR = calcPlan(rough, TODAY)[0].amount - calcProgress(rough, TODAY).saved
A('A10 точка плана сходится и на дробях', diffR === mpR.remaining, `${diffR} vs ${mpR.remaining}`)
A('A10 разбор сходится', mpR.base + mpR.carry === mpR.needed, `${mpR.base}+${mpR.carry} vs ${mpR.needed}`)
A('A10 точки помесячно', plan1[0].label === 'Август', plan1[0].label)
A('A10 финиш последний', plan1[plan1.length - 1].label === 'Финиш — вся цель')
A('A10 финиш = вся цель', plan1[plan1.length - 1].amount === 464000)

// ── A11. События отсортированы по дате.
A('A11 сортировка по дате', a1.events.every((e, i, arr) => i === 0 || arr[i - 1].date <= e.date))

done(`| норма ${mp1.needed} = база ${mp1.base} ${mp1.carry < 0 ? '−' : '+'} ${Math.abs(mp1.carry)}, пул ${a1.pool}`)
