import type { DanRecord, DanSet } from '../network/api'

// Display only. The server owns eligibility, MOD validation and certification.
export function danDisplay(series: DanSet['series'], mark: string | undefined, record: DanRecord) {
  const { play, status, failReason } = record
  let line = Number.isFinite(record.line) ? record.line : undefined
  const match = mark?.match(/^(REG-(0[0-9]|10)|EX-(0[1-9]|FINAL))$/)
  if (series === 'v3' && match && (play?.client === 'Malody V' || play?.client === '4.3.7')) {
    const level = match[2] ?? match[3]
    const high = level === 'FINAL' || Number(level) >= 6
    line = (match[2] ? 95 : 96) + (play.client === 'Malody V' && high ? 0.5 : 0)
  }
  const mismatch = Number.isFinite(record.line) && line !== record.line
  const note = status !== 'FAIL' ? undefined
    : failReason === 'INVALID_MOD' ? 'dan.invalid'
    : play && line !== undefined && play.acc >= line ? 'dan.checkEligibility' : undefined
  return { line, mismatch, note }
}
