/**
 * Host half of the provider-quota bundle.
 *
 * Reads the credential each configured LLM route already holds (a stored
 * sign-in grant or API key) and asks that provider's own usage endpoint how
 * much of the plan's quota is used. Nothing is written: tokens are read
 * without refreshing, and no secret leaves the Host. The result is served to
 * the sidebar panel over one authenticated GET route and to the agent through
 * the `provider_quota` tool.
 */

export const inject = ['credentials', 'webServer', 'connection', 'llm', 'tools']

const ROUTE_PATH = '/quota-tracker/usage'
const CACHE_MS = 3 * 60_000
const RATE_LIMIT_BACKOFF_MS = 5 * 60_000
const TRANSIENT_ERRORS = new Set(['rateLimited', 'timeout', 'network', 'http'])
const TIMEOUT_MS = 15_000
const USER_AGENT = 'zadloop-quota-tracker/1.0'

/** Environment-style credential references a catalog provider reads when the route names none. */
const DEFAULT_KEY_REFS = {
  anthropic: ['ANTHROPIC_OAUTH_TOKEN', 'ANTHROPIC_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  xai: ['XAI_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY'],
  deepseek: ['DEEPSEEK_API_KEY'],
}

const RECORD_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeJwt(token) {
  try {
    const part = String(token).split('.')[1]
    if (!part) return undefined
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
  } catch {
    return undefined
  }
}

function toMs(value) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value
  const parsed = Date.parse(String(value))
  return Number.isFinite(parsed) ? parsed : undefined
}

