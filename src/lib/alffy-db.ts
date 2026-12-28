// The way from an app on Vercel to its PostgreSQL database behind the Alffy database API.
// Copy this file into your app. It needs: npm install pg ws @vercel/oidc
// It gives you an ordinary pg.Pool: queries, transactions and Better Auth work as they do on a direct connection.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Duplex } from 'node:stream'
import { exchangeVercelOidcToken, getVercelOidcToken } from '@vercel/oidc'
import pg from 'pg'
import WebSocket from 'ws'

const b64 = (b: Buffer) => b.toString('base64url')
const sha256 = (s: string) => b64(createHash('sha256').update(s).digest())

// Made when the instance starts, kept in memory only, never sent. Vercel's token is tied to its public half.
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const key = publicKey.export({ format: 'jwk' }).x!

/** Proves which Vercel project this is, for this one connection. */
async function vercelProof(url: URL): Promise<Record<string, string>> {
  const token = await exchangeVercelOidcToken({ token: await getVercelOidcToken(), audience: `https://${url.host}${url.pathname.replace(/\/connect$/, '')}`, jti: sha256(key) })
  const time = String(Date.now()), nonce = b64(randomBytes(16))
  const signature = b64(sign(null, Buffer.from(['alffy-db-1', url.pathname, time, nonce, sha256(token)].join('\n')), privateKey))
  return { authorization: `Bearer ${token}`, 'x-db-proof': `${key}.${time}.${nonce}.${signature}` }
}

/** The hosting puts the API to sleep when nobody uses it, and only an ordinary request wakes it, not a WebSocket. This takes a few milliseconds when it is awake. */
let lastHeard = 0
async function wake(url: URL) {
  if (Date.now() - lastHeard < 20_000) return
  const page = new URL(url); page.protocol = url.protocol === 'ws:' ? 'http:' : 'https:'
  await (await fetch(page, { signal: AbortSignal.timeout(10_000), cache: 'no-store' })).arrayBuffer()
  lastHeard = Date.now()
}

/** Looks like a network socket to `pg`, and carries the same bytes over a secure WebSocket. */
class ApiSocket extends Duplex {
  private ws?: WebSocket
  constructor(private url: string, private proof: typeof vercelProof) { super({ allowHalfOpen: false }) }
  connect() {
    const url = new URL(this.url)
    Promise.all([this.proof(url), wake(url)]).then(([headers]) => {
      if (this.destroyed) return
      const ws = (this.ws = new WebSocket(url, { headers, perMessageDeflate: false, handshakeTimeout: 10_000, maxPayload: 80 * 1024 * 1024 }))
      ws.on('open', () => this.emit('connect'))
      ws.on('message', (d) => { lastHeard = Date.now(); if (!this.push(d as Buffer)) ws.pause() })
      ws.on('unexpected-response', (_q, r) => {
        r.resume(); ws.terminate()
        this.destroy(r.statusCode === 404 ? Object.assign(new Error('The database API does not know this app. Is this a production deployment, and is its project listed?'), { code: 'UNKNOWN_APP' }) : new Error(`The database API refused the connection (${r.statusCode})`))
      })
      ws.on('error', (e) => { lastHeard = 0; this.destroy(e) })
      ws.on('close', () => { this.push(null); this.destroy() })
    }).catch((e: Error) => this.destroy(new Error(`The database API could not be reached, or Vercel gave no identity: ${e.message}`)))
    return this
  }
  override _read() { this.ws?.resume() }
  override _write(b: Buffer, _: string, done: (e?: Error | null) => void) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(b, done); else done(new Error('The database connection is closed')) }
  // pg writes a statement in four or five pieces. They travel as one message.
  override _writev(all: { chunk: Buffer }[], done: (e?: Error | null) => void) { this._write(Buffer.concat(all.map((x) => x.chunk)), '', done) }
  override _final(done: () => void) { this.ws?.close(); done() }
  override _destroy(e: Error | null, done: (e: Error | null) => void) { this.ws?.terminate(); done(e) }
  setNoDelay() { return this }
  setKeepAlive() { return this }
  setTimeout() { return this }
  ref() { return this }
  unref() { return this }
}

type Options = Omit<pg.PoolConfig, 'connectionString' | 'host' | 'port' | 'user' | 'password' | 'database' | 'ssl' | 'stream'> & { url?: string; proof?: typeof vercelProof }
type Taken = pg.PoolClient & { lastUsedAt?: number }

class ApiPool extends pg.Pool {
  constructor(o: pg.PoolConfig) {
    super(o)
    // A waiting connection can be cut when the network drops. The next query opens a new one.
    this.on('error', (e) => console.error('Database connection lost:', e.message))
    // A connection lost while in use fails its query, which your code sees. Without this line it would also crash the instance.
    this.on('connect', (c) => { c.on('error', () => {}) })
    this.on('release', (_e, c) => { (c as Taken).lastUsedAt = Date.now() })
  }
  // pg.Pool.query also comes through here.
  override connect(): Promise<pg.PoolClient>
  override connect(cb: (e: Error | undefined, c: pg.PoolClient | undefined, done: (release?: boolean | Error) => void) => void): void
  override connect(cb?: (e: Error | undefined, c: pg.PoolClient | undefined, done: (release?: boolean | Error) => void) => void): Promise<pg.PoolClient> | void {
    const p = this.fresh()
    if (!cb) return p
    p.then((c) => cb(undefined, c, c.release), (e: Error) => cb(e, undefined, () => {}))
  }
  private async fresh(): Promise<pg.PoolClient> {
    for (let failures = 0; ; ) {
      let c: Taken
      try { c = (await super.connect()) as Taken } catch (e) {
        // Nothing has been sent yet, so trying again is safe.
        if (++failures > ((e as { code?: string }).code === 'UNKNOWN_APP' ? 1 : 3)) throw e
        await new Promise((r) => setTimeout(r, 200 * 2 ** failures * (0.5 + Math.random()))); continue
      }
      // Vercel can freeze an instance between requests. A connection that waited through that may be dead, so it isn't used.
      if (c.lastUsedAt && Date.now() - c.lastUsedAt > 25_000) { c.release(true); continue }
      return c
    }
  }
}

/** A pool that reaches the database through the API. Make one for each app and keep it, like any pg.Pool. */
export function apiPool({ url = process.env.ALFFY_DB_URL, proof = vercelProof, ...options }: Options = {}): pg.Pool {
  if (!url?.startsWith('wss://') && !/^ws:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url ?? '')) throw new Error('ALFFY_DB_URL must be the wss:// address of the database API')
  return new ApiPool({ max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000, ...options, user: 'app', database: 'app', host: 'api', ssl: false, stream: (() => new ApiSocket(url!, proof)) as unknown as pg.PoolConfig['stream'] })
}
