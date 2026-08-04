// Общая фикстура для расчётных тестов.
// Цель 464 000 ₽, старт 31 мая 2026, дедлайн 18 января 2027 = 232 дня → ровно 2 000 ₽/день.
// Опорные точки линии плана: 31.07 → 122 000, 31.08 → 184 000, 30.09 → 244 000.

export const TODAY = '2026-08-04'

export const GOAL = {
  id: 'g1',
  title: 'Мечта',
  target: 464000,
  deadline: '2027-01-18',
  startDate: '2026-05-31',
  celebratedPct: 0,
}

export const SETTINGS = {
  salaryAmount: 25000,
  advanceAmount: 12000,
  salaryDay: 5,
  advanceDay: 20,
  savingRate: 0.4,
  shiftsPerMonth: 18,
  tipsPerShift: 2900,
}

let seq = 0
export const tx = (amount, date, opts = {}) => ({
  id: `t${++seq}`,
  kind: opts.kind ?? 'income',
  amount,
  date,
  category: opts.category ?? 'other',
  counts: true,
  createdAt: seq,
  goalId: opts.goalId ?? 'g1',
})

/**
 * Состояние с заданным балансом на начало месяца и операциями текущего месяца.
 * before — одна операция прошлым месяцем; thisMonth — массив операций.
 */
export function mkState({ before = 0, thisMonth = [], goal = {}, settings = {}, skazka = null } = {}) {
  const g = { ...GOAL, ...goal }
  return {
    goals: [g],
    activeGoalId: g.id,
    settings: { ...SETTINGS, ...settings },
    transactions: [
      ...(before ? [tx(before, '2026-06-15')] : []),
      ...thisMonth,
    ],
    onboarded: true,
    skazka,
  }
}

export function makeAssert(name) {
  let count = 0
  return {
    A(label, cond, extra) {
      count++
      if (!cond) {
        console.error(`FAIL [${name}] ${label}${extra != null ? ` — ${extra}` : ''}`)
        process.exit(1)
      }
    },
    done(tail = '') {
      console.log(`${name} OK ✓ (${count} проверок)${tail ? ' ' + tail : ''}`)
    },
  }
}
