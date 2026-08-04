// Одна модель чисел: линия плана цели (plannedByDate) → норма месяца (calcMonthPace)
// → раскладка нормы по поступлениям окна (calcAllocation).
// Рекомендации в рублях берутся ТОЛЬКО отсюда.
// calcStrategy отвечает за срок и достижимость, а не за суммы.
//
// Все расчёты принимают необязательный `today` — чтобы тесты не зависели от
// реальной даты. Внутренние вызовы обязаны его пробрасывать.
import type { AppState, Transaction, IncomeSource } from '../types/models'
import {
  daysBetween,
  todayISO,
  addDays,
  addMonths,
  paydayInMonth,
  monthNameNom,
  monthNameGen,
  monthNamePrep,
  fromISO,
  toISO,
} from './date'
import { activeGoal } from './storage'

export interface Progress {
  saved: number
  remaining: number
  percent: number // 0..100
  daysLeft: number
  overdue: boolean
  reached: boolean
}

/**
 * Влияет ли операция на баланс копилки.
 * Поступления — зачисляются; из расходов баланс уменьшает только «Из копилки»
 * (category 'goal'). Обычная трата — просто журнал «потратил вместо того,
 * чтобы отложить»: деньги шли мимо копилки, баланс не трогаем.
 */
export function affectsSavings(t: Transaction): boolean {
  if (!t.counts) return false
  return t.kind === 'income' || t.category === 'goal'
}

/**
 * Накоплено = поступления − списания «Из копилки».
 * Если задан goalId — считаем только по этой цели (у каждой цели своя копилка).
 */
export function calcSaved(transactions: Transaction[], goalId?: string): number {
  return transactions.reduce((acc, t) => {
    if (!affectsSavings(t)) return acc
    if (goalId != null && t.goalId !== goalId) return acc
    return acc + (t.kind === 'income' ? t.amount : -t.amount)
  }, 0)
}

export function calcProgress(state: AppState, today = todayISO()): Progress {
  const goal = activeGoal(state)
  const saved = calcSaved(state.transactions, goal.id)
  const target = goal.target
  const remaining = Math.max(0, target - saved)
  const percent = target > 0 ? Math.min(100, (saved / target) * 100) : 0
  const daysLeft = daysBetween(today, goal.deadline)
  return {
    saved,
    remaining,
    percent,
    daysLeft,
    overdue: daysLeft < 0,
    reached: target > 0 && saved >= target,
  }
}

