import { useState, useEffect } from 'react'
import { fetchPlayerDan } from '../network/api'
import { prepareDan } from './danDisplay'

export function useDanSets(uid?: number) {
  const [attempt, change] = useState(0)
  const [response, save] = useState<{uid:number; result?: ReturnType<typeof prepareDan>; raw?: unknown}>()
  const debug = import.meta.env.DEV && new URLSearchParams(window.location.search).get('danDebug') === '1'
  useEffect(() => {
    save(undefined)
    if (!uid) return
    let active = true
    fetchPlayerDan(uid).then(payload => {
      if (!active) return
      const {code,data} = payload
      if (code !== 0 || data?.uid !== uid || !Array.isArray(data.sets)) {
        save({uid})
        return
      }
      save({uid, result:prepareDan(data.sets), raw:debug ? payload : undefined})
    }).catch(() => { if (active) save({uid}) })
    return () => { active = false }
  }, [uid,attempt,debug])
  const current = uid && response?.uid === uid ? response : undefined
  return {sets:current?.result?.sets ?? [], skipped:current?.result?.skipped ?? [],
    raw:current?.raw, retry:()=>change(n=>n+1),
    state:!uid?'off':!current?'loading':!current.result?'error':current.result.sets.length?'ready':'empty'}
}
