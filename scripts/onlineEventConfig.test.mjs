import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = new URL('../', import.meta.url)

const loadModule = async (relative) => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(relative, root))],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  })
  const code = result.outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

const m = await loadModule('src/pages/admin/onlineEventConfig.ts')

let checked = 0
const check = (label, actual, expected) => {
  assert.deepEqual(actual, expected, label)
  checked += 1
}

const valid = {
  server: 'https://events.example.com',
  whitelist: ['https://events.example.com/', 'https://*.example.com/'],
  authMode: 'storeKey',
  authPath: '/__mav_auth',
}

check('valid config has no errors', m.validateOnlineEventForm(valid), [])

check(
  'normalize server adds trailing slash and dedupes whitelist',
  m.normalizeOnlineEventForm({
    ...valid,
    server: 'https://events.example.com',
    whitelist: [' https://events.example.com/ ', 'https://events.example.com', 'https://*.example.com/'],
  }),
  {
    server: 'https://events.example.com/',
    whitelist: ['https://events.example.com/', 'https://*.example.com/'],
    authMode: 'storeKey',
    authPath: '/__mav_auth',
  },
)

check(
  'whitelist rule path trims trailing slashes like client',
  m.normalizeOnlineEventForm({
    ...valid,
    server: 'https://events.example.com/a/',
    whitelist: ['https://events.example.com/a//'],
    authPath: '/__mav_auth',
  }).whitelist,
  ['https://events.example.com/a'],
)

check(
  'build config object matches online-event schema',
  m.buildOnlineEventConfigObject(valid),
  {
    server: 'https://events.example.com/',
    whitelist: ['https://events.example.com/', 'https://*.example.com/'],
    authMode: 'storeKey',
    authPath: '/__mav_auth',
  },
)

const errorKeys = (form) => m.validateOnlineEventForm(form).map((e) => e.key)

check('missing server error', errorKeys({ ...valid, server: '' }).includes('admin.onlineEvent.error.serverRequired'), true)
check('http server rejected', errorKeys({ ...valid, server: 'http://events.example.com/' }).includes('admin.onlineEvent.error.serverInvalid'), true)
check('query server rejected', errorKeys({ ...valid, server: 'https://events.example.com/?x=1' }).includes('admin.onlineEvent.error.serverInvalid'), true)
check('encoded slash server rejected', errorKeys({ ...valid, server: 'https://events.example.com/a%2fb/' }).includes('admin.onlineEvent.error.serverInvalid'), true)
check('server not in whitelist rejected', errorKeys({ ...valid, whitelist: ['https://other.example.com/'] }).includes('admin.onlineEvent.error.serverNotWhitelisted'), true)
check('empty whitelist rejected', errorKeys({ ...valid, whitelist: [] }).includes('admin.onlineEvent.error.whitelistRequired'), true)
check('http whitelist rejected', errorKeys({ ...valid, whitelist: ['http://events.example.com/'] }).includes('admin.onlineEvent.error.whitelistInvalid'), true)
check('wildcard whitelist supports subdomain', errorKeys({ ...valid, server: 'https://sub.example.com/', whitelist: ['https://*.example.com/'] }), [])
check('wildcard does not cover root', errorKeys({ ...valid, server: 'https://example.com/', whitelist: ['https://*.example.com/'] }).includes('admin.onlineEvent.error.serverNotWhitelisted'), true)
check('authPath cross origin rejected', errorKeys({ ...valid, authPath: '//evil.example/__mav_auth' }).includes('admin.onlineEvent.error.authPathInvalid'), true)
check('authPath query rejected', errorKeys({ ...valid, authPath: '/__mav_auth?x=1' }).includes('admin.onlineEvent.error.authPathInvalid'), true)
check('authPath double slash rejected', errorKeys({ ...valid, authPath: '/__mav//auth' }).includes('admin.onlineEvent.error.authPathInvalid'), true)
check('authPath encoded slash rejected', errorKeys({ ...valid, authPath: '/__mav%2fauth' }).includes('admin.onlineEvent.error.authPathInvalid'), true)
check('authPath outside whitelist rejected', errorKeys({ ...valid, server: 'https://events.example.com/sub/', whitelist: ['https://events.example.com/sub/'], authMode: 'storeKey', authPath: '/__mav_auth' }).includes('admin.onlineEvent.error.authPathInvalid'), true)
check('anonymous allows empty authPath', errorKeys({ ...valid, authMode: '', authPath: '' }), [])
check('unknown authMode rejected', errorKeys({ ...valid, authMode: 'ticket' }).includes('admin.onlineEvent.error.authModeInvalid'), true)

check(
  'parse config response supports nested data',
  m.parseOnlineEventForm({ code: 0, data: { server: 'https://events.example.com/', whitelist: ['https://events.example.com/'], authMode: 'storeKey', authPath: '/__mav_auth' } }),
  { server: 'https://events.example.com/', whitelist: ['https://events.example.com/'], authMode: 'storeKey', authPath: '/__mav_auth' },
)

check(
  'parse config response supports empty defaults',
  m.parseOnlineEventForm({ code: 0, data: {} }),
  { server: '', whitelist: [], authMode: '', authPath: '/__mav_auth' },
)

console.log(`onlineEventConfig: ${checked} checks passed`)
