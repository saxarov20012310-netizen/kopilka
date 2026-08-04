// Граничные окна: дедлайн внутри месяца, пустой пул, просрочка, отрицательный месяц,
// фолбэк ставок из skazka, устаревший снимок, кламп прогноза срока.
import {
  calcAllocation,
  calcMonthPace,
  calcMonthEarnings,
  calcProgress,
  calcStrategy,
} from '../src/utils/calc.ts'
import { TODAY, mkState, tx, makeAssert } from './fixture.mjs'

const { A, done } = makeAssert('WINDOW-EDGES')

// ── W1. Дедлайн внутри текущего месяца: окно обрезано, аванс 20-го не считается.
const w1 = mkState({ before: 101000, goal: { deadline: '2026-08-18' } })
const mp1 = calcMonthPace(w1, TODAY)
const a1 = calcAllocation(w1, TODAY)
A('W1 окно до 18 августа', mp1.windowEnd === '2026-08-18', mp1.windowEnd)
A('W1 дней 15', mp1.daysLeft === 15, mp1.daysLeft)
A('W1 аванса нет', a1.events.every((e) => e.source !== 'advance'))
A('W1 смен 9', a1.shiftsLeft === 9, a1.shiftsLeft)
A('W1 Σ = min(remaining, pool)', a1.events.reduce((s, e) => s + e.suggestedTotal, 0) === Math.min(a1.remaining, a1.pool))

// ── W2. Пул пуст в конце месяца → окно сдвигается на следующий.
const w2 = mkState({ before: 122000, settings: { shiftsPerMonth: 0 } })
const a2 = calcAllocation(w2, '2026-08-31')
A('W2 окно сдвинуто', a2.windowIsNextMonth === true)
A('W2 месяц сентябрь', a2.monthPrep === 'сентябре', a2.monthPrep)
A('W2 конец окна 30.09', a2.windowEnd === '2026-09-30', a2.windowEnd)
A('W2 норма 122 000', a2.needed === 122000, a2.needed)
A('W2 зарплата 4 сентября', a2.events.find((e) => e.source === 'salary').date === '2026-09-04')
A('W2 аванс 18 сентября', a2.events.find((e) => e.source === 'advance').date === '2026-09-18')
A('W2 пул 37 000', a2.pool === 37000, a2.pool)
A('W2 доля конечна', Number.isFinite(a2.share))
A('W2 status impossible', a2.status === 'impossible', a2.status)

// ── W3. Пул пуст и до дедлайна поступлений уже не будет.
const w3 = mkState({ before: 122000, goal: { deadline: '2026-08-31' }, settings: { shiftsPerMonth: 0 } })
const a3 = calcAllocation(w3, '2026-08-31')
A('W3 status impossible', a3.status === 'impossible', a3.status)
A('W3 событий нет', a3.events.length === 0)
A('W3 нехватка = остаток', a3.shortfall === a3.remaining)
A('W3 без NaN', [a3.share, a3.shortfall, a3.perDay].every(Number.isFinite))

// ── W4. Просроченный дедлайн.
const w4 = mkState({ before: 50000, goal: { deadline: '2026-07-01' } })
const mp4 = calcMonthPace(w4, TODAY)
const a4 = calcAllocation(w4, TODAY)
A('W4 mp overdue', mp4.status === 'overdue', mp4.status)
A('W4 alloc overdue', a4.status === 'overdue', a4.status)
A('W4 нормы нет', mp4.needed === 0 && a4.needed === 0)
A('W4 событий нет', a4.events.length === 0)
A('W4 доля 0', a4.share === 0 && a4.shortfall === 0)

// ── W5. Цель ещё не стартовала.
const w5 = mkState({ goal: { startDate: '2026-09-10' } })
const mp5 = calcMonthPace(w5, TODAY)
const a5 = calcAllocation(w5, TODAY)
A('W5 notStarted', mp5.status === 'notStarted', mp5.status)
A('W5 нормы нет', mp5.needed === 0)
A('W5 percent 0', mp5.percent === 0)
A('W5 alloc notStarted', a5.status === 'notStarted', a5.status)