function num(value) {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

class HttpError extends Error {
  constructor(status, body) {
    super(`HTTP ${status}`)
    this.status = status
    this.body = body
  }
}

async function getJson(url, headers) {
  const response = await fetch(url, {
    method: 'GET',
    headers: { accept: 'application/json', 'user-agent': USER_AGENT, ...headers },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await response.text()
  if (!response.ok) {
    let detail = ''
    try {
      const body = JSON.parse(text)
      detail = body?.error?.message ?? body?.error?.type ?? body?.detail ?? body?.message ?? ''
      if (typeof detail !== 'string') detail = JSON.stringify(detail)
    } catch {
      detail = ''
    }
    throw new HttpError(response.status, detail.slice(0, 200))
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('Provider answered with a non-JSON body')
  }
}

// ---------------------------------------------------------------- fetchers

/** Claude Pro/Max subscription limits (the same numbers Claude Code's /usage shows). */
async function anthropicOAuth(token) {
  const body = await getJson('https://api.anthropic.com/api/oauth/usage', {
    authorization: `Bearer ${token}`,
    'anthropic-beta': 'oauth-2025-04-20',
  })
  const windows = []
  for (const [key, value] of Object.entries(body ?? {})) {
    if (!isObject(value)) continue
    const used = num(value.utilization)
    if (used === undefined) continue
    if (key === 'extra_usage') continue
    windows.push({ key, usedPercent: used, resetsAt: toMs(value.resets_at) })
  }
  const balances = []
  const extra = body?.extra_usage
  if (isObject(extra) && extra.is_enabled === true) {
    const used = num(extra.used_credits)
    const limit = num(extra.monthly_limit)
    if (used !== undefined) {
      balances.push({ key: 'extraUsage', used: used / 100, limit: limit === undefined ? undefined : limit / 100, currency: 'USD' })
    }
  }
  const order = ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet', 'seven_day_oauth_apps']
  const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.length)
  windows.sort((a, b) => rank(a.key) - rank(b.key))
  return { windows, balances }
}

/** ChatGPT / Codex plan limits (the same endpoint the Codex CLI's /status reads). */
async function codexOAuth(token, accountId) {
  const claims = decodeJwt(token)
  const account = accountId ?? claims?.['https://api.openai.com/auth']?.chatgpt_account_id
  const headers = { authorization: `Bearer ${token}`, originator: 'pi' }
  if (typeof account === 'string' && account) headers['chatgpt-account-id'] = account
  const body = await getJson('https://chatgpt.com/backend-api/wham/usage', headers)
  const windows = []
  const pushWindow = (key, w) => {
    if (!isObject(w)) return
    const used = num(w.used_percent)
    if (used === undefined) return
    const resetAt = toMs(w.reset_at) ?? (num(w.reset_after_seconds) !== undefined ? Date.now() + num(w.reset_after_seconds) * 1000 : undefined)
    windows.push({ key, seconds: num(w.limit_window_seconds), usedPercent: used, resetsAt: resetAt })
  }
  pushWindow('primary', body?.rate_limit?.primary_window)
  pushWindow('secondary', body?.rate_limit?.secondary_window)
  if (Array.isArray(body?.additional_rate_limits)) {
    for (const extra of body.additional_rate_limits) {
      const name = extra?.limit_name ?? extra?.metered_feature ?? 'extra'
      pushWindow(`extra:${name}:primary`, extra?.rate_limit?.primary_window)
      pushWindow(`extra:${name}:secondary`, extra?.rate_limit?.secondary_window)
    }
  }
  const balances = []
  const credits = body?.credits
  if (isObject(credits) && credits.has_credits === true) {
    if (credits.unlimited === true) balances.push({ key: 'credits', unlimited: true })
    else if (num(credits.balance) !== undefined) balances.push({ key: 'credits', remaining: num(credits.balance) })
  }
  return {
    plan: typeof body?.plan_type === 'string' ? body.plan_type : undefined,
    limitReached: body?.rate_limit?.limit_reached === true,
    windows,
    balances,
  }
}

async function openrouterKey(key) {
  const body = await getJson('https://openrouter.ai/api/v1/key', { authorization: `Bearer ${key}` })
  const data = body?.data ?? {}
  const balances = [{
    key: 'keyUsage',
    used: num(data.usage),
    limit: num(data.limit),
    remaining: num(data.limit_remaining),
    currency: 'USD',
  }]
  const windows = []
  const used = num(data.usage)
  const limit = num(data.limit)
  if (used !== undefined && limit !== undefined && limit > 0) windows.push({ key: 'credit', usedPercent: (used / limit) * 100 })
  return { plan: data.is_free_tier ? 'free' : undefined, windows, balances }
}

async function deepseekBalance(key) {
  const body = await getJson('https://api.deepseek.com/user/balance', { authorization: `Bearer ${key}` })
  const balances = (Array.isArray(body?.balance_infos) ? body.balance_infos : []).map((info) => ({
    key: 'balance',
    remaining: num(info.total_balance),
    currency: info.currency,
  }))
  return { windows: [], balances, limitReached: body?.is_available === false }
}

/**
 * Grok subscription (SuperGrok / X Premium sign-in): the weekly usage pool, read from
 * the same billing endpoint the Grok Build CLI's /usage command uses. Undocumented,
 * so every field is read defensively.
 */
async function xaiSubscription(token) {
  const body = await getJson('https://cli-chat-proxy.grok.com/v1/billing?format=credits', {
    authorization: `Bearer ${token}`,
    'x-grok-client-version': '1.0.70',
  })
  const config = isObject(body?.config) ? body.config : body
  const windows = []
  let used = num(config?.creditUsagePercent)
  if (used !== undefined && used > 0 && used <= 1 && !Number.isInteger(used)) used *= 100
  const start = toMs(config?.currentPeriod?.start ?? config?.billingPeriodStart)
  const end = toMs(config?.currentPeriod?.end)
  if (used !== undefined) {
    windows.push({
      key: 'pool',
      seconds: start !== undefined && end !== undefined ? Math.round((end - start) / 1000) : undefined,
      usedPercent: used,
      resetsAt: end,
    })
  }
  const balances = []
  const prepaid = num(config?.prepaidBalance)
  if (prepaid !== undefined && prepaid > 0) balances.push({ key: 'credits', remaining: prepaid })
  const onDemandUsed = num(config?.onDemandUsed)
  if (onDemandUsed !== undefined && onDemandUsed > 0) {
    balances.push({ key: 'extraUsage', used: onDemandUsed, limit: num(config?.onDemandCap), currency: 'USD' })
  }
  if (windows.length === 0) {
    // Since December 2026 the reply can carry the weekly period without any usage figure
    // (no creditUsagePercent). Report that plainly instead of inventing a number.
    if (isObject(config) && (isObject(config.currentPeriod) || isObject(config.additionalUsageLimit))) {
      return { windows: [], balances, note: 'xaiNoUsage' }
    }
    throw new HttpError(502, `unrecognised billing reply: ${Object.keys(config ?? {}).join(',').slice(0, 150)}`)
  }
  return { windows, balances, limitReached: used !== undefined && used >= 100 }
}

async function xaiKeyStatus(key) {
  const body = await getJson('https://api.x.ai/v1/api-key', { authorization: `Bearer ${key}` })
  const blocked = body?.api_key_blocked === true || body?.api_key_disabled === true || body?.team_blocked === true
  return { windows: [], balances: [], limitReached: blocked, note: blocked ? 'keyBlocked' : 'noQuotaApi' }
}

// ---------------------------------------------------------------- token renewal

/**
 * Sign-in renewal for the subscription providers whose quota this plugin reads.
 * Each mirrors pi-ai's own refresh for that provider (same endpoint, client id,
 * and resulting credential shape), so the record stays exactly what the model
 * adapter would have written itself.
 */
const REFRESHERS = {
  async anthropic(refreshToken) {
    const response = await fetch('https://platform.claude.com/v1/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
        refresh_token: refreshToken,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const data = await response.json().catch(() => undefined)
    if (!response.ok || typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string' || typeof data?.expires_in !== 'number') {
      throw new HttpError(response.ok ? 502 : response.status, 'token renewal failed')
    }
    return { type: 'oauth', refresh: data.refresh_token, access: data.access_token, expires: Date.now() + data.expires_in * 1000 - 5 * 60 * 1000 }
  },
  async 'openai-codex'(refreshToken) {
    const response = await fetch('https://auth.openai.com/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: 'app_EMoamEEZ73f0CkXaXp7hrann' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const data = await response.json().catch(() => undefined)
    if (!response.ok || typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string' || typeof data?.expires_in !== 'number') {
      throw new HttpError(response.ok ? 502 : response.status, 'token renewal failed')
    }
    const accountId = decodeJwt(data.access_token)?.['https://api.openai.com/auth']?.chatgpt_account_id
    if (typeof accountId !== 'string' || !accountId) throw new HttpError(502, 'token renewal returned no account')
    return { type: 'oauth', access: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000, accountId }
  },
  async xai(refreshToken) {
    const response = await fetch('https://auth.x.ai/oauth2/token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: 'b1a00492-073a-47ea-816f-4c329264a828', refresh_token: refreshToken }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const data = await response.json().catch(() => undefined)
    if (!response.ok || typeof data?.access_token !== 'string' || !data.access_token) {
      throw new HttpError(response.ok ? 502 : response.status, 'token renewal failed')
    }
    // xAI may omit refresh_token when it does not rotate it.
    const refresh = typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : refreshToken
    const lifetime = typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 3600
    return { type: 'oauth', access: data.access_token, refresh, expires: Date.now() + lifetime * 1000 - 5 * 60 * 1000 }
  },
}

const RENEW_MARGIN_MS = 5 * 60 * 1000

/** JSON image of a value, dropping explicitly undefined members, as the credential store requires. */
function jsonImage(value) {
  if (Array.isArray(value)) return value.map((entry) => (entry === undefined ? null : jsonImage(entry)))
  if (isObject(value)) {
    const image = {}
    for (const [key, member] of Object.entries(value)) if (member !== undefined) image[key] = jsonImage(member)
    return image
  }
  return value
}

/**
 * Renew an expiring grant under the credential store's exclusive write, re-checking
 * expiry inside it so a concurrent model request that already renewed wins and
 * nothing is rotated twice. The adapter's `dsh` facts are carried over unchanged.
 */
async function renewGrant(ctx, routeId, catalog) {
  const refresher = REFRESHERS[catalog]
  if (refresher === undefined) return undefined
  const key = `llm-pi-ai/${routeId}`
  const post = await ctx.credentials.modifyRecord(key, async (current) => {
    if (current?.kind !== 'grant' || !isObject(current.payload)) return undefined
    const payload = current.payload
    if (!grantBelongsTo(payload, routeId, catalog)) return undefined
    const expires = toMs(payload.expires)
    if (expires !== undefined && Date.now() + RENEW_MARGIN_MS < expires) return undefined
    if (typeof payload.refresh !== 'string' || !payload.refresh) return undefined
    const next = await refresher(payload.refresh)
    const facts = payload.dsh
    return { kind: 'grant', payload: jsonImage(facts === undefined ? next : { ...next, dsh: facts }) }
  })
  return post
}

/** The adapter refuses a grant recorded for another catalog provider; so does this plugin. */
function grantBelongsTo(payload, routeId, catalog) {
  const recorded = isObject(payload?.dsh) && typeof payload.dsh.catalog === 'string'
    ? payload.dsh.catalog
    : (routeId === catalog ? catalog : undefined)
  return recorded === catalog
}

// ---------------------------------------------------------------- routes

/** The merged llm-pi-ai route profiles, from the inherited bundle layer and the user's patch. */
function readRouteProfiles(ctx) {
  const editor = ctx.get('configEditor')
  const result = { providers: {}, displayNames: {} }
  if (editor === undefined) return result
  let rows = []
  try {
    rows = editor.configuration()
  } catch {
    return result
  }
  for (const row of rows) {
    const entry = row?.entry ?? {}
    const id = entry.id ?? entry.options?.id
    const name = entry.name ?? entry.options?.name
    if (id !== 'llm-pi-ai' && name !== '@deepseek-ai/dsh-llm-pi-ai') continue
    for (const layer of [row.inherited, row.override]) {
      if (!isObject(layer)) continue
      if (isObject(layer.providers)) {
        for (const [route, profile] of Object.entries(layer.providers)) {
          if (isObject(profile)) result.providers[route] = { ...(result.providers[route] ?? {}), ...profile }
        }
      }
      if (isObject(layer.displayNames)) Object.assign(result.displayNames, layer.displayNames)
    }
  }
  return result
}

async function resolveRef(ctx, ref) {
  if (typeof ref !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(ref)) return undefined
  try {
    const hit = await ctx.credentials.resolve(ref)
    const value = typeof hit?.value === 'string' ? hit.value.trim() : ''
    return value || undefined
  } catch {
    return undefined
  }
}

/** What the route authenticates with: a sign-in grant, an API key, or nothing. */
async function credentialFor(ctx, routeId, catalog, profile) {
  if (RECORD_ID.test(routeId)) {
    let record
    try {
      record = await ctx.credentials.readRecord(`llm-pi-ai/${routeId}`)
    } catch {
      record = undefined
    }
    if (record?.kind === 'grant' && isObject(record.payload) && grantBelongsTo(record.payload, routeId, catalog)) {
      let p = record.payload
      let renewError
      const expires = toMs(p.expires)
      if (expires !== undefined && Date.now() + RENEW_MARGIN_MS >= expires && REFRESHERS[catalog] !== undefined) {
        try {
          const post = await renewGrant(ctx, routeId, catalog)
          if (post?.kind === 'grant' && isObject(post.payload)) p = post.payload
        } catch (error) {
          renewError = error
        }
      }
      const access = p.access
      if (typeof access === 'string' && access) {
        return { kind: 'oauth', token: access, expires: toMs(p.expires), accountId: p.accountId, renewError }
      }
    }
    if (record?.kind === 'api-key' && typeof record.key === 'string' && record.key.trim()) {
      return { kind: 'api-key', token: record.key.trim() }
    }
  }
  const fromProfile = await resolveRef(ctx, profile?.apiKeyEnv)
  if (fromProfile) return { kind: 'api-key', token: fromProfile }
  if (profile?.inherits === undefined) {
    for (const ref of DEFAULT_KEY_REFS[catalog] ?? []) {
      const value = await resolveRef(ctx, ref)
      if (value) return { kind: 'api-key', token: value }
    }
  }
  return undefined
}

function describeError(error, credential) {
  if (error instanceof HttpError) {
    if ((error.status === 401 || error.status === 403) && credential?.kind === 'oauth' && credential.expires !== undefined && credential.expires < Date.now()) {
      const renew = credential.renewError
      return { status: 'expired', code: 'expired', message: renew ? `renewal: ${renew instanceof HttpError ? `HTTP ${renew.status}` : String(renew?.message ?? renew).slice(0, 120)}` : undefined }
    }
    if (error.status === 401) return { status: 'error', code: 'unauthorized', message: error.body || undefined }
    if (error.status === 403) return { status: 'error', code: 'forbidden', message: error.body || undefined }
    if (error.status === 429) return { status: 'error', code: 'rateLimited', message: error.body || undefined }
    return { status: 'error', code: 'http', message: `HTTP ${error.status}${error.body ? ` — ${error.body}` : ''}` }
  }
  const name = error?.name
  if (name === 'TimeoutError' || name === 'AbortError') return { status: 'error', code: 'timeout' }
  return { status: 'error', code: 'network', message: String(error?.message ?? error).slice(0, 200) }
}

/** The route's current name: the user's rename wins over the adapter's registered label. */
function nameFor(provider, profiles) {
  const profile = profiles.providers[provider.id]
  return profile?.displayName ?? profiles.displayNames[provider.id] ?? provider.displayName ?? provider.id
}

async function quotaForRoute(ctx, provider, profiles) {
  const routeId = provider.id
  const profile = profiles.providers[routeId]
  const catalog = typeof profile?.inherits === 'string' ? profile.inherits : routeId
  const name = nameFor(provider, profiles)
  const base = { id: routeId, name, catalog }
  const credential = await credentialFor(ctx, routeId, catalog, profile)
  if (credential === undefined) return { ...base, linked: false }
  const customEndpoint = typeof profile?.baseURL === 'string' && profile.baseURL.length > 0
  const result = { ...base, linked: true, auth: credential.kind, expiresAt: credential.expires }
  try {
    let data
    if (catalog === 'anthropic' && (credential.kind === 'oauth' || credential.token.includes('sk-ant-oat'))) {
      data = await anthropicOAuth(credential.token)
    } else if ((catalog === 'openai-codex' || catalog === 'openai') && credential.kind === 'oauth') {
      data = await codexOAuth(credential.token, credential.accountId)
    } else if (catalog === 'openrouter' && !customEndpoint) {
      data = await openrouterKey(credential.token)
    } else if (catalog === 'deepseek' && !customEndpoint) {
      data = await deepseekBalance(credential.token)
    } else if (catalog === 'xai' && !customEndpoint && credential.kind === 'api-key') {
      data = await xaiKeyStatus(credential.token)
    } else if (catalog === 'xai' && credential.kind === 'oauth') {
      data = await xaiSubscription(credential.token)
    } else {
      return { ...result, status: 'unsupported' }
    }
    return { ...result, status: 'ok', ...data }
  } catch (error) {
    return { ...result, ...describeError(error, credential) }
  }
}

export function apply(ctx) {
  const cache = new Map()
  let inflight

  async function collect(force) {
    const profiles = readRouteProfiles(ctx)
    let providers = []
    try {
      providers = ctx.llm.listProviders()
    } catch {
      providers = []
    }
    const seen = new Set()
    const unique = providers.filter((p) => p && typeof p.id === 'string' && !seen.has(p.id) && seen.add(p.id))
    const now = Date.now()
    const rows = await Promise.all(unique.map(async (provider) => {
      const cached = cache.get(provider.id)
      const name = nameFor(provider, profiles)
      // Names come from configuration on every read, so a rename shows without waiting for the quota cache.
      if (!force && cached && now - cached.at < CACHE_MS) return { ...cached.value, name }
      // A provider that rate-limited us is not asked again, even on a forced refresh, until its backoff ends.
      if (cached?.blockedUntil > now && cached.value.status === 'ok') return { ...cached.value, name }
      const value = await quotaForRoute(ctx, provider, profiles)
      // A transient failure keeps the last good reading on screen, marked stale, instead of blanking the bars.
      if (value.linked && value.status === 'error' && TRANSIENT_ERRORS.has(value.code) && cached?.value?.status === 'ok') {
        const kept = { ...cached.value, name, stale: value.code }
        const blockedUntil = value.code === 'rateLimited' ? Date.now() + RATE_LIMIT_BACKOFF_MS : undefined
        cache.set(provider.id, { at: Date.now(), value: kept, blockedUntil })
        return kept
      }
      cache.set(provider.id, { at: Date.now(), value })
      return value
    }))
    return { fetchedAt: Date.now(), providers: rows.filter((row) => row.linked) }
  }

  /** One shared read so a panel refresh and a tool call never double the provider traffic. */
  function snapshot(force = false) {
    if (inflight && !force) return inflight
    const run = collect(force).finally(() => {
      if (inflight === run) inflight = undefined
    })
    inflight = run
    return run
  }

  /**
   * Owner on loopback only. DSH 0.2.3+ admits the request before dispatch (`auth: 'required'`)
   * and hands the handler its Peer; older releases expose `connection.requestRejection` instead.
   */
  const rejected = (req, res, peer) => {
    let rejection
    if (typeof ctx.connection?.requestRejection === 'function') rejection = ctx.connection.requestRejection(req)
    else if (peer?.principal?.kind !== 'owner') rejection = 403
    if (rejection === undefined) {
      const remote = String(req.socket?.remoteAddress ?? '')
      const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
      if (!loopback) rejection = 403
    }
    if (rejection === undefined) return false
    res.statusCode = rejection
    res.end()
    return true
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: ROUTE_PATH,
    handler: async (req, res, peer) => {
      if (rejected(req, res, peer)) return
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('allow', 'GET')
        res.end()
        return
      }
      const force = new URL(String(req.url), 'http://localhost').searchParams.get('force') === '1'
      try {
        const body = JSON.stringify(await snapshot(force))
        res.statusCode = 200
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(body)
      } catch {
        res.statusCode = 500
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'quota read failed' }))
      }
    },
  }), `quota-tracker: GET ${ROUTE_PATH}`)

  ctx.effect(() => ctx.tools.register({
    name: 'provider_quota',
    description: 'Read how much of each linked LLM provider\'s plan quota is used (Claude and ChatGPT/Codex subscription windows, OpenRouter and DeepSeek balances) and when each window resets. Read-only; pass refresh: true to bypass the three-minute cache (a provider that rate-limited the read keeps its last reading, marked stale, for five minutes).',
    parameters: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean', description: 'Bypass the three-minute cache and ask every provider again.' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: { summary: { type: 'string', description: 'JSON quota report per provider.' } },
        required: ['summary'],
        additionalProperties: false,
      },
      render: (_args, value) => [{ type: 'text', text: value.summary }],
    },
    async execute(args) {
      const report = await snapshot(args?.refresh === true)
      const iso = (ms) => (ms === undefined ? undefined : new Date(ms).toISOString())
      const providers = report.providers.map((p) => ({
        provider: p.name,
        route: p.id,
        auth: p.auth,
        status: p.status,
        ...(p.code ? { error: p.code, detail: p.message } : {}),
        ...(p.plan ? { plan: p.plan } : {}),
        ...(p.stale ? { stale: `last good reading kept (${p.stale})` } : {}),
        ...(p.limitReached ? { limitReached: true } : {}),
        windows: (p.windows ?? []).map((w) => ({ window: w.key, windowSeconds: w.seconds, usedPercent: w.usedPercent, resetsAt: iso(w.resetsAt) })),
        balances: p.balances ?? [],
        ...(p.note ? { note: p.note } : {}),
      }))
      return { summary: JSON.stringify({ fetchedAt: iso(report.fetchedAt), providers }, null, 2) }
    },
  }), 'quota-tracker: provider_quota tool')
}
