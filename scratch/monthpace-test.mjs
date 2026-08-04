// Норма месяца с переносом разницы: недобор переезжает целиком, запас уменьшает норму.
import { calcMonthPace } from '../src/utils/calc.ts'
import { TODAY, mkState, tx, makeAssert } from './fixture.mjs'

const { A, done } = makeAssert('MONTHPACE')

// A. Недоложил в прошлые месяцы → долг переезжает в этот месяц.
const behind = calcMonthPace(mkState({ before: 100000 }), TODAY)
// B. Переложил сверх плана → запас уменьшает норму этого месяца.
const ahead = calcMonthPace(mkState({ before: 150000 }), TODAY)
// C. Сильно впереди → норма месяца обнуляется.
const far = calcMonthPace(mkState({ before: 400000 }), TODAY)
// D. Тот же долг, но часть уже отложена в этом месяце.
const partial = calcMonthPace(mkState({ before: 100000, thisMonth: [tx(30000, '2026-08-02')] }), TODAY)
// E. Цель достигнута.
const done5 = calcMonthPace(mkState({ before: 464000 }), TODAY)

A('база августа 62 000', behind.base === 62000, behind.base)
A('долг > 0 при отставании', behind.carry === 22000, behind.carry)
A('запас < 0 при опережении', ahead.carry === -28000, ahead.carry)
A('needed = base + carry', behind.needed === behind.base + behind.carry)
A('needed = base + carry (запас)', ahead.needed === ahead.base + ahead.carry)
A('база одинакова', behind.base === ahead.base && ahead.base === far.base)
// Перенос ровно на разницу баланса: +50 000 к началу месяца → −50 000 к норме.
A('перенос ровно на разницу', behind.needed - ahead.needed === 50000, behind.needed - ahead.needed)
A('норма не уходит в минус', far.needed === 0 && far.met === true)
A('remaining = needed − saved', partial.remaining === Math.max(0, partial.needed - 30000))
A('saved месяца = 30 000', partial.saved === 30000 && partial.savedRaw === 30000)
A('percent 0..100', [behind, ahead, far, partial].every((m) => m.percent >= 0 && m.percent <= 100))
A('perDay добивает норму', behind.perDay * behind.daysLeft >= behind.remaining)
A('прошлый месяц — июль', behind.prevMonthNom === 'июль' && behind.prevMonthGen === 'июля')
A('месяц окна — август', behind.monthName === 'августе' && behind.monthGen === 'августа')
A('окно до конца месяца', behind.windowEnd === '2026-08-31', behind.windowEnd)
A('статус active', behind.status === 'active' && partial.status === 'active')
A('цель достигнута → нормы нет', done5.needed === 0 && done5.status === 'reached')
A('запас перекрыл месяц', far.status === 'active' && far.carry < 0)

done(`| база=${behind.base} долг=${behind.carry} → норма=${behind.needed}; запас=${ahead.carry} → норма=${ahead.needed}`)
