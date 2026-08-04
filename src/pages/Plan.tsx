import { useMemo } from 'react'
import { useStore } from '../store/store'
import { calcPlan, calcProgress, calcStrategy, calcMonthPace, calcAllocation, monthWindow } from '../utils/calc'
import { activeGoal } from '../utils/storage'
import { Card } from '../components/Card'
import { StatTile } from '../components/StatTile'
import { formatNumber, formatRub, shiftsWord, paymentsWord } from '../utils/format'
import { formatDay, formatMonthYear } from '../utils/date'
import { haptic, alertNative } from '../hooks/useTelegram'
import type { TabKey } from '../components/TabBar'

/** Ниже этого порога перенос — шум, разбор не показываем. */
const CARRY_MIN = 500

const TILE_LABEL: Record<string, string> = {
  salary: 'С зарплаты',
  advance: 'С аванса',
  tips: 'За смену',
}

export function Plan({ onGoTab }: { onGoTab: (tab: TabKey) => void }) {
  const { state, dispatch } = useStore()
  const goal = activeGoal(state)
  const progress = useMemo(() => calcProgress(state), [state])
  const plan = useMemo(() => calcPlan(state), [state])
  const strategy = useMemo(() => calcStrategy(state), [state])
  const mp = useMemo(() => calcMonthPace(state), [state])
  const alloc = useMemo(() => calcAllocation(state), [state])
  const windowCut = alloc.windowEnd < monthWindow(state).monthEnd

  const deadlineTxt = formatDay(goal.deadline)
  const tight = strategy.verdict === 'tight' || strategy.verdict === 'unreal' || progress.overdue
  // Таблица разбора сходится только при needed > 0: там carry = needed − base
  // по построению. При нулевой норме показываем объяснение строкой, без «Итого».
  // В первый месяц цели переносить не с чего — прошлого месяца у неё не было.
  const showCarry = mp.needed > 0 && Math.abs(mp.carry) >= CARRY_MIN && !mp.firstMonth
  const coveredByCarry = mp.needed === 0 && mp.carry < 0 && !mp.firstMonth

  // Одним тапом сдвинуть дедлайн активной цели до реально достижимого срока.
  const moveDeadline = async () => {
    if (!strategy.realisticDate) return
    haptic.impact('light')
    // Норму считаем на будущем состоянии — чтобы назвать её сразу в алерте.
    const nextState = {
      ...state,
      goals: state.goals.map((g) =>
        g.id === goal.id ? { ...g, deadline: strategy.realisticDate as string } : g
      ),
    }
    const nextNeeded = calcMonthPace(nextState).needed
    dispatch({ type: 'SET_GOAL', goal: { deadline: strategy.realisticDate } })
    haptic.success()
    await alertNative(
      `Срок цели «${goal.title}» сдвинут на ${formatMonthYear(strategy.realisticDate)}. Норма ${mp.monthGen} теперь ${formatRub(nextNeeded)}.`
    )
  }

  return (
    <div className="page-enter mx-auto max-w-md px-4 pb-[calc(var(--safe-bottom)+104px)]" style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}>
      <h1 className="mb-3 text-[19px] font-bold">План</h1>

      {/* Вердикт достижимости — главная мысль экрана */}
      <section
        className={`rise rounded-lg2 border p-4 ${
          tight ? 'border-expense/25 bg-expense/[0.08]' : 'border-line bg-surface'
        }`}
      >
        <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">
          {progress.reached
            ? 'Готово'
            : progress.overdue
              ? 'Дедлайн прошёл'
              : tight
                ? 'Цель под угрозой'
                : 'Успеваешь'}
        </div>
        <p className="mt-1.5 text-[15px] font-medium leading-snug text-ink">
          {progress.reached ? (
            '🎉 Цель достигнута — план выполнен.'
          ) : progress.overdue ? (
            <>
              Дедлайн прошёл. До цели <b className="text-expense">{formatRub(progress.remaining)}</b> — обнови срок во вкладке «Цель».
            </>
          ) : strategy.verdict === 'unreal' && !strategy.realisticDate ? (
            'При текущем доходе цель недостижима — уменьши сумму во вкладке «Цель».'
          ) : strategy.verdict === 'unreal' ? (
            <>
              В {mp.monthName} нужно <b>{formatRub(mp.needed)}</b>, а придёт около{' '}
              {formatRub(alloc.pool)}. К {deadlineTxt} не успеть — реальный срок{' '}
              <b className="text-expense">{formatMonthYear(strategy.realisticDate ?? goal.deadline)}</b>.
            </>
          ) : strategy.verdict === 'tight' ? (
            <>
              В {mp.monthName} нужно <b>{formatRub(mp.needed)}</b> — это больше, чем ты обычно
              откладываешь. Реальный срок —{' '}
              <b className="text-expense">{formatMonthYear(strategy.realisticDate ?? goal.deadline)}</b>, а не {deadlineTxt}.
            </>
          ) : mp.needed === 0 ? (
            <>
              Успеешь к <b className="text-accent">{deadlineTxt}</b> — в {mp.monthName} можно не
              откладывать, ты впереди плана.
            </>
          ) : (
            <>
              Успеешь к <b className="text-accent">{deadlineTxt}</b>, если каждый месяц закрывать
              норму. В {mp.monthName} — <b>{formatRub(mp.needed)}</b>.
            </>
          )}
        </p>

        {/* Разные горизонты: месяц может не закрыться, даже когда срок в целом реален */}
        {alloc.status === 'impossible' && strategy.verdict !== 'unreal' && !progress.overdue && (
          <p className="mt-2 text-[12.5px] leading-snug text-muted">
            {alloc.monthNom.charAt(0).toUpperCase() + alloc.monthNom.slice(1)} полностью не
            закроешь — {formatRub(alloc.shortfall)} перейдут на {alloc.nextMonthNom}.
          </p>
        )}

        {tight && (
          <div className="mt-3 space-y-2">
            {strategy.realisticDate && (
              <button
                onClick={moveDeadline}
                className="btn-grad press w-full rounded-pill py-2.5 text-[13.5px] font-semibold"
              >
                Сдвинуть срок на {formatMonthYear(strategy.realisticDate)}
              </button>
            )}
            <button
              onClick={() => {
                haptic.impact('light')
                onGoTab('settings')
              }}
              className="glass press w-full rounded-pill py-2.5 text-[13.5px] font-semibold text-ink"
            >
              Изменить сумму цели
            </button>
          </div>
        )}
      </section>

      {/* Норма месяца: из чего сложилась и откуда её взять */}
      {mp.status === 'active' && (
        <div className="rise mt-4" style={{ animationDelay: '60ms' }}>
          <h2 className="px-1 text-[15px] font-bold">
            Норма {mp.monthGen}
            {state.goals.length > 1 && ` · ${goal.title}`}
          </h2>
          {coveredByCarry ? (
            <p className="mt-0.5 px-1 text-[11.5px] leading-snug text-income">
              Ты впереди плана: запас с {mp.prevMonthGen} {formatRub(-mp.carry)} перекрыл норму{' '}
              {mp.monthGen}. В {mp.monthName} можно не откладывать.
            </p>
          ) : (
            <p className="mt-0.5 px-1 text-[11.5px] text-muted">
              Отложено {formatRub(mp.saved)} из {formatRub(mp.needed)}
            </p>
          )}

          {showCarry && (
            <Card className="mt-2.5 px-4 py-3">
              <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">
                Из чего сложилась
              </div>
              <div className="mt-2 space-y-1.5 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted">По плану {mp.monthGen}</span>
                  <span className="tabular text-ink">{formatRub(mp.base)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">
                    {mp.carry > 0 ? `Перенос с ${mp.prevMonthGen}` : `Запас с ${mp.prevMonthGen}`}
                  </span>
                  <span className={`tabular ${mp.carry > 0 ? 'text-expense' : 'text-income'}`}>
                    {mp.carry > 0 ? '+ ' : '− '}
                    {formatRub(Math.abs(mp.carry))}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-line pt-1.5">
                  <span className="font-semibold text-ink">Итого</span>
                  <span className="font-semibold tabular text-ink">{formatRub(mp.needed)}</span>
                </div>
              </div>
            </Card>
          )}

          {alloc.events.length > 0 && (
            <>
              <div className="mb-2 mt-3.5 px-1 text-[12px] font-semibold uppercase tracking-wide text-muted">
                Откуда взять
              </div>
              <div className="grid grid-cols-3 gap-2">
                {alloc.events.map((e) => (
                  <StatTile
                    key={e.source}
                    label={TILE_LABEL[e.source] ?? e.title}
                    value={formatNumber(e.suggested)}
                    hint="₽"
                    accent={e.source === 'tips'}
                  />
                ))}
                {Array.from({ length: Math.max(0, 3 - alloc.events.length) }, (_, i) => (
                  <div key={`gap-${i}`} />
                ))}
              </div>
              <p className="mt-2 px-1 text-[11.5px] leading-snug text-muted">
                {alloc.windowIsNextMonth
                  ? `В ${mp.monthName} поступлений больше нет — расчёт на ${alloc.monthNom}`
                  : `${windowCut ? `До ${formatDay(alloc.windowEnd)}` : `До конца ${alloc.monthGen}`}: ${alloc.paymentsLeft} ${paymentsWord(alloc.paymentsLeft)} и ≈ ${alloc.shiftsLeft} ${shiftsWord(alloc.shiftsLeft)}`}
              </p>
            </>
          )}

          {alloc.shortfall > 0 && (
            <p className="mt-1.5 px-1 text-[11.5px] leading-snug text-expense">
              {alloc.shiftsToCover > 0
                ? `Не хватит ${formatRub(alloc.shortfall)} — это ≈ ${alloc.shiftsToCover} ${shiftsWord(alloc.shiftsToCover)} сверх графика.`
                : `Не хватит ${formatRub(alloc.shortfall)} — сдвинь срок или уменьши сумму цели.`}
            </p>
          )}
        </div>
      )}

      {/* Точки по месяцам — путь к цели по той же линии плана */}
      <h2 className="mb-2.5 mt-5 px-1 text-[15px] font-bold">Точки по месяцам</h2>
      {plan.length === 0 ? (
        <Card className="p-6 text-center text-[15px] text-ink-muted">
          {progress.reached
            ? 'Все точки пройдены — цель закрыта.'
            : progress.overdue
              ? 'Дедлайн прошёл — обнови срок во вкладке «Цель».'
              : 'Установи дедлайн в будущем, чтобы построить план.'}
        </Card>
      ) : (
        <ol className="rise relative ml-1 px-1" style={{ animationDelay: '120ms' }}>
          {plan.map((p, i) => {
            const done = progress.saved >= p.amount
            const isNext = !done && plan.slice(0, i).every((q) => progress.saved >= q.amount)
            const isLast = i === plan.length - 1
            return (
              <li key={p.date} className="relative flex gap-3.5 pb-4 last:pb-0">
                {!isLast && (
                  <span
                    className="absolute left-[10px] top-[26px] bottom-0 w-[2px]"
                    style={{ background: 'var(--ring-track)' }}
                  />
                )}
                <span
                  className={`z-10 mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-[10.5px] font-bold ${
                    done
                      ? 'bg-accent text-onaccent'
                      : isNext
                        ? 'border-2 border-accent bg-surface text-accent'
                        : 'border-2 border-[color:var(--ring-track)] bg-surface text-muted'
                  }`}
                >
                  {done ? '✓' : i + 1}
                </span>

                {isNext ? (
                  <div className="glass -mt-1 flex flex-1 items-center justify-between gap-3 rounded-card p-3.5 shadow-card">
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-ink">
                        {isLast ? 'Финиш — вся цель' : 'Следующая точка'}
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-muted">
                        к {formatDay(p.date)} · внести ещё {formatRub(p.amount - progress.saved)}
                      </div>
                    </div>
                    <div className="shrink-0 text-[15px] font-bold tabular text-accent">
                      {formatRub(p.amount)}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-1 items-center justify-between py-0.5">
                    <div>
                      <div className={`text-[14px] font-semibold ${done ? 'text-ink' : 'text-muted'}`}>
                        {p.label}
                      </div>
                      <div className="text-[12.5px] text-muted">
                        {done ? 'пройдена' : formatDay(p.date)}
                      </div>
                    </div>
                    <div
                      className={`text-[14.5px] font-bold tabular ${done ? 'text-income' : 'text-muted'}`}
                    >
                      {formatRub(p.amount)}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
