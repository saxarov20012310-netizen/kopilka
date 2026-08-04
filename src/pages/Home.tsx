import { useMemo } from 'react'
import { useStore } from '../store/store'
import { calcProgress, calcAllocation, calcMonthPace, monthWindow } from '../utils/calc'
import { activeGoal } from '../utils/storage'
import { ProgressRing } from '../components/ProgressRing'
import { Motivation } from '../components/Motivation'
import { Card } from '../components/Card'
import { formatRub, daysWord, shiftsWord } from '../utils/format'
import { formatDay } from '../utils/date'
import { haptic } from '../hooks/useTelegram'
import { CategoryIcon } from '../components/icons'
import type { TabKey } from '../components/TabBar'
import type { OpenAdd } from '../App'

/** Ниже этого порога перенос — шум, в интерфейсе не показываем. */
const CARRY_MIN = 500

export function Home({ onAdd, onGoTab }: { onAdd: OpenAdd; onGoTab: (tab: TabKey) => void }) {
  const { state, dispatch } = useStore()
  const goal = activeGoal(state)
  const progress = useMemo(() => calcProgress(state), [state])
  const mp = useMemo(() => calcMonthPace(state), [state])
  const alloc = useMemo(() => calcAllocation(state), [state])
  // Окно короче месяца, когда дедлайн наступает раньше его конца.
  const windowCut = alloc.windowEnd < monthWindow(state).monthEnd

  const deadlineTxt = formatDay(goal.deadline)
  // Норма есть только у активной цели и только если она не нулевая: при закрытой
  // цели, просроченном дедлайне и перекрытом запасом месяце показывать «0 ₽ из ≈ 0 ₽»
  // и складывать базу с переносом нечего.
  const hasNorm = mp.status === 'active' && mp.needed > 0
  // В первый месяц цели переносить не с чего — прошлого месяца у неё не было.
  const showCarry = hasNorm && Math.abs(mp.carry) >= CARRY_MIN && !mp.firstMonth
  // Риска базовой нормы на прогресс-баре: докуда месяц был бы закрыт без переноса.
  const basePercent = mp.needed > 0 ? Math.min(100, (mp.base / mp.needed) * 100) : 100

  return (
    <div className="page-enter mx-auto max-w-md px-4 pb-[calc(var(--safe-bottom)+104px)]" style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}>
      {/* Свитчер целей — если целей несколько */}
      {state.goals.length > 1 && (
        <div className="no-scrollbar -mx-1 mb-2.5 flex gap-2 overflow-x-auto px-1">
          {state.goals.map((g) => (
            <button
              key={g.id}
              onClick={() => {
                if (g.id !== state.activeGoalId) haptic.select()
                dispatch({ type: 'SET_ACTIVE_GOAL', id: g.id })
              }}
              className={`press shrink-0 rounded-pill px-3.5 py-1.5 text-[12.5px] font-semibold ${
                g.id === state.activeGoalId ? 'btn-grad' : 'glass text-muted'
              }`}
            >
              {g.title}
            </button>
          ))}
        </div>
      )}

      {/* Заголовок */}
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-[12.5px] text-ink-muted">Цель накопления</div>
          <div className="text-[19px] font-bold leading-tight">{goal.title}</div>
        </div>
        <div className="rounded-pill bg-accent-soft px-3 py-1.5 text-[12.5px] font-semibold text-accent">
          до {deadlineTxt}
        </div>
      </div>

      {/* Накопления — фирменная градиентная карта-герой */}
      <section className="card-hero rise rounded-lg2 p-5">
        <div className="relative z-10 flex items-center gap-5">
          <ProgressRing
            percent={progress.percent}
            size={112}
            stroke={10}
            color="#ffffff"
            track="rgba(255,255,255,0.24)"
          >
            <div className="font-display text-[19px] font-semibold tabular text-white">
              {Math.round(progress.percent)}
              <span className="text-[12px]">%</span>
            </div>
          </ProgressRing>

          <div className="min-w-0 flex-1">
            <div className="text-[12px] text-white/70">Накоплено</div>
            <div className="mt-0.5 font-display text-[27px] font-semibold tabular leading-tight text-white">
              {formatRub(progress.saved)}
            </div>
            <div className="mt-1.5 text-[12.5px] leading-snug text-white/70">
              из {formatRub(goal.target)}
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-4 flex items-center justify-between border-t border-white/20 pt-3 text-[12.5px]">
          <span className="text-white/70">Осталось накопить</span>
          <span className="font-bold tabular text-white">{formatRub(progress.remaining)}</span>
        </div>
        <div className="relative z-10 mt-2 flex items-center justify-between text-[12.5px]">
          <span className="text-white/70">До дедлайна</span>
          <span className="font-semibold tabular text-white">
            {progress.overdue
              ? 'дедлайн прошёл'
              : `${progress.daysLeft} ${daysWord(progress.daysLeft)} · ${deadlineTxt}`}
          </span>
        </div>
      </section>

      {/* Этот месяц — норма с учётом переноса, темп и одно действие */}
      <div className="glass rise mt-3.5 rounded-lg2 p-4" style={{ animationDelay: '50ms' }}>
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold uppercase tracking-wide text-muted">
            В {mp.monthName}
            {state.goals.length > 1 && ` · ${goal.title}`}
          </span>
          {hasNorm && (
            <span className="text-[12.5px] font-semibold tabular text-muted">
              {Math.round(mp.percent)}%
            </span>
          )}
        </div>
        {/* Пока цель не стартовала, уже закрыта, просрочена или перекрыта запасом —
            нормы нет, и «0 ₽ из ≈ 0 ₽» читалось бы как проваленный месяц. */}
        {hasNorm && (
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-display text-[22px] font-semibold tabular text-ink">
              {formatRub(mp.saved)}
            </span>
            <span className="text-[12.5px] text-muted">из ≈ {formatRub(mp.needed)}</span>
          </div>
        )}

        {/* Из чего сложилась норма: ровная часть + перенос с прошлого месяца */}
        {showCarry && (
          <p className="mt-1 text-[11.5px] leading-snug text-muted">
            Норма {mp.monthGen} {formatRub(mp.base)}{' '}
            {mp.carry > 0 ? (
              <>
                + <b className="tabular text-expense">{formatRub(mp.carry)}</b> перенос с{' '}
                {mp.prevMonthGen}
              </>
            ) : (
              <>
                − <b className="tabular text-income">{formatRub(-mp.carry)}</b> запас с{' '}
                {mp.prevMonthGen}
              </>
            )}
          </p>
        )}

        {/* Прогресс-бар месяца; риска — докуда месяц закрыт без переноса */}
        {hasNorm && (
          <div
            className="relative mt-2 h-2 overflow-hidden rounded-pill"
            style={{ background: 'var(--ring-track)' }}
          >
            <div
              className="h-full rounded-pill transition-[width] duration-500"
              style={{ width: `${mp.percent}%`, background: 'var(--grad-cta)' }}
            />
            {showCarry && mp.carry > 0 && basePercent < 100 && (
              <span
                className="absolute inset-y-0 w-[2px]"
                style={{ left: `${basePercent}%`, background: 'var(--ring-track)' }}
              />
            )}
          </div>
        )}

        <MonthStatus mp={mp} progress={progress} goal={goal} />

        {alloc.status === 'impossible' && alloc.pool > 0 && (
          <p className="mt-1.5 text-[11.5px] leading-snug text-expense">
            Даже отложив весь доход {alloc.monthGen}, не хватит {formatRub(alloc.shortfall)} — они
            перейдут на {alloc.nextMonthNom}.
          </p>
        )}

        {mp.status === 'active' && !mp.met && (
          <button
            onClick={() => {
              haptic.impact('light')
              onAdd('income', { amount: mp.remaining, category: 'other', note: 'Норма месяца' })
            }}
            className="btn-grad press mt-3 flex w-full items-center justify-center gap-1.5 rounded-pill py-2.5 text-[14px] font-semibold"
          >
            Отложить {formatRub(mp.remaining)}
            <span className="text-[16px] leading-none">+</span>
          </button>
        )}
      </div>

      {/* Совет: короткий статус к цели */}
      <div className="rise mt-3.5" style={{ animationDelay: '110ms' }}>
        <Motivation />
      </div>

      {/* Отложить с поступления — раскладка нормы месяца по будущим поступлениям */}
      {alloc.status !== 'reached' && alloc.status !== 'notStarted' && alloc.status !== 'overdue' && (
        <div className="rise mt-4" style={{ animationDelay: '150ms' }}>
          <div className="mb-2 flex items-baseline justify-between px-1">
            <h2 className="text-[15px] font-bold">Отложить с поступления</h2>
            <span className="text-[11.5px] text-muted">
              {alloc.windowIsNextMonth
                ? `Расчёт на ${alloc.monthNom}`
                : windowCut
                  ? `До ${formatDay(alloc.windowEnd)}`
                  : `До конца ${alloc.monthGen}`}
            </span>
          </div>

          {alloc.status === 'met' ? (
            <p className="px-1 text-[13px] leading-snug text-income">
              Норма {alloc.monthGen} закрыта — с этих поступлений можно не откладывать.
            </p>
          ) : alloc.events.length === 0 ? (
            <p className="px-1 text-[13px] leading-snug text-muted">
              {windowCut
                ? `До ${formatDay(alloc.windowEnd)} поступлений больше не будет — не хватит ${formatRub(alloc.shortfall)}.`
                : `В ${alloc.monthPrep} поступлений больше не будет. Остаток ${formatRub(alloc.remaining)} перейдёт на ${alloc.nextMonthNom}.`}
            </p>
          ) : (
            <>
              <Card className="divide-y divide-line px-2">
                {alloc.events
                  .filter((e) => e.suggestedTotal > 0)
                  .map((e) => (
                    <button
                      key={e.source}
                      onClick={() => {
                        haptic.impact('light')
                        onAdd('income', {
                          amount: e.suggested,
                          category: e.source,
                          note: `Отложил с «${e.title.toLowerCase()}»`,
                        })
                      }}
                      className="press flex w-full items-center gap-3 px-2 py-3 text-left"
                    >
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                        <CategoryIcon name={e.source} size={17} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold text-ink">{e.title}</div>
                        <div className="truncate text-[13px] text-muted">
                          {e.source === 'tips'
                            ? `≈ ${formatRub(e.expected)} · осталось ${e.count} ${shiftsWord(e.count)}`
                            : `≈ ${formatRub(e.expected)} · ${formatDay(e.date)}`}
                        </div>
                      </div>
                      <div
                        className={`flex shrink-0 items-center gap-1.5 rounded-pill px-3 py-1.5 ${
                          alloc.status === 'impossible' ? 'glass' : 'bg-accent-soft'
                        }`}
                      >
                        <span
                          className={`text-[14px] font-bold tabular ${
                            alloc.status === 'impossible' ? 'text-ink' : 'text-accent'
                          }`}
                        >
                          {formatRub(e.suggested)}
                        </span>
                        <span
                          className={`text-[15px] leading-none ${
                            alloc.status === 'impossible' ? 'text-ink' : 'text-accent'
                          }`}
                        >
                          +
                        </span>
                      </div>
                    </button>
                  ))}
              </Card>

              {(alloc.status === 'ok' || alloc.status === 'tight') && (
                <p className="mt-1.5 px-1 text-[11.5px] leading-snug text-muted">
                  Со всех выплат и смен выйдет ровно норма {alloc.monthGen}:{' '}
                  {formatRub(alloc.remaining)}
                </p>
              )}
              {alloc.windowIsNextMonth && (
                <p className="mt-1.5 px-1 text-[11.5px] leading-snug text-muted">
                  В {mp.monthName} поступлений больше нет — суммы рассчитаны на {alloc.monthNom}.
                </p>
              )}
              {alloc.status === 'impossible' && (
                <p className="mt-1.5 px-1 text-[11.5px] leading-snug text-expense">
                  {alloc.shiftsToCover > 0 ? (
                    <>
                      Даже если отложить всё, до конца {alloc.monthGen} выйдет{' '}
                      {formatRub(alloc.pool)} из {formatRub(alloc.remaining)}. Не хватит{' '}
                      {formatRub(alloc.shortfall)} — это ≈ {alloc.shiftsToCover}{' '}
                      {shiftsWord(alloc.shiftsToCover)} сверх графика.
                    </>
                  ) : (
                    <>
                      Не хватит {formatRub(alloc.shortfall)} — сдвинь срок или уменьши сумму цели.
                    </>
                  )}{' '}
                  <button
                    onClick={() => {
                      haptic.impact('light')
                      onGoTab('plan')
                    }}
                    className="font-semibold text-accent underline underline-offset-2"
                  >
                    Что можно сделать
                  </button>
                </p>
              )}
              <p className="mt-1.5 px-1 text-[11.5px] text-muted">
                Коснись строки — сумма подставится сама
              </p>
            </>
          )}
        </div>
      )}

      {/* Быстрые действия */}
      <div className="rise mt-4 grid grid-cols-2 gap-3" style={{ animationDelay: '210ms' }}>
        <button
          onClick={() => {
            haptic.impact('light')
            onAdd('income')
          }}
          className="btn-grad press rounded-card py-3 text-[15px] font-semibold"
        >
          + Поступление
        </button>
        <button
          onClick={() => {
            haptic.impact('light')
            onAdd('expense')
          }}
          className="glass press rounded-card py-3 text-[15px] font-semibold text-ink"
        >
          − Расход
        </button>
      </div>
    </div>
  )
}