// ── W6. Из копилки сняли больше, чем положили: норма растёт на снятое.
const w6 = mkState({
  before: 101000,
  thisMonth: [tx(5000, '2026-08-02'), tx(20000, '2026-08-03', { kind: 'expense', category: 'goal' })],
})
const mp6 = calcMonthPace(w6, TODAY)
A('W6 savedRaw −15 000', mp6.savedRaw === -15000, mp6.savedRaw)
A('W6 saved 0', mp6.saved === 0)
A('W6 percent 0', mp6.percent === 0)
A('W6 remaining 98 000', mp6.remaining === 98000, mp6.remaining)

// ── W7. Операция с будущей датой внутри месяца учитывается везде одинаково.
const w7 = mkState({ before: 101000, thisMonth: [tx(10000, '2026-08-20')] })
A('W7 в общем балансе', calcProgress(w7, TODAY).saved === 111000)
A('W7 в месяце', calcMonthPace(w7, TODAY).saved === 10000)

// ── W8. Ставки не заданы — берём фолбэк из skazka.
const w8 = mkState({
  before: 101000,
  settings: { shiftsPerMonth: 0, tipsPerShift: 0 },
  skazka: { fetchedAt: 0, shiftsPerMonth: 12, avgTips: 2500, monthShifts: [], monthTips: 0 },
})
const a8 = calcAllocation(w8, TODAY)
const tips8 = a8.events.find((e) => e.source === 'tips')
A('W8 событие смен есть', !!tips8)
A('W8 ставка 2 500', tips8.expected === 2500, tips8.expected)
A('W8 смен 11', tips8.count === 11, tips8.count)

// ── W9. skazka отсутствует — расчёт не падает.
const w9 = mkState({ before: 101000 })
const a9 = calcAllocation(w9, TODAY)
A('W9 смены из настроек', a9.events.find((e) => e.source === 'tips').count > 0)

// ── W10. Устаревший снимок: смены прошлого месяца и дубли не идут в «Получено».
const w10 = mkState({
  before: 101000,
  skazka: {
    fetchedAt: 0,
    shiftsPerMonth: 18,
    avgTips: 2900,
    monthShifts: [
      { id: 1, date: '2026-07-31', tips: 3000 },
      { id: 2, date: '2026-08-02', tips: 2500 },
      { id: 2, date: '2026-08-02', tips: 2500 },
    ],
    monthTips: 8000,
  },
})
const e10 = calcMonthEarnings(w10, TODAY)
A('W10 смена июля не в счёт', e10.shiftsCount === 1, e10.shiftsCount)
A('W10 дубль схлопнут', e10.items.filter((i) => i.kind === 'shift').length === 1)
A('W10 topUp = норма месяца', e10.topUp === calcMonthPace(w10, TODAY).remaining)
A('W10 ожидается учитывает смены', e10.expectedShifts > 0 && e10.expected > 25000)

// ── W11. Норма откладывания 0 — прогноз срока невозможен.
const w11 = mkState({ before: 101000, settings: { savingRate: 0 } })
const s11 = calcStrategy(w11, TODAY)
A('W11 срока нет', s11.realisticDate === null)
A('W11 verdict unreal', s11.verdict === 'unreal', s11.verdict)

// ── W12. Крошечный темп — прогноз клампится, а не уезжает в тысячелетия.
const w12 = mkState({
  before: 0,
  settings: { salaryAmount: 100, advanceAmount: 0, shiftsPerMonth: 0, tipsPerShift: 0, savingRate: 0.01 },
})
const s12 = calcStrategy(w12, TODAY)
A('W12 срока нет', s12.realisticDate === null, s12.realisticDate)
A('W12 verdict unreal', s12.verdict === 'unreal', s12.verdict)

