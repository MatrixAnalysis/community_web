import { useEffect, useMemo, useState, type FormEvent } from 'react'
import './OnlineEvent.css'
import { PageShell } from '../../components/PageShell'
import { useAuth } from '../../context/AuthContext'
import { useDialog } from '../../context/DialogContext'
import { useToast } from '../../context/ToastContext'
import { useI18n } from '../../i18n'
import Error404 from '../errors/Error404'
import { useLoad } from '../../lib/useLoad'
import {
  fetchOnlineEventAccess,
  fetchOnlineEventAllowlist,
  fetchOnlineEventConfig,
  saveOnlineEventAllowlist,
  saveOnlineEventConfig,
  type OnlineEventAllowedUser,
  type RespOnlineEventAccess,
  type RespOnlineEventAllowlist,
} from '../../network/api'
import { parsePositiveIntId } from '../../utils/security'
import { vt } from '../../utils/v3Text'
import {
  buildOnlineEventConfigObject,
  emptyOnlineEventForm,
  normalizeOnlineEventForm,
  parseOnlineEventForm,
  parseWhitelistInput,
  validateOnlineEventForm,
  type OnlineEventAuthMode,
  type OnlineEventForm,
  type OnlineEventValidationError,
} from './onlineEventConfig'

type Access = { allowed: boolean; admin: boolean }

type PageData = {
  access: Access
  form: OnlineEventForm
  allowlist: OnlineEventAllowedUser[]
}

const FALLBACK: PageData = {
  access: { allowed: false, admin: false },
  form: emptyOnlineEventForm(),
  allowlist: [],
}

const parseAccess = (res: RespOnlineEventAccess | undefined): Access => {
  const allowed = res?.code === 0 && res.data?.allowed === true
  return {
    allowed,
    admin: allowed && res?.data?.admin === true,
  }
}

const parseAllowedUsers = (res: RespOnlineEventAllowlist | undefined): OnlineEventAllowedUser[] => {
  const list = res?.data?.list
  if (!Array.isArray(list)) return []
  const seen = new Set<number>()
  const out: OnlineEventAllowedUser[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const rawUid = record.uid ?? record.user_id ?? record.id
    const uid = typeof rawUid === 'number' ? rawUid : Number(rawUid)
    if (!Number.isSafeInteger(uid) || uid <= 1 || seen.has(uid)) continue
    seen.add(uid)
    const username =
      typeof record.username === 'string'
        ? record.username
        : typeof record.name === 'string'
          ? record.name
          : undefined
    out.push({ uid, username })
  }
  return out.sort((a, b) => a.uid - b.uid)
}

const saveErrorKey = (code: number): string => {
  if (code === -3) return 'admin.onlineEvent.error.permissionDenied'
  if (code === -1) return 'admin.onlineEvent.error.configInvalid'
  return 'common.tryAgainLater'
}

const allowlistErrorKey = (code: number): string => {
  if (code === -3) return 'admin.onlineEvent.error.permissionDenied'
  if (code === -1) return 'admin.onlineEvent.error.uidInvalid'
  return 'common.tryAgainLater'
}

