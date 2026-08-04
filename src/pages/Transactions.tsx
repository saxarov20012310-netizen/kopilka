import { useMemo, useState } from 'react'
import { useStore } from '../store/store'
import { TransactionRow } from '../components/TransactionRow'
import { Card } from '../components/Card'
import { Segmented } from '../components/Segmented'
import { haptic } from '../hooks/useTelegram'
import { formatRub, daysWord, shiftsWord } from '../utils/format'
import { formatDay, todayISO, monthNamePrep, monthNameGen, fromISO } from '../utils/date'
import { affectsSavings, calcMonthEarnings, calcMonthPace, calcAllocation } from '../utils/calc'
import { CategoryIcon } from '../components/icons'
import type { Transaction, TxKind } from '../types/models'
import type { OpenAdd, OpenEdit } from '../App'

type Filter = 'all' | TxKind
type Mode = 'savings' | 'earnings'

export function Transactions({ onAdd, onEdit }: { onAdd: OpenAdd; onEdit: OpenEdit }) {
  const { state } = useStore()
  const [mode, setMode] = useState<Mode>('savings')
  const [filter, setFilter] = useState<Filter>('all')

  const filtered = useMemo(() => {
    const list = [...state.transactions].sort((a, b) =>
      a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt
    )
    return filter === 'all' ? list : list.filter((t) => t.kind === filter)
  }, [state.transactions, filter])

  const groups = useMemo(() => groupByDate(filtered), [filtered])
  const earnings = useMemo(() => calcMonthEarnings(state), [state])
  const mp = useMemo(() => calcMonthPace(state), [state])
  const alloc = useMemo(() => calcAllocation(state), [state])

  if (mode === 'earnings') {
    const mon = monthNamePrep(todayISO())
    const savedPct = Math.round(earnings.savedShare * 100)
    // Дней до конца месяца и сколько свободно тратить в день.
    const now = fromISO(todayISO())
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const daysLeftInMonth = lastDay - now.getDate() + 1
    // Тратить можно то, что останется после нормы копилки: будущие поступления
    // закроют её частично, недостающее придётся взять из уже полученного.
    const perDayFree =
      earnings.freeAfterGoal > 0 ? Math.floor(earnings.freeAfterGoal / daysLeftInMonth) : 0
    return (
      <div className="page-enter mx-auto max-w-md px-4 pb-[calc(var(--safe-bottom)+104px)]" style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}>
        <h1 className="mb-3 text-[19px] font-bold">История</h1>
        <Segmented
          options={[
            { value: 'savings', label: 'Копилка' },
            { value: 'earnings', label: 'Заработок' },
          ]}
          value={mode}
          onChange={setMode}
        />

        {/* Итог месяца: получено · отложено / потрачено / свободно */}
        <section className="rise mt-3.5 rounded-lg2 bg-inverse p-5" style={{ animationDelay: '40ms' }}>
          <div className="text-[12.5px] text-[#83869E]">Получено в {mon}</div>
          <div className="mt-1 font-display text-[26px] font-semibold tabular text-[#EFF0FA]">
            {formatRub(earnings.received)}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3 text-[12px]">
            <div>
              <div className="text-[#83869E]">Отложено</div>
              <div className="mt-0.5 font-bold tabular text-lime">
                {formatRub(Math.max(0, earnings.savedThisMonth))}
              </div>
              <div className="text-[10.5px] text-[#83869E]">
                {earnings.received > 0
                  ? `${savedPct}%`
                  : earnings.savedThisMonth > 0
                    ? 'из прошлых денег'
                    : '—'}
                {state.goals.length > 1 && ' · во все цели'}
              </div>
            </div>
            <div>
              <div className="text-[#83869E]">Потрачено</div>
              <div className="mt-0.5 font-bold tabular text-[#FF7A85]">
                {formatRub(earnings.spentThisMonth)}
              </div>
            </div>
            <div>
              <div className="text-[#83869E]">Свободно</div>
              {/* Красным — только настоящий перерасход. Минус из-за того, что
                  отложил из прошлых денег, обвинением быть не должен. */}
              <div
                className={`mt-0.5 font-bold tabular ${
                  earnings.overspent > 0 ? 'text-[#FF7A85]' : 'text-[#EFF0FA]'
                }`}
              >
                {earnings.received === 0 && earnings.free < 0 ? '—' : formatRub(earnings.free)}
              </div>
            </div>
          </div>
          <div className="mt-3 text-[11.5px] leading-snug text-[#83869E]">
            {earnings.expected > 0 && (
              <>
                Ещё придёт {formatRub(earnings.expected)}
                {earnings.expectedShifts > 0 &&
                  ` — выплаты и ≈ ${earnings.expectedShifts} ${shiftsWord(earnings.expectedShifts)}`}
                .{' '}
              </>
            )}
            {earnings.overspent > 0 ? (
              <span className="text-[#FF7A85]">
                Потрачено на {formatRub(earnings.overspent)} больше, чем пришло в {mon} — сократи
                траты.
              </span>
            ) : earnings.free < 0 ? (
              <>
                Отложено из денег прошлого месяца — {formatRub(earnings.savedFromCarry)}. Выплаты{' '}
                {monthNameGen(todayISO())} ещё впереди.
              </>
            ) : (
              <>
                Осталось {daysLeftInMonth} {daysWord(daysLeftInMonth)} месяца — после нормы копилки
                можно тратить по <b className="text-[#EFF0FA]">≈ {formatRub(perDayFree)}/день</b>.
              </>
            )}
          </div>

          {/* Сверка с копилкой — то же число, что на Главной */}
          {mp.status === 'active' && mp.remaining > 0 && (
            <div className="mt-2.5 border-t border-white/[0.06] pt-2.5 text-[11.5px] leading-snug text-[#83869E]">
              В копилку в {mp.monthName} нужно ещё{' '}
              <b className="text-[#EFF0FA]">{formatRub(mp.remaining)}</b>
              {alloc.pool > 0 &&
                !alloc.windowIsNextMonth &&
                (alloc.shortfall > 0 ? (
                  <> — это больше, чем придёт до конца месяца ({formatRub(alloc.pool)})</>
                ) : (
                  <> — это {Math.round(alloc.share * 100)}% всего, что придёт до конца месяца</>
                ))}
              .
            </div>
          )}
        </section>

        {/* Выплаты и смены месяца */}
        <div className="rise mt-3.5" style={{ animationDelay: '100ms' }}>
          <Card className="divide-y divide-line px-4">
            {earnings.items.map((it, i) => (
              <div key={i} className={`flex items-center gap-3 py-3 ${it.received ? '' : 'opacity-60'}`}>
                <div
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                    it.received ? 'bg-income/[0.12] text-income' : 'bg-surface2 text-muted'
                  }`}
                >
                  <CategoryIcon name={it.kind === 'shift' ? 'tips' : it.kind} size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold text-ink">{it.title}</div>
                  <div className="truncate text-[13px] text-muted">
                    {it.sub} · {formatDay(it.date)}
                    {!it.received && ' · ожидается'}
                  </div>
                </div>
                <div
                  className={`shrink-0 text-[14.5px] font-bold tabular ${
                    it.received ? 'text-income' : 'text-muted'
                  }`}
                >
                  +{formatRub(it.amount)}
                </div>
              </div>
            ))}
          </Card>
          <p className="mt-2 px-2 text-center text-xs leading-snug text-muted">
            {earnings.shiftsCount > 0
              ? `Смены и чай — из skazka (${earnings.shiftsCount} за месяц). Зарплата 5-го — за прошлый месяц.`
              : state.skazka
                ? 'В этом месяце смен из skazka пока нет. Зарплата 5-го — за прошлый месяц.'
                : 'Смены ещё не подтянулись. Открой копилку в Telegram или нажми «Обновить из skazka» во вкладке «Цель».'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page-enter mx-auto max-w-md px-4 pb-[calc(var(--safe-bottom)+104px)]" style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}>
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-[19px] font-bold">История</h1>
        <button
          onClick={() => {
            haptic.impact('light')
            onAdd('income')
          }}
          className="btn-grad press rounded-pill px-4 py-2 text-sm font-semibold"
        >
          + Добавить
        </button>
      </div>

      <Segmented
        options={[
          { value: 'savings', label: 'Копилка' },
          { value: 'earnings', label: 'Заработок' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <div className="mt-2.5">
        <Segmented
          options={[
            { value: 'all', label: 'Все' },
            { value: 'income', label: 'Поступления' },
            { value: 'expense', label: 'Расходы' },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState onAdd={() => onAdd('income')} />
      ) : (
        <div className="mt-3.5 space-y-3.5">
          {groups.map((g) => (
            <div key={g.date}>
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="text-[13px] font-medium text-muted">{formatDay(g.date)}</span>
                {/* Итог дня — дельта копилки; если день только из трат мимо копилки, итога нет */}
                {g.hasPiggy && (
                  <span
                    className={`text-[13px] font-semibold tabular ${
                      g.net >= 0 ? 'text-income' : 'text-expense'
                    }`}
                  >
                    {g.net >= 0 ? '+' : '−'}
                    {formatRub(Math.abs(g.net))}
                  </span>
                )}
              </div>
              <Card className="divide-y divide-line px-4">
                {g.items.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onClick={() => onEdit(tx)} />
                ))}
              </Card>
            </div>
          ))}
          <p className="px-2 text-center text-xs text-ink-muted">
            Нажмите на операцию, чтобы изменить или удалить её
          </p>
        </div>
      )}
    </div>
  )
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="mt-16 flex flex-col items-center text-center">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent">
        <CategoryIcon name="wallet" size={26} strokeWidth={1.7} />
      </div>
      <div className="mt-4 text-lg font-bold text-ink">Пока нет операций</div>
      <p className="mt-1 max-w-[260px] text-[15px] text-muted">
        Добавьте первое поступление — зарплату, аванс или чаевые, и копилка начнёт расти.
      </p>
      <button
        onClick={onAdd}
        className="press mt-5 rounded-card bg-accent px-6 py-3 text-[15px] font-semibold text-onaccent shadow-float"
      >
        Добавить поступление
      </button>
    </div>
  )
}

interface Group {
  date: string
  items: Transaction[]
  /** Дельта копилки за день (траты «мимо копилки» не входят). */
  net: number
  /** Есть ли в дне операции, влияющие на копилку. */
  hasPiggy: boolean
}

function groupByDate(list: Transaction[]): Group[] {
  const map = new Map<string, Group>()
  for (const tx of list) {
    let g = map.get(tx.date)
    if (!g) {
      g = { date: tx.date, items: [], net: 0, hasPiggy: false }
      map.set(tx.date, g)
    }
    g.items.push(tx)
    if (affectsSavings(tx)) {
      g.hasPiggy = true
      g.net += tx.kind === 'income' ? tx.amount : -tx.amount
    }
  }
  return [...map.values()]
}
