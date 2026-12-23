import { useState, useEffect } from 'react'
import { fetchPlayerDan, type DanSet } from '../network/api'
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
            sets: data.sets.filter(
              (s) =>
                Array.isArray(s?.courses) &&
                (!s.series || ['v3', 'v4', '6k', 'ring', 'catch'].includes(s.series)) &&
                (s.courses.length || s.series === 'v4') &&
                s.courses.every((c) => c?.standard?.status),
            ),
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
