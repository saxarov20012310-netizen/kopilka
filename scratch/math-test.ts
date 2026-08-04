// Проверка математики заработка/стратегии на реальных данных (2026-07-08).
import { calcMonthEarnings, calcStrategy, calcProgress, calcMonthPace } from '../src/utils/calc'
import { paydayInMonth } from '../src/utils/date'
import type { AppState } from '../src/types/models'

const state: AppState = {
  goals: [{ id: 'g1', title: 'Моя цель', target: 464_000, deadline: '2027-01-18', startDate: '2026-07-01', celebratedPct: 0 }],
  activeGoalId: 'g1',
  settings: {
    salaryAmount: 25_000, advanceAmount: 12_000,
    salaryDay: 5, advanceDay: 20, savingRate: 0.4,
    shiftsPerMonth: 18, tipsPerShift: 2_900,
  },
  transactions: [
    { id: 'a', kind: 'income', amount: 2_000, date: '2026-07-06', category: 'tips', counts: true, createdAt: 1, goalId: 'g1' },
    { id: 'b', kind: 'expense', amount: 500, date: '2026-07-07', category: 'spending', counts: true, createdAt: 2 },
  ],
  onboarded: true,
  skazka: {
    fetchedAt: 0, shiftsPerMonth: 18, avgTips: 2_900,
    monthShifts: [
      { id: 112, date: '2026-07-04', tips: 1800 },
      { id: 117, date: '2026-07-05', tips: 3200 },
      { id: 119, date: '2026-07-06', tips: 1100 },
    ],
    monthTips: 6_100,
  },
}

// Фиксированная дата: тест не должен зависеть от реального «сегодня».
const TODAY = '2026-07-08'

const e = calcMonthEarnings(state, TODAY)
const s = calcStrategy(state, TODAY)
const p = calcProgress(state, TODAY)
const mp = calcMonthPace(state, TODAY)

console.log('— даты выплат июля:')
console.log('  зарплата 5 июля (2026-07-05 вс → сдвиг на пт 3-е?):', paydayInMonth(5, '2026-07-08'))
console.log('  аванс 20 июля:', paydayInMonth(20, '2026-07-08'))

console.log('— заработок июля:')
for (const it of e.items) console.log(`  ${it.date} ${it.title} (${it.sub}) ${it.amount} ${it.received ? 'ПОЛУЧЕНО' : 'ожидается'}`)
console.log('  получено:', e.received, '| ожидается:', e.expected)
console.log('  отложено в июле:', e.savedThisMonth, '| доля:', (e.savedShare * 100).toFixed(1) + '%')
console.log('  требуемая доля:', (Math.min(1, s.requiredShare) * 100).toFixed(1) + '%', '| доложить:', e.topUp)

// Ассерты
const assert = (name: string, cond: boolean) => { if (!cond) { console.error('FAIL:', name); process.exit(1) } }
// 5 июля 2026 — воскресенье → выплата в пятницу 3 июля
assert('зарплата сдвинута на 3 июля', paydayInMonth(5, '2026-07-08') === '2026-07-03')
// получено = зарплата 25000 (3 июля прошло) + чай 1800+3200+1100 = 31100; аванс 20-го ещё не был
assert('получено = 31100', e.received === 31_100)
// ожидается = аванс 12000 + зарплата за июль 25000 (5 августа) + чай оставшихся смен
assert('ожидается = выплаты + чай смен', e.expected === 37_000 + e.expectedShifts * 2_900)
assert('оставшихся смен 14', e.expectedShifts === 14)
// отложено = 2000 (расход мимо копилки не влияет)
assert('отложено = 2000', e.savedThisMonth === 2_000)
// доля = 2000/31100 ≈ 6.4%
assert('доля ≈ 6.4%', Math.abs(e.savedShare - 2000 / 31100) < 1e-9)
// доложить = ровно остаток нормы месяца (одна модель чисел, не доля из стратегии)
assert('topUp = остаток нормы месяца', e.topUp === mp.remaining)
assert('норма месяца сложилась из базы и переноса', mp.needed === Math.max(0, mp.base + mp.carry))
// бюджет: потрачено = 500 (расход 'b'), свободно = 31100 − 2000 − 500 = 28600
console.log('  потрачено:', e.spentThisMonth, '| свободно:', e.free)
assert('потрачено = 500', e.spentThisMonth === 500)
assert('свободно = 28600', e.free === 31_100 - 2_000 - 500)
// зарплата за июль ожидается 5 августа (среда — без сдвига)
assert('зарплата за июль → 5 августа', e.items.some(i => i.sub.includes('июль') && i.date === '2026-08-05' && !i.received))
// стратегия: приток > 0, доля 0..1
assert('стратегия конечна', Number.isFinite(s.requiredShare) && s.requiredShare > 0)
assert('осталось = цель − отложено', p.remaining === 464_000 - 2_000)
console.log('\nALL MATH OK ✓')

