import { useState, useEffect } from 'react'
import { fetchPlayerDan, type DanSet } from '../network/api'

function normalizeSets(sets: DanSet[]): DanSet[] {
  return sets.flatMap((s): DanSet[] => {
    if (!s || (s.series && !['v3', 'v4', '6k', 'ring', 'catch'].includes(s.series))) return []
    const series = s.series ?? (s.mode === 6 ? 'ring' : s.mode === 3 ? 'catch'
      : s.mode === 0 && s.keyCount === 6 ? '6k' : undefined)
    const gated = series === 'ring' || series === 'catch' || series === '6k'
    const leaderboardOpen = gated ? s.leaderboardOpen : undefined
    const set = { ...s, series, leaderboardOpen }
    if (leaderboardOpen === false) return [{ ...set, courses: [], rating: undefined }]
    if (!Array.isArray(s.courses) || (!s.courses.length && !gated && series !== 'v4') ||
        !s.courses.every(c => c?.standard?.status)) return []
    if (series === '6k') {
      const rank = (label: string) => /^start/i.test(label) ? 0 : parseInt(label, 10)
      if (s.courses.every(c => Number.isFinite(rank(c.label)))) {
        set.courses = [...s.courses].sort((a, b) => rank(a.label) - rank(b.label))
      }
    }
    return [set]
  })
}

export function useDanSets(uid?: number) {
  const [response, setResponse] = useState<{ uid: number; sets: DanSet[] }>()
  useEffect(() => {
    if (!uid) return
    let active = true
    fetchPlayerDan(uid)
      .then(({ code, data }) => {
        if (
          active &&
          code === 0 &&
          data?.uid === uid &&
          Array.isArray(data.sets)
        ) {
          setResponse({
            uid,
            sets: normalizeSets(data.sets),
          })
        }
      })
      .catch(() => {
        if (active) setResponse(undefined)
      })
    return () => {
      active = false
    }
  }, [uid])
  return uid && response?.uid === uid ? response.sets : []
}