export default function OnlineEvent() {
  const { lang, t } = useI18n()
  const { isLoggedIn, uid } = useAuth()
  const { confirm } = useDialog()
  const { toast } = useToast()

  const { data, loading, error, reload } = useLoad<PageData>(
    async () => {
      if (!isLoggedIn) return FALLBACK
      const accessRes = await fetchOnlineEventAccess()
      const access = parseAccess(accessRes)
      if (!access.allowed) {
        return { access, form: emptyOnlineEventForm(), allowlist: [] }
      }
      const configRes = await fetchOnlineEventConfig()
      if (configRes.code !== 0) {
        if (configRes.code === -3) {
          return { access: { allowed: false, admin: false }, form: emptyOnlineEventForm(), allowlist: [] }
        }
        throw new Error(configRes.message || 'config load failed')
      }
      const form = parseOnlineEventForm(configRes)
      let allowlist: OnlineEventAllowedUser[] = []
      if (access.admin) {
        const listRes = await fetchOnlineEventAllowlist()
        if (listRes.code === 0) allowlist = parseAllowedUsers(listRes)
      }
      return { access, form, allowlist }
    },
    [isLoggedIn, uid],
    FALLBACK,
  )

  const [form, setForm] = useState<OnlineEventForm>(emptyOnlineEventForm())
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newUid, setNewUid] = useState('')
  const [allowlistBusy, setAllowlistBusy] = useState(false)

  useEffect(() => {
    if (data.access.allowed) {
      document.title = `${vt(lang, 'admin.onlineEvent.title')} · Malody V`
    }
  }, [lang, data.access.allowed])

  useEffect(() => {
    setForm(data.form)
    setAttempted(false)
    setAdding(false)
    setNewUid('')
  }, [data])

  const validationErrors = useMemo(() => validateOnlineEventForm(form), [form])
  const fieldError = (field: OnlineEventValidationError['field']) =>
    attempted ? validationErrors.find((err) => err.field === field) : undefined
  const normalizedPreview = useMemo(() => buildOnlineEventConfigObject(form), [form])

  const patchForm = (patch: Partial<OnlineEventForm>) => {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  const handleSave = async (evt: FormEvent) => {
    evt.preventDefault()
    if (saving) return
    setAttempted(true)
    const errors = validateOnlineEventForm(form)
    if (errors.length > 0) {
      toast(vt(lang, errors[0].key), 'error')
      return
    }
    const payload = normalizeOnlineEventForm(form)
    setSaving(true)
    try {
      const res = await saveOnlineEventConfig(payload)
      if (res.code !== 0) {
        toast(vt(lang, saveErrorKey(res.code)), 'error')
        return
      }
      toast(vt(lang, 'admin.onlineEvent.saved'), 'success')
      reload()
    } catch {
      toast(vt(lang, 'common.tryAgainLater'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleAddAllowed = async (evt: FormEvent) => {
    evt.preventDefault()
    if (allowlistBusy) return
    const parsed = parsePositiveIntId(newUid)
    if (!parsed || parsed <= 1) {
      toast(vt(lang, 'admin.onlineEvent.error.uidInvalid'), 'error')
      return
    }
    setAllowlistBusy(true)
    try {
      const res = await saveOnlineEventAllowlist({ act: 'add', uid: parsed })
      if (res.code !== 0) {
        toast(vt(lang, allowlistErrorKey(res.code)), 'error')
        return
      }
      toast(vt(lang, 'admin.onlineEvent.allowlistAdded'), 'success')
      setAdding(false)
      setNewUid('')
      reload()
    } catch {
      toast(vt(lang, 'common.tryAgainLater'), 'error')
    } finally {
      setAllowlistBusy(false)
    }
  }

  const handleRemoveAllowed = async (target: OnlineEventAllowedUser) => {
    if (allowlistBusy) return
    const ok = await confirm({
      title: vt(lang, 'admin.onlineEvent.allowlistRemoveTitle'),
      message: vt(lang, 'admin.onlineEvent.allowlistRemoveMsg', { uid: target.uid }),
      confirmLabel: t('Delete'),
      danger: true,
    })
    if (!ok) return
    setAllowlistBusy(true)
    try {
      const res = await saveOnlineEventAllowlist({ act: 'del', uid: target.uid })
      if (res.code !== 0) {
        toast(vt(lang, allowlistErrorKey(res.code)), 'error')
        return
      }
      toast(vt(lang, 'admin.onlineEvent.allowlistRemoved'), 'success')
      reload()
    } catch {
      toast(vt(lang, 'common.tryAgainLater'), 'error')
    } finally {
      setAllowlistBusy(false)
    }
  }

  if (!isLoggedIn) return <Error404 />

  if (loading) {
    return (
      <PageShell>
        <section className="page-head">
          <h1>{vt(lang, 'admin.onlineEvent.title')}</h1>
          <p className="page-head-sub">{vt(lang, 'admin.onlineEvent.sub')}</p>
        </section>
        <div className="surface-sheet form-stack" aria-busy="true">
          <div className="skel-block" style={{ inlineSize: '36%', blockSize: 18 }} />
          <div className="skel-block" style={{ inlineSize: '100%', blockSize: 44 }} />
          <div className="skel-block" style={{ inlineSize: '100%', blockSize: 44 }} />
        </div>
      </PageShell>
    )
  }

  if (error) {
    return (
      <PageShell>
        <section className="page-head">
          <h1>{vt(lang, 'admin.onlineEvent.title')}</h1>
          <p className="page-head-sub">{vt(lang, 'admin.onlineEvent.sub')}</p>
        </section>
        <div className="surface-sheet form-stack">
          <p>{vt(lang, 'admin.onlineEvent.loadFailed')}</p>
          <div className="form-actions">
            <button type="button" className="btn-ink btn-sm" onClick={reload}>
              {vt(lang, 'admin.onlineEvent.reload')}
            </button>
          </div>
        </div>
      </PageShell>
    )
  }

  if (!data.access.allowed) return <Error404 />

  const serverError = fieldError('server')
  const whitelistError = fieldError('whitelist')
  const authModeError = fieldError('authMode')
  const authPathError = fieldError('authPath')

  return (
    <PageShell>
      <section className="page-head">
        <div className="page-head-row">
          <div>
            <h1>{vt(lang, 'admin.onlineEvent.title')}</h1>
            <p className="page-head-sub">{vt(lang, 'admin.onlineEvent.sub')}</p>
          </div>
          <span className="pill-tag">
            {vt(lang, data.access.admin ? 'admin.onlineEvent.roleAdmin' : 'admin.onlineEvent.roleAllowed')}
          </span>
        </div>
      </section>

      <section className="section-block online-event-admin">
        <article className="v3-config-sheet">
          <div className="v3-config-head">
            <div className="v3-config-title-group">
              <h2 className="v3-config-title">{vt(lang, 'admin.onlineEvent.configTitle')}</h2>
              <span className="v3-config-hint">{vt(lang, 'admin.onlineEvent.configHint')}</span>
            </div>
            <div className="v3-config-actions">
              <button
                type="button"
                className="btn-white btn-sm"
                disabled={saving}
                onClick={reload}
              >
                {vt(lang, 'admin.onlineEvent.reload')}
              </button>
            </div>
          </div>

          <form className="online-event-form" onSubmit={handleSave} noValidate>
            <div className="online-event-field">
              <label htmlFor="online-event-server">{vt(lang, 'admin.onlineEvent.field.server')}</label>
              <input
                id="online-event-server"
                className={`v3-config-input mono${serverError ? ' is-invalid' : ''}`}
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={form.server}
                placeholder="https://events.example.com/"
                aria-invalid={Boolean(serverError)}
                onChange={(e) => patchForm({ server: e.target.value })}
              />
              <span className="form-hint">{vt(lang, 'admin.onlineEvent.field.serverHint')}</span>
              {serverError && (
                <span className="online-event-error" role="alert">
                  {vt(lang, serverError.key)}
                </span>
              )}
            </div>

            <div className="online-event-field">
              <label htmlFor="online-event-whitelist">
                {vt(lang, 'admin.onlineEvent.field.whitelist')}
              </label>
              <textarea
                id="online-event-whitelist"
                className={`online-event-textarea mono${whitelistError ? ' is-invalid' : ''}`}
                rows={4}
                spellCheck={false}
                value={form.whitelist.join('\n')}
                placeholder={'https://events.example.com/\nhttps://*.example.com/'}
                aria-invalid={Boolean(whitelistError)}
                onChange={(e) => patchForm({ whitelist: parseWhitelistInput(e.target.value) })}
              />
              <span className="form-hint">{vt(lang, 'admin.onlineEvent.field.whitelistHint')}</span>
              {whitelistError && (
                <span className="online-event-error" role="alert">
                  {vt(lang, whitelistError.key)}
                </span>
              )}
            </div>

            <div className="online-event-grid-2">
              <div className="online-event-field">
                <label htmlFor="online-event-auth-mode">
                  {vt(lang, 'admin.onlineEvent.field.authMode')}
                </label>
                <select
                  id="online-event-auth-mode"
                  className="online-event-select"
                  value={form.authMode}
                  aria-invalid={Boolean(authModeError)}
                  onChange={(e) =>
                    patchForm({ authMode: e.target.value as OnlineEventAuthMode })
                  }
                >
                  <option value="">{vt(lang, 'admin.onlineEvent.field.authModeAnonymous')}</option>
                  <option value="storeKey">{vt(lang, 'admin.onlineEvent.field.authModeStoreKey')}</option>
                </select>
                <span className="form-hint">{vt(lang, 'admin.onlineEvent.field.authModeHint')}</span>
                {authModeError && (
                  <span className="online-event-error" role="alert">
                    {vt(lang, authModeError.key)}
                  </span>
                )}
              </div>

              <div className="online-event-field">
                <label htmlFor="online-event-auth-path">
                  {vt(lang, 'admin.onlineEvent.field.authPath')}
                </label>
                <input
                  id="online-event-auth-path"
                  className={`v3-config-input mono${authPathError ? ' is-invalid' : ''}`}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={form.authPath}
                  placeholder="/__mav_auth"
                  aria-invalid={Boolean(authPathError)}
                  onChange={(e) => patchForm({ authPath: e.target.value })}
                />
                <span className="form-hint">{vt(lang, 'admin.onlineEvent.field.authPathHint')}</span>
                {authPathError && (
                  <span className="online-event-error" role="alert">
                    {vt(lang, authPathError.key)}
                  </span>
                )}
              </div>
            </div>

            <div className="online-event-preview">
              <div className="online-event-preview-head">
                <strong>{vt(lang, 'admin.onlineEvent.preview')}</strong>
                <span className="form-hint">{vt(lang, 'admin.onlineEvent.previewHint')}</span>
              </div>
              <pre>{JSON.stringify(normalizedPreview, null, 2)}</pre>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-ink btn-sm" disabled={saving}>
                {saving ? vt(lang, 'admin.onlineEvent.saving') : vt(lang, 'admin.onlineEvent.save')}
              </button>
            </div>
          </form>
        </article>

        {data.access.admin && (
          <article className="v3-config-sheet">
            <div className="v3-config-head">
              <div className="v3-config-title-group">
                <h2 className="v3-config-title">{vt(lang, 'admin.onlineEvent.allowlistTitle')}</h2>
                <span className="pill-tag mono num">{data.allowlist.length}</span>
                <span className="v3-config-hint">{vt(lang, 'admin.onlineEvent.allowlistHint')}</span>
              </div>
              {!adding && (
                <div className="v3-config-actions">
                  <button
                    type="button"
                    className="btn-ink btn-sm"
                    disabled={allowlistBusy}
                    onClick={() => setAdding(true)}
                  >
                    + {vt(lang, 'admin.onlineEvent.allowlistAdd')}
                  </button>
                </div>
              )}
            </div>

            {adding && (
              <form className="v3-config-inline-bar" onSubmit={handleAddAllowed}>
                <input
                  className="v3-config-input mono v3-pub-add-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={newUid}
                  placeholder={vt(lang, 'admin.onlineEvent.uidPlaceholder')}
                  aria-label={vt(lang, 'admin.onlineEvent.uidPlaceholder')}
                  onChange={(e) => setNewUid(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-ink btn-sm"
                  disabled={allowlistBusy || !newUid.trim()}
                >
                  {t('Confirm')}
                </button>
                <button
                  type="button"
                  className="btn-white btn-sm"
                  onClick={() => {
                    setAdding(false)
                    setNewUid('')
                  }}
                >
                  {t('Cancel')}
                </button>
              </form>
            )}

            <div className="v3-config-body">
              <div className="v3-config-grid-wrap">
                <div className="v3-config-cols is-pub-assist is-readonly" aria-hidden="true">
                  <span>{vt(lang, 'admin.onlineEvent.colUid')}</span>
                  <span>{vt(lang, 'admin.onlineEvent.colUser')}</span>
                  <span className="is-right">{vt(lang, 'admin.onlineEvent.colAction')}</span>
                </div>
                <div className="v3-config-rows">
                  {data.allowlist.length === 0 ? (
                    <div className="v3-config-empty">
                      {vt(lang, 'admin.onlineEvent.allowlistEmpty')}
                    </div>
                  ) : (
                    data.allowlist.map((item, idx) => (
                      <div
                        key={`${item.uid}-${idx}`}
                        className="v3-config-row is-pub-assist is-readonly"
                      >
                        <span className="mono online-event-allow-uid">{item.uid}</span>
                        <span className="online-event-allow-name">{item.username || '—'}</span>
                        <div className="is-right">
                          <button
                            type="button"
                            className="btn-danger-soft"
                            disabled={allowlistBusy}
                            onClick={() => void handleRemoveAllowed(item)}
                          >
                            {t('Delete')}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </article>
        )}
      </section>
    </PageShell>
  )
}