// Прогноз реального срока
import { addMonths, formatMonthYear } from '../src/utils/date'
console.log('\n— прогноз срока:')
console.log('  вердикт:', s.verdict, '| в месяц реально:', s.monthlyAchievable, '| реальный срок:', s.realisticDate, s.realisticDate && '('+formatMonthYear(s.realisticDate)+')')
// monthlyAchievable = (25000+12000+18*2900)*0.4 = 89200*0.4 = 35680
assert('monthlyAchievable = 35680', s.monthlyAchievable === Math.round((25000+12000+18*2900)*0.4))
// realisticDate = TODAY + ceil((464000−2000)/35680) = ceil(12.95) = 13 мес
assert('realisticDate = TODAY+13мес', s.realisticDate === addMonths(TODAY, Math.ceil((464000-2000)/35680)))
// цель на грани при норме 40% — вердикт tight (нужно ~83% > 40%)
assert('вердикт tight', s.verdict === 'tight')
console.log('\nALL PROJECTION OK ✓')

// ── Миграция и мультицели ──
import { activeGoal } from '../src/utils/storage'
import type { Goal } from '../src/types/models'
// две цели, накопления раздельно по goalId
const twoGoals: AppState = {
  ...state,
  goals: [
    { id: 'g1', title: 'Мечта', target: 464_000, deadline: '2027-01-18', startDate: '2026-07-01', celebratedPct: 0 },
    { id: 'g2', title: 'Отпуск', target: 100_000, deadline: '2026-12-01', startDate: '2026-07-01', celebratedPct: 0 },
  ],
  activeGoalId: 'g2',
  transactions: [
    { id: 't1', kind: 'income', amount: 30_000, date: '2026-07-06', category: 'other', counts: true, createdAt: 1, goalId: 'g1' },
    { id: 't2', kind: 'income', amount: 12_000, date: '2026-07-06', category: 'other', counts: true, createdAt: 2, goalId: 'g2' },
  ],
}
const pG2 = calcProgress(twoGoals, TODAY)
console.log('\n— мультицели: активна Отпуск (g2, цель 100к, отложено 12к) —')
console.log('  saved:', pG2.saved, '| remaining:', pG2.remaining, '| active:', activeGoal(twoGoals).title)
assert('копилка g2 = 12000 (не смешивается с g1)', pG2.saved === 12_000)
assert('remaining g2 = 88000', pG2.remaining === 88_000)
assert('активна цель Отпуск', activeGoal(twoGoals).title === 'Отпуск')
// переключение активной на g1 → её копилка 30000
const onG1 = calcProgress({ ...twoGoals, activeGoalId: 'g1' }, TODAY)
assert('копилка g1 = 30000', onG1.saved === 30_000)
console.log('  переключились на g1 → saved:', onG1.saved)
console.log('\nALL MULTIGOAL OK ✓')
