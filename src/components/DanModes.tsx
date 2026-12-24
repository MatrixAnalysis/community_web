import { useState } from 'react'
import { useI18n } from '../i18n'
import type { DanSet } from '../network/api'
import { DanProfile } from './DanProfile'

const defaults = ['v3', '6k', 'v4']
const preference = 'malody.dan.keyOrder.v1'

function readOrder(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(preference) ?? 'null')
    if (Array.isArray(value) && value.length === defaults.length &&
        defaults.every(id => value.includes(id))) return value
  } catch { /* Storage may be disabled. */ }
  return defaults
}

type Props = {
  sets: DanSet[]
  mode: number
  rating: boolean
}

export function DanModes({ sets, mode, rating }: Props) {
  const { t } = useI18n()
  const [order, setOrder] = useState(readOrder)
  const [chosen, choose] = useState<string>()
  const [editing, edit] = useState(false)
  const items = sets.filter(s => s.mode === mode).map(s =>
    mode === 0 && !s.series
      ? { ...s, series: (s.keyCount === 6 ? '6k' : s.version === 'v4' ? 'v4' : 'v3') as DanSet['series'] }
      : s
  )
  const labels: Record<string, string> = {
    v3: '4K v3', '6k': '6K v1', v4: '4K v4',
  }
  if (mode === 0 && items.length && !items.some(s => s.series === 'v4')) {
    items.push({ mode: 0, keyCount: 4, version: 'v4', series: 'v4', courses: [] })
  }
  const group = mode === 0 ? order.flatMap(id => items
    .filter(s => s.series === id)
    .map(s => ({ ...s, name: labels[id] + (id === 'v4' && !s.courses.length ? ' · ' + t('dan.preview') : '') })))
    : items
  const index = mode === 0 ? Math.max(0, group.findIndex(s => s.series === chosen)) : 0
  function save(next: string[]) {
    if (!chosen && group[index]) choose(group[index].series)
    setOrder(next)
    try { localStorage.setItem(preference, JSON.stringify(next)) } catch { /* Keep in memory. */ }
  }
  function move(i: number, direction: number) {
    const next = order.slice()
    next.splice(i + direction, 0, next.splice(i, 1)[0])
    save(next)
  }
  return (
    <div id="player-dan" tabIndex={-1}>
      {mode === 0 && editing && group.length > 1 && (
        <div className="surface-sheet dan-panel">
          {order.map((id, i) => (
            <div key={id} className="dan-row">
              <span>{labels[id]}</span>
              {[-1, 1].map(d => (
                <button type="button" key={d} disabled={!order[i+d]}
                  aria-label={labels[id] + ' ' + t(d < 0 ? 'dan.up' : 'dan.down')}
                  onClick={() => move(i, d)}>{d < 0 ? '↑' : '↓'}</button>
              ))}
            </div>
          ))}
          <button type="button" onClick={() => save(defaults)}>{t('dan.reset')}</button>
          <button type="button" onClick={() => edit(false)}>{t('dan.done')}</button>
        </div>
      )}
      {group.length ? (
        <DanProfile sortControl={mode === 0 && group.length > 1 ? (
          <button type="button" aria-expanded={editing}
            onClick={() => edit(!editing)}>⇅ {t('dan.sort')}</button>
        ) : null} key={mode} sets={group} index={index}
          select={i => { if (mode === 0) choose(group[i].series) }} rating={rating} />
      ) : (
        <section className="surface-sheet dan-panel dan-row" role="status">
          <b>{t('dan.title')}</b>
          <span className="dan-mode-empty">{t([0,3,6].includes(mode) ? 'dan.none' : 'dan.unsupported')}</span>
        </section>
      )}
    </div>
  )
}
