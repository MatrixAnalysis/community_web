export type OnlineEventAuthMode = '' | 'storeKey'

export type OnlineEventForm = {
  server: string
  whitelist: string[]
  authMode: OnlineEventAuthMode
  authPath: string
}

export type OnlineEventField = 'server' | 'whitelist' | 'authMode' | 'authPath'

export type OnlineEventValidationError = {
  field: OnlineEventField
  key: string
}

export const DEFAULT_ONLINE_EVENT_AUTH_PATH = '/__mav_auth'

export const emptyOnlineEventForm = (): OnlineEventForm => ({
  server: '',
  whitelist: [],
  authMode: '',
  authPath: DEFAULT_ONLINE_EVENT_AUTH_PATH,
})

const MAX_SERVER_LENGTH = 2048
const MAX_RULE_LENGTH = 2048
const MAX_RULES = 100
const MAX_AUTH_PATH_LENGTH = 512

const hasForbiddenUrlChars = (raw: string): boolean => {
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f || raw[i] === '\\') return true
  }
  return false
}

const normalizePath = (path: string): string => {
  if (!path || path === '/') return '/'
  const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path
  return trimmed || '/'
}

const splitWhitelistLines = (raw: readonly string[]): string[] =>
  raw.map((line) => line.trim()).filter((line) => line.length > 0)

type ParsedRule = {
  key: string
  host: string
  wildcard: boolean
  port: number
  path: string
}

const parseWhitelistRule = (input: string): ParsedRule | null => {
  const raw = input.trim()
  if (!raw || raw.length > MAX_RULE_LENGTH || hasForbiddenUrlChars(raw)) return null
  if (!/^https:\/\//i.test(raw)) return null
  const rest = raw.slice('https://'.length)
  if (!rest || rest.includes('?') || rest.includes('#') || rest.includes('@')) return null

  const slashIndex = rest.indexOf('/')
  const authority = slashIndex >= 0 ? rest.slice(0, slashIndex) : rest
  const pathPart = slashIndex >= 0 ? rest.slice(slashIndex) : '/'
  if (!authority) return null

  let hostPart = authority
  let port = 443
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']')
    if (close <= 1) return null
    hostPart = authority.slice(0, close + 1)
    const after = authority.slice(close + 1)
    if (after) {
      if (!after.startsWith(':')) return null
      if (!/^\d{1,5}$/.test(after.slice(1))) return null
      port = Number(after.slice(1))
      if (port < 1 || port > 65535) return null
    }
  } else {
    const colon = authority.lastIndexOf(':')
    if (colon >= 0) {
      if (authority.indexOf(':') !== colon) return null
      const portText = authority.slice(colon + 1)
      if (!/^\d{1,5}$/.test(portText)) return null
      port = Number(portText)
      if (port < 1 || port > 65535) return null
      hostPart = authority.slice(0, colon)
    }
  }

  const hostLower = hostPart.toLowerCase()
  let wildcard = false
  let host = hostLower
  if (host.startsWith('*.')) {
    wildcard = true
    host = host.slice(2)
  }
  if (!host || host.includes('*') || host.length > 253) return null
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) return null
  if (wildcard && !host.includes('.')) return null

  const isIpv6 = hostLower.startsWith('[') && hostLower.endsWith(']')
  if (isIpv6) {
    if (wildcard) return null
    host = hostLower
  } else if (!/^[a-z0-9.-]+$/i.test(host)) {
    return null
  }

  if (!pathPart.startsWith('/')) return null
  const lowerPath = pathPart.toLowerCase()
  if (lowerPath.includes('%2f') || lowerPath.includes('%5c')) return null
  const path = normalizePath(pathPart)
  for (const segment of path.split('/')) {
    if (segment === '.' || segment === '..') return null
  }

  const hostForUrl = wildcard ? `*.${host}` : host
  const portForUrl = port === 443 ? '' : `:${port}`
  const key = `https://${hostForUrl}${portForUrl}${path}`
  return { key, host, wildcard, port, path }
}

