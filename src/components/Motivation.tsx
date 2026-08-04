import { useMemo } from 'react'
import { useStore } from '../store/store'
import { calcPlanDelta, calcProgress, type PlanDelta, type Progress } from '../utils/calc'
import { formatRub } from '../utils/format'
import { monthNameGen, todayISO } from '../utils/date'

/**
 * Карточка «Совет» — одна фраза о положении относительно плана к цели.
 * Действие «отложить» и месячный темп живут в карте «Этот месяц» на Главной;
 * разбивка получено/отложено/потрачено — в История → Заработок.
 */
export function Motivation() {
  const { state } = useStore()
  const progress = useMemo(() => calcProgress(state), [state])
  const pd = useMemo(() => calcPlanDelta(state), [state])

  const seed = new Date().getDate() + state.transactions.length
  const headline = pickHeadline(pd, progress, seed)

  return (
    <div className="rounded-lg2 border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-2">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] text-accent">
          ✦
        </span>
        <span className="text-[12px] font-semibold uppercase tracking-wide text-muted">Совет</span>
      </div>

      <p className={`mt-2.5 text-[14.5px] font-medium leading-snug ${headline.tone === 'expense' ? 'text-expense' : 'text-ink'}`}>
        {headline.text}
      </p>
    </div>
  )
}

function pick<T>(arr: T[], seed: number): T {
  return arr[seed % arr.length]
}

function pickHeadline(
  pd: PlanDelta,
  p: Progress,
  seed: number
): { text: string; tone: 'ink' | 'expense' } {
  switch (pd.status) {
    case 'reached':
      return { tone: 'ink', text: '🎉 Цель достигнута! Можно ставить новую.' }
    case 'overdue':
      return {
        tone: 'expense',
        text: `Дедлайн прошёл, до цели ${formatRub(p.remaining)}. Обнови срок во вкладке «Цель».`,
      }
    case 'start':
      return {
        tone: 'ink',
        text: pick(
          [
            'Начни с любой суммы — первый взнос самый важный.',
            'Отличный момент начать: первые взносы задают темп.',
          ],
          seed
        ),
      }
    // Рубли отставания/опережения не называем — они уже учтены в переносе
    // на карте месяца, второе число рядом только спорило бы с первым.
    case 'ahead':
      return {
        tone: 'ink',
        text: 'Ты впереди плана — норма следующего месяца будет меньше.',
      }
    case 'behind':
      return {
        tone: 'expense',
        text: `Немного отстаёшь от плана — это уже учтено в норме ${monthNameGen(todayISO())}.`,
      }
    case 'onTrack':
    default:
      return {
        tone: 'ink',
        text: `Идёшь по плану. До цели ${formatRub(p.remaining)} — держи темп.`,
      }
  }
}
