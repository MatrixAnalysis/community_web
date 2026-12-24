import { danDisplay } from './danDisplay'
import { useTheme } from '../context/ThemeContext'
import { type ReactNode, useRef, useState } from 'react'
import {
  type DanSet,
  type DanPlay,
  type DanRating,
  type DanRecord,
} from '../network/api'
import { modeLabel } from '../utils/formatters'
import { useI18n } from '../i18n'
import '../styles/dan.css'

type Course = DanSet['courses'][number]
type Track = 'standard' | 'gokou'
function Logo({ course, track }: { course?: Course; track: Track }) {
  const { resolvedTheme } = useTheme()
  if (!course) return <>—</>
  const { mark, label } = course
  if (!mark || !/^(REG-(0[0-9]|10)|EX-(0[1-9]|FINAL))$/.test(mark))
    return <strong className="dan-word">{label}</strong>
  // Dark folders contain pale artwork for dark surfaces.
  const darkSurface = mark === 'EX-FINAL' && resolvedTheme === 'dark'
  const folder = track === 'standard'
    ? (darkSurface ? 'Standard_Dark' : 'Standard')
    : (darkSurface ? 'Gokou_Dark' : 'Gokou_Light')
  return (
    <img
      className="dan-logo"
      alt={label}
      src={import.meta.env.BASE_URL + 'dan/' + folder + '/' + mark + '.webp'}
    />
  )
}
function Score({ play }: { play: DanPlay }) {
  return (
    <strong className="dan-score">
      <span
        style={{
          color: {
            A: '#a5edb4',
            B: '#c5e94d',
            C: '#efdb79',
            D: '#f5a04b',
            E: '#ff4545',
          }[play.judge],
        }}
      >
        {play.judge}
      </span>{' '}
      {play.acc.toFixed(2)}%
    </strong>
  )
}
function Stats({ play }: { play: DanPlay }) {
  return (
    play.stats && (
      <div className="dan-stats">
        {play.stats.map((n, i) => (
          <div key={i}>
            <small>
              {['SCORE', 'MAX COMBO', 'BEST', 'COOL', 'GOOD', 'MISS'][i]}
            </small>
            <br />
            <b>{n.toLocaleString()}</b>
          </div>
        ))}
      </div>
    )
  )
}
function Result({ series, mark, record, track, mode }: { series: DanSet["series"]; mark?: string; record: DanRecord; track: Track; mode: number }) {
  const { t } = useI18n()
  const { play, status, best, singles } = record
  const { line, mismatch, note } = danDisplay(series, mark, record)
  const pass = status === 'PASS'
  const [first, setFirst] = useState(false)
  return (
    <>
      <div className="dan-row">
        <b data-result={status}>
          {status === 'NONE' ? t('dan.none') : status}
        </b>
        {play && (
          <>
            <span>{play.client}</span>
            <time>{play.date}</time>
            {Array.isArray(play.mods) && <span>{play.mods.join(' + ') || t('dan.noMods')}</span>}
          </>
        )}
        <span>
          {t('dan.line')}  {line === undefined ? '—' : line.toFixed(2) + '%'}
          {mismatch && <small> ({t('dan.apiLine')} {record.line.toFixed(2)}%)</small>}
        </span>
        {play && <Score play={play} />}
      </div>
      {note && <p>{t(note)}</p>}
      {import.meta.env.DEV && new URLSearchParams(window.location.search).get('danDebug') === '1' && (
        <details className="dan-debug">
          <summary>API · {series} / {mark} / {track}</summary>
          <pre>{JSON.stringify(record, null, 2)}</pre>
        </details>
      )}
      {pass && !play && <p>{t('dan.noDetails')}</p>}
      {play && (
        <>
          <Stats play={play} />
          {pass &&
            track === 'standard' &&
            best &&
            (mode === 6 ? best.judge === 'E' : best.judge !== 'D' && best.judge !== 'E') &&
            best.acc > play.acc &&
            best.acc >= record.line && (
              <details>
                <summary>
                  {t('dan.best')} · {best.client} · {best.date}{' '}
                  <Score play={best} />
                </summary>
                <Stats play={best} />
              </details>
            )}
        </>
      )}

      {singles?.length ? (
        <>
          <div className="dan-row">
            <strong>{t('dan.single')}</strong>
            {singles.some((s) => s.first) && (
              <button className="dan-more" onClick={() => setFirst(!first)}>
                {t(first ? 'dan.pb' : 'dan.first')}
              </button>
            )}
          </div>
          <div className="dan-units">
            {singles.map((s) => {
              const row = first ? s.first : s
              return (
                <div key={s.cid}>
                  <div className="dan-row">
                    <b>{s.skill}</b>
                    <b className="dan-more" data-result={row?.status}>
                      {(row && row.status !== 'NONE' ? row.status : '—')}
                    </b>
                  </div>
                  <p>{s.title}</p>
                  <small>CID {s.cid}</small>
                  {row?.play && (
                    <>
                      <div className="dan-row">
                        <Score play={row.play} />
                      </div>
                      <small>
                        {row.play.client} · {row.play.date}
                      </small>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </>
      ) : null}
    </>
  )
}
function Radar({ data }: { data: DanRating }) {
  const { axes, max } = data
  const points = (scale?: number) =>
    axes
      .map((axis, i) => {
        const angle = (2 * Math.PI * i) / axes.length
        const r = 90 * (scale ?? Math.max(0, Math.min(1, axis.value / max)))
        return [100 + Math.sin(angle) * r, 100 - Math.cos(angle) * r].join(',')
      })
      .join(' ')
  return (
    <div className="dan-radar">
      {max > 0 && axes.length >= 3 && (
        <svg viewBox="0 0 200 200" aria-hidden="true">
          {[0.25, 0.5, 0.75, 1].map((n) => (
            <polygon
              key={n}
              points={points(n)}
              fill="none"
              stroke="currentColor"
              opacity=".18"
            />
          ))}
          <polygon points={points()} fill="#23b7a345" stroke="#23b7a3" />
          {axes.map((axis, i) => (
            <text
              key={axis.name}
              x={100 + 95 * Math.sin((2 * Math.PI * i) / axes.length)}
              y={103 - 95 * Math.cos((2 * Math.PI * i) / axes.length)}
              textAnchor="middle"
              fontSize="9"
              fill="currentColor"
            >
              {i + 1}
            </text>
          ))}
        </svg>
      )}
      <div>
        <h2>{data.score}</h2>
        {axes.map((a, i) => (
          <p key={a.name}>
            {i + 1}. {a.name} <b>{a.label}</b> · CID {a.cid}
          </p>
        ))}
      </div>
    </div>
  )
}
export function DanProfile({
  sets,
  index,
  select,
  rating,
  sortControl,
}: {
  sortControl?: ReactNode
  sets: DanSet[]
  index: number
  select: (n: number) => void
  rating: boolean
}) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [track, setTrack] = useState<Track>('standard')
  const [expanded, setExpanded] = useState<string[]>([])
  const [view, setView] = useState({
    index: 0,
    track: 'standard' as Track,
    skills: false,
    cid: 0,
    year: false,
  })
  const selected = sets[index] ?? sets[0]
  const notice = (s: DanSet) => s.leaderboardOpen === false
    ? t('dan.closedLeaderboard')
    : !s.courses.length ? t(s.series === 'v4' ? 'dan.empty' : 'dan.none') : null
  const visible = sets.filter(
    (s) =>
      s === selected &&
      s.keyCount === selected.keyCount &&
      s.courses.length,
  )
  const name = (s: DanSet) =>
    s.name ??
    ([modeLabel(s.mode), s.keyCount ? s.keyCount + 'K' : '', s.version]
          .filter(Boolean)
          .join(' '))
  const available = (s: DanSet) =>
    s.courses.some((c) => c.gokou)
  const list = (s: DanSet, key: Track) => s.courses.filter((c) => c[key])
  const highest = (s: DanSet, key: Track) =>
    list(s, key)
      .filter((c) => c[key]?.status === 'PASS')
      .at(-1)
  const active = sets[view.index] ?? selected
  const key = available(active) ? view.track : 'standard'
  const courses = list(active, key)
  const course =
    courses.find((c) => c.cid === view.cid) ??
    highest(active, key) ??
    courses[0]
  const data = rating
    ? key === 'standard'
      ? active.rating
      : active.rating?.gokou
    : undefined
  const graph = view.year ? data?.year : data?.lifetime
  const open = (s: DanSet, skills = false, cid = 0) => {
    setView({ index: sets.indexOf(s), skills, cid, track, year: false })
    dialog.current?.showModal()
  }
  const toggle = (id: string) =>
    setExpanded((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  function banner(s: DanSet, c: Course) {
    const file =
      s.mode === 3
          ? 'catch'
          : s.mode === 6
            ? 'ring'
            : s.keyCount === 6
              ? '6k'
              : s.series === 'v4'
                ? null
                : c.mark?.startsWith('EX-')
                  ? 'extra'
                  : 'regular'
    return file ? (
      <img
        className="dan-cover"
        alt=""
        src={import.meta.env.BASE_URL + 'dan/covers/' + file + '.webp'}
      />
    ) : null
  }
  function tabs(current: Track, change: (v: Track) => void) {
    return (['standard', 'gokou'] as const).map((v) => (
      <button key={v} aria-pressed={current === v} onClick={() => change(v)}>
        {t('dan.' + v)}
      </button>
    ))
  }
  const ruleLabel = (s: DanSet) => {
    const rule = s.series === 'ring' ? 'E ≥ 97%' :
      s.series === 'catch' || s.series === '6k' ? 'C ≥ 96%' : ''
    if (s.series === 'v4') return null
    return <small>{rule && rule + ' · '}{t('dan.allowed')} · Const / Flip / Dash / Rush / Random</small>
  }
  const groups = [...new Set(courses.map((c) => c.group ?? ''))]
  return (
    <section className="dan-panel">
      <div className="dan-row">
        <b>{t('dan.title')}</b>
        {sets.length === 1 ? <span>{name(selected)}</span> : (
          <select
            aria-label={t('dan.title')}
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            {sets.map((s, i) => (
              <option key={i} value={i}>
                {name(s)}
              </option>
            ))}
          </select>
        )}
        {sortControl}
        {ruleLabel(selected)}
        {visible.some(available) && tabs(track, setTrack)}
        {!!selected.courses.length && <button className="dan-more" onClick={() => open(selected)}>
          {t('dan.records')}
        </button>}
        {rating && selected.courses.length > 0 && selected.rating && (
          <button className="dan-accent" onClick={() => open(selected, true)}>
            {t('dan.rating')}
          </button>
        )}
      </div>
      {notice(selected) && <p role="status" className="dan-mode-empty">{notice(selected)}</p>}
      {visible.map((s) => {
        const k = available(s) ? track : 'standard'
        const peak = highest(s, k)
        const record = peak?.[k]
        const id = (s.series ?? name(s)) + '-' + k
        const unfolded = expanded.includes(id)
        return (
          <div key={id} className="dan-block">
            <button
              className="dan-hero"
              aria-expanded={unfolded}
              onClick={() => toggle(id)}
            >
              {peak && banner(s, peak)}
              <span>
                <span className="dan-row">
                  <Logo course={peak} track={k} />
                  {record?.play && <Score play={record.play} />}
                </span>
                <small>
                  {name(s)} · {t('dan.high')}
                </small>
              </span>
              <span className="dan-more">
                {record?.play ? (
                  <>
                    {t('dan.achieved')} {record.play.date} ·{' '}
                    {record.play.client}
                  </>
                ) : (
                  t(peak ? 'dan.noDetails' : 'dan.none')
                )}
              </span>
              <span>{unfolded ? '⌃' : '⌄'}</span>
            </button>
            {unfolded && (
              <>
                {record && <Result series={s.series} mark={peak?.mark} key={peak?.cid} mode={s.mode} record={record} track={k} />}
                {list(s, k)
                  .reverse()
                  .filter((c) => c !== peak)
                  .map((c) => {
                    const r = c[k]!
                    return (
                      <button
                        key={c.cid}
                        className="dan-line" data-unplayed={r.status === 'NONE'}
                        onClick={() => open(s, false, c.cid)}
                      >
                        {banner(s, c)}
                        <Logo course={c} track={k} />
                        <b data-result={r.status}>
                          {(r.status === 'NONE' ? t('dan.none') : r.status)}
                        </b>
                        {r.play ? <Score play={r.play} /> : <span>{r.status === 'PASS' ? t('dan.noDetails') : '—'}</span>}
                        <time>{r.play?.date}</time>›
                      </button>
                    )
                  })}
              </>
            )}
          </div>
        )
      })}
      <dialog
        ref={dialog}
        aria-label={t('dan.title')}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          if (
            e.target === e.currentTarget &&
            (e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom)
          )
            e.currentTarget.close()
        }}
      >
        <div className="dan-row">
          <b>{name(active)}</b>{ruleLabel(active)}
          <button
            className="dan-more"
            aria-pressed={!view.skills}
            onClick={() => setView({ ...view, skills: false })}
          >
            {t('dan.records')}
          </button>
          {rating && !notice(active) && active.rating && (
            <button
              aria-pressed={view.skills}
              onClick={() => setView({ ...view, skills: true })}
            >
              {t('dan.rating')}
            </button>
          )}
          <button
            aria-label={t('dan.close')}
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <div className="dan-row">
          {sets.length > 1 && sets.map((s, i) => (
            <button
              key={i}
              aria-pressed={active === s}
              onClick={() => {
                select(i)
                setView({ ...view, index: i, cid: 0, skills: view.skills && !!s.rating })
              }}
            >
              {name(s)}
            </button>
          ))}
          {available(active) &&
            tabs(key, (v) => {
              setTrack(v)
              setView({ ...view, track: v, cid: 0 })
            })}
        </div>
        {notice(active) ? <p role="status">{notice(active)}</p> : view.skills ? (
          <>
            <div className="dan-row">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  aria-pressed={view.year === v}
                  onClick={() => setView({ ...view, year: v })}
                >
                  {t(v ? 'dan.year' : 'dan.life')}
                </button>
              ))}
              <small>{t('dan.estimate')}</small>
            </div>
            {graph ? <Radar data={graph} /> : <p>{t('dan.empty')}</p>}
          </>
        ) : (
          <>
            {groups.map((group) => (
              <div key={group} className="dan-list">
                <b>{group}</b>
                {courses
                  .filter((c) => (c.group ?? '') === group)
                  .map((c) => (
                    <button
                      key={c.cid}
                      aria-pressed={course === c}
                      data-unplayed={c[key]?.status === 'NONE'}
                      data-pass={c[key]?.status === 'PASS'}
                      onClick={() => setView({ ...view, cid: c.cid })}
                    >
                      <Logo course={c} track={key} />
                    </button>
                  ))}
              </div>
            ))}
            {course ? (
              <>
                <h3>
                  {course.label} · CID {course.cid}
                </h3>
                <Result
                  key={view.index + key + course.cid}
                  track={key}
                  series={active.series} mark={course.mark}
                  mode={active.mode}
                  record={course[key]!}
                />
              </>
            ) : (
              <p>{t('dan.empty')}</p>
            )}
          </>
        )}
      </dialog>
    </section>
  )
}