const hostMatches = (rule: ParsedRule, host: string): boolean => {
  const normalizedHost = host.toLowerCase()
  if (rule.host.startsWith('[')) return normalizedHost === rule.host
  return rule.wildcard
    ? normalizedHost.length > rule.host.length + 1 &&
        normalizedHost.endsWith(`.${rule.host}`)
    : normalizedHost === rule.host
}

const pathMatches = (rulePath: string, path: string): boolean => {
  if (rulePath === '/') return true
  return (
    path === rulePath ||
    (path.length > rulePath.length &&
      path.startsWith(rulePath) &&
      path.charAt(rulePath.length) === '/')
  )
}

const isAllowedByRules = (
  target: { host: string; port: number; path: string },
  rules: ParsedRule[],
): boolean =>
  rules.some(
    (rule) =>
      rule.port === target.port &&
      hostMatches(rule, target.host) &&
      pathMatches(rule.path, target.path),
  )

const parseHttpsOriginTarget = (
  raw: string,
): { host: string; port: number; path: string } | null => {
  const trimmed = raw.trim()
  if (!trimmed || hasForbiddenUrlChars(trimmed)) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (!parsed.hostname || parsed.username || parsed.password) return null
  if (parsed.search || parsed.hash) return null
  const lowerPath = (parsed.pathname || '/').toLowerCase()
  if (lowerPath.includes('%2f') || lowerPath.includes('%5c')) return null
  return {
    host: parsed.hostname.toLowerCase(),
    port: parsed.port ? Number(parsed.port) : 443,
    path: normalizePath(parsed.pathname || '/'),
  }
}

export const normalizeServerUrl = (raw: string): string => {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return trimmed
    if (!parsed.pathname.endsWith('/')) parsed.pathname = `${parsed.pathname}/`
    return parsed.toString()
  } catch {
    return trimmed
  }
}

const validateAuthPath = (authPath: string, server: string, rules: ParsedRule[]): boolean => {
  const path = authPath.trim()
  if (!path || path.length > MAX_AUTH_PATH_LENGTH) return false
  if (!path.startsWith('/') || path.includes('//')) return false
  if (
    path.includes('://') ||
    path.includes('?') ||
    path.includes('#') ||
    path.includes('\\') ||
    hasForbiddenUrlChars(path)
  ) {
    return false
  }
  const lowerPath = path.toLowerCase()
  if (lowerPath.includes('%2f') || lowerPath.includes('%5c')) return false
  for (const segment of path.split('/')) {
    if (segment === '.' || segment === '..') return false
  }
  let resolved: URL
  let serverUrl: URL
  try {
    resolved = new URL(path, server)
    serverUrl = new URL(server)
  } catch {
    return false
  }
  if (
    resolved.protocol !== serverUrl.protocol ||
    resolved.hostname.toLowerCase() !== serverUrl.hostname.toLowerCase() ||
    (resolved.port || '443') !== (serverUrl.port || '443')
  ) {
    return false
  }
  const target = parseHttpsOriginTarget(resolved.toString())
  if (!target) return false
  return isAllowedByRules(target, rules)
}