/** Одна строка статуса под прогресс-баром — приоритет сверху вниз. */
function MonthStatus({
  mp,
  progress,
  goal,
}: {
  mp: ReturnType<typeof calcMonthPace>
  progress: ReturnType<typeof calcProgress>
  goal: { startDate: string }
}) {
  if (mp.status === 'reached') {
    return <p className="mt-2 text-[12.5px] font-medium text-income">Цель достигнута — можно поставить новую.</p>
  }
  if (mp.status === 'notStarted') {
    return (
      <p className="mt-2 text-[12.5px] leading-snug text-muted">
        Накопление начнётся {formatDay(goal.startDate)} — норма появится с этого дня.
      </p>
    )
  }
  if (mp.status === 'overdue') {
    return (
      <p className="mt-2 text-[12.5px] leading-snug text-expense">
        Дедлайн прошёл. До цели {formatRub(progress.remaining)} — обнови срок во вкладке «Цель».
      </p>
    )
  }
  if (mp.met && mp.needed === 0 && mp.carry < 0) {
    return (
      <p className="mt-2 text-[12.5px] font-medium text-income">
        Ты впереди плана — в {mp.monthName} можно не откладывать.
      </p>
    )
  }
  if (mp.met) {
    return (
      <p className="mt-2 text-[12.5px] font-medium leading-snug text-income">
        Норма {mp.monthGen} закрыта. Всё, что отложишь сверх, уменьшит норму следующего месяца.
      </p>
    )
  }
  if (mp.savedRaw >= mp.base && mp.remaining > 0) {
    return (
      <p className="mt-2 text-[12.5px] leading-snug text-income">
        Норма {mp.monthGen} закрыта. Осталось догнать {mp.prevMonthNom} —{' '}
        <b className="tabular">{formatRub(mp.remaining)}</b> (≈ {formatRub(mp.perDay)}/день).
      </p>
    )
  }
  return (
    <p className="mt-2 text-[12.5px] leading-snug text-muted">
      Осталось <b className="tabular text-ink">{formatRub(mp.remaining)}</b> — это ≈{' '}
      <b className="tabular text-accent">{formatRub(mp.perDay)}/день</b> ({mp.daysLeft}{' '}
      {daysWord(mp.daysLeft)}) или ≈ {formatRub(mp.perWeek)}/нед
    </p>
  )
}