/** Последний день месяца, в который попадает дата. */
function monthEndOf(iso: string): string {
  const d = fromISO(iso)
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Сколько должно быть накоплено к дате по линейному плану цели:
 * от 0 на старте до target к дедлайну. Клампится в [0, target].
 */
export function plannedByDate(
  goal: { target: number; startDate: string; deadline: string },
  dateISO: string,
  today = todayISO()
): number {
  if (goal.target <= 0) return 0
  const start = goal.startDate || today
  const totalDays = Math.max(1, daysBetween(start, goal.deadline))
  const elapsed = daysBetween(start, dateISO)
  if (elapsed <= 0) return 0
  return Math.min(goal.target, (goal.target * elapsed) / totalDays)
}

export interface MonthWindow {
  /** Первое число текущего месяца. */
  monthStart: string
  /** Последний день текущего месяца. */
  monthEnd: string
  /** Последний день прошлого месяца. */
  prevMonthEnd: string
  /** Конец расчётного окна: конец месяца либо дедлайн, если он раньше. */
  windowEnd: string
  daysInMonth: number
  /** Дней до конца окна включая сегодня, минимум 1. */
  daysLeft: number
}

export function monthWindow(state: AppState, today = todayISO()): MonthWindow {
  const now = fromISO(today)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const monthStart = today.slice(0, 8) + '01'
  const monthEnd = toISO(new Date(now.getFullYear(), now.getMonth(), daysInMonth))
  const prevMonthEnd = addDays(monthStart, -1)
  const deadline = activeGoal(state).deadline
  const windowEnd = deadline < monthEnd ? deadline : monthEnd
  const daysLeft = Math.max(1, daysBetween(today, windowEnd) + 1)
  return { monthStart, monthEnd, prevMonthEnd, windowEnd, daysInMonth, daysLeft }
}

export interface MonthPace {
  /** Название месяца в предложном падеже («августе»). */
  monthName: string
  /** Название месяца в родительном падеже («августа»). */
  monthGen: string
  /** Норма этого месяца с учётом переноса: base + carry (не меньше 0), ₽. */
  needed: number
  /** Ровная норма месяца по плану цели, без переноса, ₽. */
  base: number
  /** Перенос с прошлых месяцев: > 0 — недобор, < 0 — запас. */
  carry: number
  /** Прошлый месяц: имен. падеж («июль») и род. («июля») — для подписи переноса. */
  prevMonthNom: string
  prevMonthGen: string
  /** Первый месяц цели: переносить не с чего, carry — это накопленное до старта. */
  firstMonth: boolean
  /** Отложено в активную цель в этом месяце (для показа, не меньше 0), ₽. */
  saved: number
  /** То же без клампа: меньше нуля, если из копилки сняли больше, чем положили. */
  savedRaw: number
  /** Сколько ещё доложить до нормы месяца, ₽ (0 — норма выполнена). */
  remaining: number
  /** Сколько в день/неделю, чтобы добить норму до конца окна. */
  perDay: number
  perWeek: number
  /** Дней до конца окна (включая сегодня). */
  daysLeft: number
  /** Конец окна: конец месяца либо дедлайн, если он раньше. */
  windowEnd: string
  /** Прогресс к норме месяца, 0..100. */
  percent: number
  /** Норма месяца выполнена. */
  met: boolean
  status: 'notStarted' | 'reached' | 'overdue' | 'active'
}

/**
 * Темп текущего месяца по активной цели с ПЕРЕНОСОМ разницы между месяцами.
 *
 * Норма месяца — не «остаток, размазанный до дедлайна», а догон линии плана:
 * сколько должно быть накоплено к концу этого месяца минус то, что уже есть.
 * Поэтому недоложенное в прошлом месяце целиком переезжает в этот (carry > 0),
 * а переложенное сверх нормы — уменьшает его (carry < 0).
 */
export function calcMonthPace(state: AppState, today = todayISO()): MonthPace {
  const goal = activeGoal(state)
  const prog = calcProgress(state, today)
  const w = monthWindow(state, today)

  // Баланс цели на начало месяца — точка, из которой стартовал этот месяц.
  const savedBefore = state.transactions.reduce((acc, t) => {
    if (!affectsSavings(t) || t.goalId !== goal.id) return acc
    if (t.date >= w.monthStart) return acc
    return acc + (t.kind === 'income' ? t.amount : -t.amount)
  }, 0)

  // Ровная норма месяца по плану и разрыв, накопленный к его началу.
  const plannedNow = plannedByDate(goal, w.monthEnd, today)
  const plannedPrev = plannedByDate(goal, w.prevMonthEnd, today)
  const base = Math.round(plannedNow - plannedPrev)

  const status: MonthPace['status'] = prog.reached
    ? 'reached'
    : prog.overdue
      ? 'overdue'
      : plannedNow === 0
        ? 'notStarted'
        : 'active'

  // Норма — догон линии плана, округляем ОДИН раз: иначе контрольная точка
  // Плана и остаток нормы на Главной разъезжаются на рубль.
  const needed = status === 'active' ? Math.max(0, Math.round(plannedNow - savedBefore)) : 0
  // Перенос — производное от нормы, чтобы разбор «база + перенос = норма» сходился.
  const carry = needed > 0 ? needed - base : Math.round(plannedPrev - savedBefore)

  // Отложено в этом месяце именно в активную цель. Операции с будущей датой
  // внутри месяца учитываем — иначе они входят в общий баланс, но не в месяц.
  const savedRaw = state.transactions.reduce((acc, t) => {
    if (!affectsSavings(t) || t.goalId !== goal.id) return acc
    if (t.date < w.monthStart || t.date > w.monthEnd) return acc
    return acc + (t.kind === 'income' ? t.amount : -t.amount)
  }, 0)
  const saved = Math.max(0, savedRaw)

  const remaining = Math.max(0, needed - savedRaw)
  const perDay = remaining > 0 ? Math.ceil(remaining / w.daysLeft) : 0
  const perWeek = remaining > 0 ? Math.ceil(remaining / Math.max(1, w.daysLeft / 7)) : 0
  const percent =
    needed > 0
      ? Math.min(100, Math.max(0, (savedRaw / needed) * 100))
      : status === 'active'
        ? 100
        : 0

  return {
    monthName: monthNamePrep(today),
    monthGen: monthNameGen(today),
    needed,
    base,
    carry,
    prevMonthNom: monthNameNom(w.prevMonthEnd),
    prevMonthGen: monthNameGen(w.prevMonthEnd),
    firstMonth: plannedPrev === 0,
    saved,
    savedRaw,
    remaining,
    perDay,
    perWeek,
    daysLeft: w.daysLeft,
    windowEnd: w.windowEnd,
    percent,
    met: status === 'active' && remaining === 0,
    status,
  }
}

// ───────────────────────── Раскладка нормы по поступлениям ─────────────────────────

export type AllocationStatus =
  | 'notStarted'
  | 'reached'
  | 'overdue'
  | 'met'
  | 'ok'
  | 'tight'
  | 'impossible'

export interface AllocationEvent {
  source: IncomeSource
  title: string
  /** Для смен — дата ближайшей ожидаемой. */
  date: string
  /** Размер ОДНОГО поступления, ₽. */
  expected: number
  /** Сколько таких ещё придёт в окне. */
  count: number
  expectedTotal: number
  /** Отложить с ОДНОГО поступления, ₽. */
  suggested: number
  /** Отложить со всех поступлений этого источника, ₽. */
  suggestedTotal: number
}

export interface Allocation {
  windowStart: string
  windowEnd: string
  /** Окно сдвинуто на следующий месяц: в текущем поступлений больше нет. */
  windowIsNextMonth: boolean
  /** Месяц окна: предл. («августе»), род. («августа») и вин. («август») падежи. */
  monthPrep: string
  monthGen: string
  monthNom: string
  /** Следующий за окном месяц: род. («сентября») и вин. («сентябрь») падежи. */
  nextMonthGen: string
  nextMonthNom: string
  /** Норма окна, ₽. */
  needed: number
  /** Отложено в окне, ₽. */
  saved: number
  /** Сколько разложить по поступлениям, ₽. */
  remaining: number
  /** Весь ожидаемый доход окна, ₽. */
  pool: number
  /** remaining / pool без клампа: Infinity, если поступлений нет. */
  shareRaw: number
  /** Доля, по которой считаются подсказки: 0..1. */
  share: number
  /** Сколько не покрыть даже отложив весь доход окна, ₽. */
  shortfall: number
  /** Сколько смен сверх графика закрыли бы нехватку. */
  shiftsToCover: number
  events: AllocationEvent[]
  status: AllocationStatus
  shiftsLeft: number
  paymentsLeft: number
  daysLeft: number
  perDay: number
}

/** Эффективные ставки дохода: settings приоритетнее, skazka — фолбэк. */
function incomeRates(state: AppState): { shiftsPerMonth: number; tipsPerShift: number } {
  const { shiftsPerMonth, tipsPerShift } = state.settings
  return {
    shiftsPerMonth: shiftsPerMonth > 0 ? shiftsPerMonth : (state.skazka?.shiftsPerMonth ?? 0),
    tipsPerShift: tipsPerShift > 0 ? tipsPerShift : (state.skazka?.avgTips ?? 0),
  }
}

/** Поступления, физически ожидаемые в окне [from; to] включительно. */
function incomeEventsIn(state: AppState, from: string, to: string): AllocationEvent[] {
  const { salaryAmount, advanceAmount, salaryDay, advanceDay } = state.settings
  const rates = incomeRates(state)
  const events: AllocationEvent[] = []

  const addPayday = (day: number, amount: number, source: IncomeSource, title: string) => {
    if (amount <= 0) return
    // В день выплаты подсказка ещё нужна, поэтому границы включительные.
    const date = paydayInMonth(day, from)
    if (date < from || date > to) return
    events.push({
      source,
      title,
      date,
      expected: amount,
      count: 1,
      expectedTotal: amount,
      suggested: 0,
      suggestedTotal: 0,
    })
  }

  addPayday(salaryDay, salaryAmount, 'salary', 'Зарплата')
  addPayday(advanceDay, advanceAmount, 'advance', 'Аванс')

  if (rates.shiftsPerMonth > 0 && rates.tipsPerShift > 0) {
    const daysInWindow = Math.max(0, daysBetween(from, to) + 1)
    const dim = fromISO(monthEndOf(from)).getDate()
    const count = Math.max(0, Math.round((rates.shiftsPerMonth * daysInWindow) / dim))
    if (count > 0) {
      const step = Math.max(1, Math.round(dim / rates.shiftsPerMonth))
      const nearest = addDays(from, step)
      events.push({
        source: 'tips',
        title: 'Чаевые за смену',
        date: nearest > to ? to : nearest,
        expected: rates.tipsPerShift,
        count,
        expectedTotal: rates.tipsPerShift * count,
        suggested: 0,
        suggestedTotal: 0,
      })
    }
  }

  return events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/**
 * Раскладывает ОСТАТОК МЕСЯЧНОЙ НОРМЫ по поступлениям, которые реально придут
 * до конца окна. Сумма подсказок ровно равна норме — числа на всех экранах
 * сходятся с картой месяца.
 */
export function calcAllocation(state: AppState, today = todayISO()): Allocation {
  const goal = activeGoal(state)
  const prog = calcProgress(state, today)
  const mp = calcMonthPace(state, today)
  const w = monthWindow(state, today)

  const shell = (
    status: AllocationStatus,
    over: Partial<Allocation> = {}
  ): Allocation => ({
    windowStart: today,
    windowEnd: w.windowEnd,
    windowIsNextMonth: false,
    monthPrep: monthNamePrep(w.windowEnd),
    monthGen: monthNameGen(w.windowEnd),
    monthNom: monthNameNom(w.windowEnd),
    nextMonthGen: monthNameGen(addDays(monthEndOf(w.windowEnd), 1)),
    nextMonthNom: monthNameNom(addDays(monthEndOf(w.windowEnd), 1)),
    needed: 0,
    saved: mp.saved,
    remaining: 0,
    pool: 0,
    shareRaw: 0,
    share: 0,
    shortfall: 0,
    shiftsToCover: 0,
    events: [],
    status,
    shiftsLeft: 0,
    paymentsLeft: 0,
    daysLeft: w.daysLeft,
    perDay: 0,
    ...over,
  })

  // ── Ранние выходы: раскладывать нечего.
  if (!goal || goal.target <= 0) return shell('notStarted', { saved: 0 })
  if (mp.status === 'reached') return shell('reached')
  if (mp.status === 'overdue') return shell('overdue', { remaining: prog.remaining })
  if (mp.status === 'notStarted') return shell('notStarted')
  if (mp.remaining === 0) return shell('met', { needed: mp.needed })

  // ── Основной путь.
  let windowStart = today
  let windowEnd = w.windowEnd
  let windowIsNextMonth = false
  let needed = mp.needed
  let saved = mp.saved
  let remaining = mp.remaining
  let events = incomeEventsIn(state, windowStart, windowEnd)
  let pool = events.reduce((acc, e) => acc + e.expectedTotal, 0)

  // ── В этом месяце ловить нечего — считаем на следующий: норма следующего
  //    месяца плюс недобор текущего (он и так переедет по carry).
  if (pool === 0) {
    const nextStart = addDays(w.monthEnd, 1)
    if (nextStart > goal.deadline) {
      return shell('impossible', {
        needed,
        remaining,
        shortfall: remaining,
        shareRaw: Infinity,
        share: 1,
      })
    }
    const nextMonthEnd = monthEndOf(nextStart)
    const nextEnd = goal.deadline < nextMonthEnd ? goal.deadline : nextMonthEnd
    const baseNext = Math.round(
      plannedByDate(goal, nextEnd, today) - plannedByDate(goal, w.monthEnd, today)
    )
    needed = Math.max(0, baseNext + remaining)
    saved = 0
    remaining = needed
    windowStart = nextStart
    windowEnd = nextEnd
    windowIsNextMonth = true
    events = incomeEventsIn(state, windowStart, windowEnd)
    pool = events.reduce((acc, e) => acc + e.expectedTotal, 0)
  }

  const monthPrep = monthNamePrep(windowEnd)
  const monthGen = monthNameGen(windowEnd)
  const monthNom = monthNameNom(windowEnd)
  const nextMonthGen = monthNameGen(addDays(monthEndOf(windowEnd), 1))
  const nextMonthNom = monthNameNom(addDays(monthEndOf(windowEnd), 1))
  const daysLeft = Math.max(
    1,
    daysBetween(today > windowStart ? today : windowStart, windowEnd) + 1
  )
  const perDay = remaining > 0 ? Math.ceil(remaining / daysLeft) : 0
  const rates = incomeRates(state)

  if (pool === 0) {
    return {
      ...shell('impossible'),
      windowStart,
      windowEnd,
      windowIsNextMonth,
      monthPrep,
      monthGen,
      monthNom,
      nextMonthGen,
      nextMonthNom,
      needed,
      saved,
      remaining,
      shortfall: remaining,
      shareRaw: Infinity,
      share: 1,
      shiftsToCover: rates.tipsPerShift > 0 ? Math.ceil(remaining / rates.tipsPerShift) : 0,
      daysLeft,
      perDay,
    }
  }

  const shareRaw = remaining / pool
  const share = Math.min(1, Math.max(0, shareRaw))
  const shortfall = Math.max(0, remaining - pool)
  const toSplit = Math.min(remaining, pool)

  // Метод наибольших остатков: сумма подсказок ровно равна toSplit.
  const raws = events.map((e) => e.expectedTotal * share)
  const totals = raws.map((r) => Math.floor(r))
  const sumFloor = totals.reduce((a, b) => a + b, 0)
  const resid = Math.max(0, Math.min(events.length, toSplit - sumFloor))
  const order = raws
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (let k = 0; k < resid; k++) totals[order[k].i] += 1

  const filled = events.map((e, i) => ({
    ...e,
    suggestedTotal: totals[i],
    // Выплата одна — сумма точная; смены дробим с округлением вверх.
    suggested: e.count === 1 ? totals[i] : Math.ceil(totals[i] / Math.max(1, e.count)),
  }))

  const tips = filled.find((e) => e.source === 'tips')
  const shiftsLeft = tips?.count ?? 0
  const paymentsLeft = filled
    .filter((e) => e.source === 'salary' || e.source === 'advance')
    .reduce((acc, e) => acc + e.count, 0)

  const status: AllocationStatus =
    shortfall > 0 ? 'impossible' : shareRaw > state.settings.savingRate ? 'tight' : 'ok'

  return {
    windowStart,
    windowEnd,
    windowIsNextMonth,
    monthPrep,
    monthGen,
    monthNom,
    nextMonthGen,
    nextMonthNom,
    needed,
    saved,
    remaining,
    pool,
    shareRaw,
    share,
    shortfall,
    shiftsToCover: rates.tipsPerShift > 0 ? Math.ceil(shortfall / rates.tipsPerShift) : 0,
    events: filled,
    status,
    shiftsLeft,
    paymentsLeft,
    daysLeft,
    perDay,
  }
}

export interface PlanDelta {
  /** Сколько должно быть накоплено к сегодняшнему дню по линейному плану. */
  expected: number
  /** Факт − план: > 0 — опережение, < 0 — отставание. */
  delta: number
  status: 'start' | 'ahead' | 'onTrack' | 'behind' | 'reached' | 'overdue'
  /** Сколько добавлять в день, чтобы догнать план (окно до 7 дней). */
  catchUpPerDay: number
}

/** Положение относительно плана: линейная линия от startDate до дедлайна. */
export function calcPlanDelta(state: AppState, today = todayISO()): PlanDelta {
  const { saved, daysLeft, reached, overdue } = calcProgress(state, today)
  const goal = activeGoal(state)
  const target = goal.target
  const start = goal.startDate || today
  const totalDays = Math.max(1, daysBetween(start, goal.deadline))
  const elapsed = Math.min(totalDays, Math.max(0, daysBetween(start, today)))
  const expected = (target * elapsed) / totalDays
  const delta = saved - expected

  // Допуск «в графике»: 1% цели, но не меньше 500 ₽ — чтобы не дёргать статус по мелочи.
  const tolerance = Math.max(500, target * 0.01)
  const catchWindow = Math.max(1, Math.min(7, daysLeft))
  const catchUpPerDay = delta < 0 ? Math.ceil(-delta / catchWindow) : 0

  let status: PlanDelta['status']
  if (reached) status = 'reached'
  else if (overdue) status = 'overdue'
  else if (elapsed <= 2 && saved === 0) status = 'start'
  else if (delta >= tolerance) status = 'ahead'
  else if (delta <= -tolerance) status = 'behind'
  else status = 'onTrack'

  return { expected, delta, status, catchUpPerDay }
}

// ───────────────────────── Заработок месяца ─────────────────────────

export interface EarningItem {
  kind: 'salary' | 'advance' | 'shift'
  title: string
  sub: string
  date: string
  amount: number
  /** Деньги уже на руках (или смена уже отработана). */
  received: boolean
}

export interface MonthEarnings {
  /** Строки: выплаты и смены текущего месяца (полученные и ожидаемые). */
  items: EarningItem[]
  /** Получено в этом месяце (чай отработанных смен + пришедшие выплаты), ₽. */
  received: number
  /** Ещё ожидается в этом месяце: выплаты + чай оставшихся смен, ₽. */
  expected: number
  /** Прогноз оставшихся смен месяца, шт. */
  expectedShifts: number
  /** Отложено в копилку в этом месяце (по всем целям), ₽. */
  savedThisMonth: number
  /** Доля отложенного от полученного (0..1). */
  savedShare: number
  /** Сколько ещё доложить до нормы месяца активной цели, ₽. */
  topUp: number
  /** Потрачено в этом месяце (все расходы), ₽. */
  spentThisMonth: number
  /** Свободно из полученного: получено − отложено − потрачено (может быть < 0). */
  free: number
  /** Свободно после того, как отложена часть нормы, которую не покроют будущие поступления. */
  freeAfterGoal: number
  /** Реальный перерасход: потрачено больше, чем пришло в этом месяце, ₽. */
  overspent: number
  /** Отложено из денег прошлых месяцев (выплаты этого ещё впереди), ₽. */
  savedFromCarry: number
  shiftsCount: number
  tipsTotal: number
}

/**
 * Заработок текущего месяца по кассовому принципу: что реально пришло.
 * Зарплата, пришедшая 5-го ЭТОГО месяца, — за прошлый месяц (так и подписываем);
 * зарплата за текущий месяц придёт ~5-го следующего — показываем как ожидаемую.
 */
export function calcMonthEarnings(state: AppState, today = todayISO()): MonthEarnings {
  const { salaryAmount, advanceAmount, salaryDay, advanceDay } = state.settings
  const monthStart = today.slice(0, 8) + '01'
  const items: EarningItem[] = []

  // Зарплата этого месяца (за прошлый месяц работы).
  const salaryDate = paydayInMonth(salaryDay, today)
  items.push({
    kind: 'salary',
    title: 'Зарплата',
    sub: `за ${monthNameNom(addDays(monthStart, -1))}`,
    date: salaryDate,
    amount: salaryAmount,
    received: salaryDate <= today,
  })

  // Аванс этого месяца.
  const advanceDate = paydayInMonth(advanceDay, today)
  items.push({
    kind: 'advance',
    title: 'Аванс',
    sub: `за ${monthNameNom(today)}`,
    date: advanceDate,
    amount: advanceAmount,
    received: advanceDate <= today,
  })

  // Зарплата ЗА текущий месяц — придёт ~5-го следующего.
  const nextMonthDay = addDays(monthStart, 32)
  const nextSalaryDate = paydayInMonth(salaryDay, nextMonthDay)
  items.push({
    kind: 'salary',
    title: 'Зарплата',
    sub: `за ${monthNameNom(today)} · придёт позже`,
    date: nextSalaryDate,
    amount: salaryAmount,
    received: false,
  })

  // Смены месяца из skazka: чай уже на руках. Снимок может быть устаревшим —
  // берём только смены текущего месяца и схлопываем дубли по id.
  const seen = new Set<number>()
  const shifts = (state.skazka?.monthShifts ?? []).filter((s) => {
    if (s.date < monthStart || s.date > today) return false
    if (seen.has(s.id)) return false
    seen.add(s.id)
    return true
  })
  for (const s of shifts) {
    items.push({
      kind: 'shift',
      title: 'Смена',
      sub: 'чаевые',
      date: s.date,
      amount: Math.round(s.tips),
      received: true,
    })
  }

  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

  const received = items.reduce((acc, it) => acc + (it.received ? it.amount : 0), 0)

  // Ожидается: невыплаченные строки + чай смен, которые ещё предстоит отработать.
  const alloc = calcAllocation(state, today)
  const rates = incomeRates(state)
  const expectedShifts = alloc.windowIsNextMonth ? 0 : alloc.shiftsLeft
  const expected =
    items.reduce((acc, it) => acc + (it.received ? 0 : it.amount), 0) +
    expectedShifts * rates.tipsPerShift

  // Отложено в копилку в этом месяце (поступления в копилку по дате).
  const savedThisMonth = state.transactions.reduce(
    (acc, t) =>
      affectsSavings(t) && t.date >= monthStart && t.date <= today
        ? acc + (t.kind === 'income' ? t.amount : -t.amount)
        : acc,
    0
  )

  // Потрачено в этом месяце — все расходы (реально ушедшие деньги).
  const spentThisMonth = state.transactions.reduce(
    (acc, t) =>
      t.kind === 'expense' && t.date >= monthStart && t.date <= today ? acc + t.amount : acc,
    0
  )

  const savedShare = received > 0 ? Math.max(0, savedThisMonth) / received : 0
  // Доложить — ровно остаток нормы месяца, то же число, что на Главной.
  const topUp = calcMonthPace(state, today).remaining
  const free = received - Math.max(0, savedThisMonth) - spentThisMonth
  // Часть нормы, которую будущие поступления месяца не покроют, придётся взять
  // из уже полученного — только её и резервируем из «свободного».
  const freeAfterGoal = Math.max(0, free - alloc.shortfall)
  // Минус в «свободно» бывает по двум разным причинам, и обвинять в тратах
  // того, кто просто отложил из денег прошлого месяца, нельзя.
  const overspent = Math.max(0, spentThisMonth - received)
  const savedFromCarry = Math.max(
    0,
    Math.max(0, savedThisMonth) - Math.max(0, received - spentThisMonth)
  )

  return {
    items,
    received,
    expected,
    expectedShifts,
    savedThisMonth,
    savedShare,
    topUp,
    spentThisMonth,
    free,
    freeAfterGoal,
    overspent,
    savedFromCarry,
    shiftsCount: shifts.length,
    tipsTotal: state.skazka?.monthTips ?? 0,
  }
}

// ───────────────────────── Достижимость и срок ─────────────────────────

export interface Strategy {
  /** Ожидаемый приток денег до дедлайна: зарплаты + авансы + чаевые, ₽. */
  expectedInflow: number
  /** Какую долю КАЖДОГО поступления надо откладывать, чтобы успеть (0..1+).
   *  Только для вердикта: рубли-рекомендации живут в calcAllocation. */
  requiredShare: number
  /** Сколько событий каждого типа осталось до дедлайна. */
  salaries: number
  advances: number
  shifts: number
  /** Оценка размера выплат. */
  salaryAmount: number
  advanceAmount: number
  /** Траты «мимо копилки» за последние 30 дней — потенциал ускорения. */
  spent30: number
  /** Реалистичность цели при текущем ритме работы. */
  verdict: 'done' | 'easy' | 'fits' | 'tight' | 'unreal'
  /** Сколько реально можно откладывать в месяц при текущей норме, ₽. */
  monthlyAchievable: number
  /** Прогноз даты достижения цели при текущей норме (ISO). null — недостижимо. */
  realisticDate: string | null
}

/** Сколько раз день месяца (зарплата/аванс) встретится в интервале (from, to]. */
function countPaydays(day: number, fromISOStr: string, toISOStr: string): number {
  const from = new Date(fromISOStr + 'T00:00:00')
  const to = new Date(toISOStr + 'T00:00:00')
  if (to <= from) return 0
  let n = 0
  const cur = new Date(from.getFullYear(), from.getMonth(), 1)
  while (cur <= to) {
    const daysInMonth = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate()
    const occ = new Date(cur.getFullYear(), cur.getMonth(), Math.min(day, daysInMonth))
    if (occ > from && occ <= to) n++
    cur.setMonth(cur.getMonth() + 1)
  }
  return n
}

/** Дальше этого горизонта прогноз срока бессмысленен — цель считаем недостижимой. */
const MAX_FORECAST_MONTHS = 120

/**
 * Слой сроков: успеваем ли к дедлайну при текущем ритме и когда реально закроем цель.
 * Суммы к откладыванию здесь НЕ считаются — они берутся из calcAllocation.
 */
export function calcStrategy(state: AppState, today = todayISO()): Strategy {
  const { remaining, daysLeft } = calcProgress(state, today)
  const { salaryAmount, advanceAmount, salaryDay, advanceDay, savingRate } = state.settings
  const rates = incomeRates(state)

  const horizon = Math.max(0, daysLeft)
  const deadline = activeGoal(state).deadline
  const salaries = countPaydays(salaryDay, today, deadline)
  const advances = countPaydays(advanceDay, today, deadline)
  const shifts = Math.round((rates.shiftsPerMonth * horizon) / 30)

  const expectedInflow =
    salaries * salaryAmount + advances * advanceAmount + shifts * rates.tipsPerShift

  const requiredShare = expectedInflow > 0 ? remaining / expectedInflow : Infinity

  // Траты мимо копилки за 30 дней — сколько «утекло» потенциала.
  const cutoff = addDays(today, -30)
  const spent30 = state.transactions.reduce(
    (acc, t) =>
      t.kind === 'expense' && !affectsSavings(t) && t.date > cutoff ? acc + t.amount : acc,
    0
  )

  // Реальный темп: сколько откладываем в месяц при текущей норме → прогноз даты.
  const monthlyIncomeTotal = salaryAmount + advanceAmount + rates.shiftsPerMonth * rates.tipsPerShift
  const monthlyAchievable = Math.round(monthlyIncomeTotal * savingRate)
  const months = monthlyAchievable > 0 ? Math.ceil(remaining / monthlyAchievable) : Infinity
  const realisticDate =
    remaining > 0 && Number.isFinite(months) && months <= MAX_FORECAST_MONTHS
      ? addMonths(today, months)
      : null

  let verdict: Strategy['verdict']
  if (remaining <= 0) verdict = 'done'
  else if (realisticDate === null) verdict = 'unreal'
  else if (requiredShare > 1) verdict = 'unreal'
  else if (requiredShare > savingRate) verdict = 'tight'
  else if (requiredShare > savingRate * 0.6) verdict = 'fits'
  else verdict = 'easy'

  return {
    expectedInflow,
    requiredShare,
    salaries,
    advances,
    shifts,
    salaryAmount,
    advanceAmount,
    spent30,
    verdict,
    monthlyAchievable,
    realisticDate,
  }
}

export interface PlanPoint {
  date: string
  label: string
  amount: number // накопленная сумма к этой дате по плану
}

/**
 * Контрольные точки по той же линии плана: конец каждого месяца и финиш.
 * У ближайшей точки «внести ещё» совпадает с остатком нормы месяца.
 */
export function calcPlan(state: AppState, today = todayISO(), maxPoints = 6): PlanPoint[] {
  const goal = activeGoal(state)
  const prog = calcProgress(state, today)
  if (prog.daysLeft <= 0 || prog.reached || goal.target <= 0) return []

  let dates: string[] = []
  let cur = monthEndOf(today)
  while (cur < goal.deadline) {
    dates.push(cur)
    cur = monthEndOf(addDays(cur, 1))
  }
  dates.push(goal.deadline)

  // Прореживание: первая и последняя точки сохраняются всегда.
  if (dates.length > maxPoints) {
    const step = Math.ceil((dates.length - 1) / (maxPoints - 1))
    const thinned = [dates[0]]
    for (let i = step; i < dates.length - 1; i += step) thinned.push(dates[i])
    thinned.push(dates[dates.length - 1])
    dates = [...new Set(thinned)]
  }

  return dates.map((d) => ({
    date: d,
    label: d === goal.deadline ? 'Финиш — вся цель' : capitalize(monthNameNom(d)),
    amount: d === goal.deadline ? goal.target : Math.round(plannedByDate(goal, d, today)),
  }))
}

/** Точки для мини-графика динамики баланса (накопительно по датам операций). */
export function calcBalanceSeries(transactions: Transaction[]): { date: string; value: number }[] {
  const sorted = [...transactions]
    .filter(affectsSavings)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt))
  let running = 0
  const map = new Map<string, number>()
  for (const t of sorted) {
    running += t.kind === 'income' ? t.amount : -t.amount
    map.set(t.date, running)
  }
  return [...map.entries()].map(([date, value]) => ({ date, value }))
}