export const validateOnlineEventForm = (form: OnlineEventForm): OnlineEventValidationError[] => {
  const errors: OnlineEventValidationError[] = []
  const serverRaw = form.server.trim()
  const whitelist = splitWhitelistLines(form.whitelist)

  if (!serverRaw) {
    errors.push({ field: 'server', key: 'admin.onlineEvent.error.serverRequired' })
  } else if (serverRaw.length > MAX_SERVER_LENGTH || hasForbiddenUrlChars(serverRaw)) {
    errors.push({ field: 'server', key: 'admin.onlineEvent.error.serverInvalid' })
  } else {
    let parsed: URL | null = null
    try {
      parsed = new URL(serverRaw)
    } catch {
      parsed = null
    }
    const serverPath = (parsed?.pathname || '/').toLowerCase()
    if (
      !parsed ||
      parsed.protocol !== 'https:' ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      parsed.hostname.includes('*') ||
      serverPath.includes('%2f') ||
      serverPath.includes('%5c')
    ) {
      errors.push({ field: 'server', key: 'admin.onlineEvent.error.serverInvalid' })
    } else {
      const normalizedServer = normalizeServerUrl(serverRaw)
      const serverTarget = parseHttpsOriginTarget(normalizedServer)
      if (!serverTarget) {
        errors.push({ field: 'server', key: 'admin.onlineEvent.error.serverInvalid' })
      }
      const parsedRules: ParsedRule[] = []
      if (whitelist.length === 0) {
        errors.push({ field: 'whitelist', key: 'admin.onlineEvent.error.whitelistRequired' })
      } else if (whitelist.length > MAX_RULES) {
        errors.push({ field: 'whitelist', key: 'admin.onlineEvent.error.whitelistTooMany' })
      } else {
        let invalid = false
        for (const line of whitelist) {
          const rule = parseWhitelistRule(line)
          if (!rule) {
            invalid = true
            break
          }
          parsedRules.push(rule)
        }
        if (invalid) {
          errors.push({ field: 'whitelist', key: 'admin.onlineEvent.error.whitelistInvalid' })
        } else if (serverTarget && !isAllowedByRules(serverTarget, parsedRules)) {
          errors.push({ field: 'server', key: 'admin.onlineEvent.error.serverNotWhitelisted' })
        }
      }

      if (form.authMode !== '' && form.authMode !== 'storeKey') {
        errors.push({ field: 'authMode', key: 'admin.onlineEvent.error.authModeInvalid' })
      } else if (form.authMode === 'storeKey') {
        const authPath = form.authPath.trim()
        if (!authPath) {
          errors.push({ field: 'authPath', key: 'admin.onlineEvent.error.authPathRequired' })
        } else if (
          parsedRules.length > 0 &&
          !validateAuthPath(authPath, normalizedServer, parsedRules)
        ) {
          errors.push({ field: 'authPath', key: 'admin.onlineEvent.error.authPathInvalid' })
        }
      }
    }
  }
  return errors
}

export const normalizeOnlineEventForm = (form: OnlineEventForm): OnlineEventForm => {
  const whitelist = splitWhitelistLines(form.whitelist)
  const seen = new Set<string>()
  const normalizedWhitelist: string[] = []
  for (const line of whitelist) {
    const rule = parseWhitelistRule(line)
    const value = rule ? rule.key : line
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    normalizedWhitelist.push(value)
  }
  const authPath = form.authPath.trim() || DEFAULT_ONLINE_EVENT_AUTH_PATH
  return {
    server: normalizeServerUrl(form.server),
    whitelist: normalizedWhitelist,
    authMode: form.authMode === 'storeKey' ? 'storeKey' : '',
    authPath,
  }
}

export const buildOnlineEventConfigObject = (form: OnlineEventForm) => {
  const normalized = normalizeOnlineEventForm(form)
  return {
    server: normalized.server,
    whitelist: normalized.whitelist,
    authMode: normalized.authMode,
    authPath: normalized.authPath,
  }
}

export const parseOnlineEventForm = (raw: unknown): OnlineEventForm => {
  const base = emptyOnlineEventForm()
  if (!raw || typeof raw !== 'object') return base
  const data = raw as Record<string, unknown>
  const nested =
    data.data && typeof data.data === 'object' ? (data.data as Record<string, unknown>) : data
  const server = typeof nested.server === 'string' ? nested.server : ''
  let whitelist: string[] = []
  if (Array.isArray(nested.whitelist)) {
    whitelist = nested.whitelist.filter((item): item is string => typeof item === 'string')
  } else if (typeof nested.whitelist === 'string') {
    const trimmed = nested.whitelist.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown
        if (Array.isArray(parsed)) {
          whitelist = parsed.filter((item): item is string => typeof item === 'string')
        }
      } catch {
        whitelist = []
      }
    } else {
      whitelist = trimmed.split(/\r?\n/)
    }
  }
  const authMode: OnlineEventAuthMode = nested.authMode === 'storeKey' ? 'storeKey' : ''
  const authPath =
    typeof nested.authPath === 'string' && nested.authPath.trim()
      ? nested.authPath.trim()
      : base.authPath
  return { server, whitelist, authMode, authPath }
}

export const parseWhitelistInput = (text: string): string[] => text.split(/\r?\n/)