// ── W15. Первый месяц цели: переносить не с чего, подпись «запас с июля» не показываем.
const w15 = mkState({ before: 60000, goal: { startDate: '2026-08-10' } })
const mp15 = calcMonthPace(w15, TODAY)
A('W15 первый месяц помечен', mp15.firstMonth === true)
A('W15 норма считается от старта цели', mp15.needed === Math.max(0, mp15.base + mp15.carry))
const w15b = mkState({ before: 101000 })
A('W15 обычный месяц не первый', calcMonthPace(w15b, TODAY).firstMonth === false)

// ── W13. Сдвиг дедлайна уменьшает перенос: «долг частично прощён».
const w13 = mkState({ before: 90000 })
const before13 = calcMonthPace(w13, TODAY)
const moved = { ...w13, goals: [{ ...w13.goals[0], deadline: '2027-06-18' }] }
const after13 = calcMonthPace(moved, TODAY)
A('W13 перенос уменьшился', after13.carry < before13.carry, `${after13.carry} vs ${before13.carry}`)
A('W13 норма уменьшилась', after13.needed < before13.needed)

// ── W16. Норма перекрыта запасом: разбор «база + перенос = итого» показывать нельзя.
const w16 = calcMonthPace(mkState({ before: 400000 }), TODAY)
A('W16 норма 0 при большом запасе', w16.needed === 0)
A('W16 статус active', w16.status === 'active')
A('W16 разбор не сходится — значит скрыт', w16.base + w16.carry !== w16.needed, `${w16.base}+${w16.carry}`)
A('W16 запас отрицательный', w16.carry < 0)
// Условие показа разбора на экранах: needed > 0 (иначе таблица не сходится).
const showCarry = (m) => m.status === 'active' && m.needed > 0 && Math.abs(m.carry) >= 500 && !m.firstMonth
A('W16 разбор скрыт', showCarry(w16) === false)
A('W16 при норме > 0 разбор сходится', (() => { const m = calcMonthPace(mkState({ before: 101000 }), TODAY); return showCarry(m) && m.base + m.carry === m.needed })())

// ── W17. Цель достигнута / дедлайн прошёл: нормы нет, разбор скрыт.
const w17a = calcMonthPace(mkState({ before: 464000 }), TODAY)
const w17b = calcMonthPace(mkState({ before: 200000, goal: { deadline: '2026-07-20' } }), TODAY)
A('W17 reached — разбор скрыт', showCarry(w17a) === false && w17a.needed === 0)
A('W17 overdue — разбор скрыт', showCarry(w17b) === false && w17b.needed === 0)

// ── W18. Отложил из прошлых денег: это не перерасход.
const w18 = mkState({ before: 101000, thisMonth: [tx(3000, '2026-08-02')] })
const e18 = calcMonthEarnings(w18, '2026-08-04') // зарплата 5-го ещё не пришла
A('W18 получено 0', e18.received === 0)
A('W18 перерасхода нет', e18.overspent === 0)
A('W18 отложено из прошлых денег', e18.savedFromCarry === 3000, e18.savedFromCarry)
A('W18 свободно в минусе', e18.free === -3000)

// ── W19. Настоящий перерасход виден отдельно.
const w19 = mkState({
  before: 101000,
  thisMonth: [tx(40000, '2026-08-06', { kind: 'expense', category: 'spending' })],
})
const e19 = calcMonthEarnings(w19, '2026-08-06') // зарплата 5 августа пришла
A('W19 получено 25 000', e19.received === 25000, e19.received)
A('W19 перерасход 15 000', e19.overspent === 15000, e19.overspent)
A('W19 свободно после нормы 0', e19.freeAfterGoal === 0)

// ── W20. «Свободно после нормы» не обещает потратить то, что нужно копилке.
const w20 = mkState({ before: 90000 })
const e20 = calcMonthEarnings(w20, TODAY)
A('W20 freeAfterGoal ≤ free', e20.freeAfterGoal <= Math.max(0, e20.free))
A('W20 нехватку резервируем', e20.freeAfterGoal === Math.max(0, e20.free - calcAllocation(w20, TODAY).shortfall))

done()
