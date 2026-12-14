import 'dotenv/config';
import { execSync } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { WebSocket, WebSocketServer } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { NATURE_PHOTO_BY_ID } from './src/game/chelmekNatureCatalog.ts';
import {
  CONNECTOR_AGENT_LANES,
  CONNECTED_GITHUB_REPOS,
  type AssetManifestSummary,
  type AssetsAuditResponse,
  type AuditedAssetFile,
  type GitHubConnectorsResponse,
  type GitHubRepoTelemetry,
} from './src/game/chelmekConnectors.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const argPortIdx = process.argv.indexOf('--port');
const argPort = argPortIdx !== -1 && process.argv[argPortIdx + 1] ? Number(process.argv[argPortIdx + 1]) : null;
const PORT = Number(argPort || (process.env.APP_PORT || (process.env.PORT === '8080' ? 3000 : (process.env.PORT || 3000))));
const IS_PROD = process.env.NODE_ENV === 'production';
const GLOBAL_ROOM = 'chelmek-main';
const MAX_PLAYERS_PER_ROOM = 128;
const STALE_TIMEOUT_MS = 25000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function resolveWritableDataDir(): string {
  const candidates = [
    path.resolve(__dirname, 'data'),
    path.join(os.tmpdir(), 'chelmek-explore-data'),
  ];
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // Try next writable directory
    }
  }
  return path.join(os.tmpdir(), 'chelmek-explore-data');
}

const DATA_DIR = resolveWritableDataDir();
const ACCOUNTS_FILE = path.resolve(DATA_DIR, 'accounts.json');
if (!ACCOUNTS_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid accounts storage path');
}

const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');

interface AccountRecord {
  id: string;
  nick: string;
  nickKey: string;
  salt: string;
  hash: string;
  createdAt: number;
  lastLoginAt: number;
}

interface AccountsDbFile {
  version: 1;
  accounts: AccountRecord[];
}

interface SessionTokenPayload {
  jti: string;
  uid: string;
  nick: string;
  iat: number;
  exp: number;
}

const accountsByKey = new Map<string, AccountRecord>();
const revokedTokens = new Map<string, number>();
let writeChain: Promise<void> = Promise.resolve();

function loadAccountsFromDisk(): void {
  try {
    if (!fs.existsSync(ACCOUNTS_FILE)) return;
    const raw = fs.readFileSync(ACCOUNTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AccountsDbFile>;
    if (!Array.isArray(parsed.accounts)) return;
    for (const acc of parsed.accounts) {
      if (
        acc &&
        typeof acc.id === 'string' &&
        typeof acc.nick === 'string' &&
        typeof acc.nickKey === 'string' &&
        typeof acc.salt === 'string' &&
        typeof acc.hash === 'string'
      ) {
        accountsByKey.set(acc.nickKey, {
          id: acc.id,
          nick: acc.nick,
          nickKey: acc.nickKey,
          salt: acc.salt,
          hash: acc.hash,
          createdAt: typeof acc.createdAt === 'number' ? acc.createdAt : Date.now(),
          lastLoginAt: typeof acc.lastLoginAt === 'number' ? acc.lastLoginAt : Date.now(),
        });
      }
    }
  } catch (err) {
    console.error('[Chelmek Auth] Nie udało się wczytać pliku kont:', err);
  }
}

function persistAccountsToDisk(): Promise<void> {
  writeChain = writeChain.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const payload: AccountsDbFile = {
      version: 1,
      accounts: Array.from(accountsByKey.values()),
    };
    const tmpName = `accounts.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const tmpPath = path.resolve(DATA_DIR, tmpName);
    if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid temp file path');
    }
    await fs.promises.writeFile(tmpPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
    await fs.promises.rename(tmpPath, ACCOUNTS_FILE);
  });
  return writeChain;
}

function validateAndNormalizeNick(raw: unknown): { ok: true; nick: string; key: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Podaj prawidłowy nick.' };
  }
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (collapsed.length < 3 || collapsed.length > 18) {
    return { ok: false, error: 'Nick musi mieć od 3 do 18 znaków.' };
  }
  if (!/^[\p{L}\p{N}_\- ]+$/u.test(collapsed)) {
    return { ok: false, error: 'Nick może zawierać wyłącznie litery, cyfry, spacje oraz znaki _ i -.' };
  }
  return { ok: true, nick: collapsed, key: collapsed.toLowerCase() };
}

function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Podaj hasło.' };
  }
  if (raw.length < 4 || raw.trim().length === 0) {
    return { ok: false, error: 'Hasło musi mieć co najmniej 4 znaki.' };
  }
  if (raw.length > 72) {
    return { ok: false, error: 'Hasło może mieć maksymalnie 72 znaki.' };
  }
  return { ok: true, password: raw };
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signSessionToken(account: AccountRecord): string {
  const now = Date.now();
  const payload: SessionTokenPayload = {
    jti: crypto.randomUUID(),
    uid: account.id,
    nick: account.nick,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${sig}`;
}

function verifySessionToken(token: unknown): SessionTokenPayload | null {
  if (typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= token.length - 1) return null;
  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  try {
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(encodedPayload).digest('base64url');
    const providedBuf = Buffer.from(providedSig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as Partial<SessionTokenPayload>;
    if (
      !payload ||
      typeof payload.jti !== 'string' ||
      typeof payload.uid !== 'string' ||
      typeof payload.nick !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }
    if (revokedTokens.has(payload.jti)) return null;
    const acc = accountsByKey.get(payload.nick.toLowerCase());
    if (!acc || acc.id !== payload.uid) return null;
    return payload as SessionTokenPayload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

const authRateBuckets = new Map<string, number[]>();

function checkAuthRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = authRateBuckets.get(bucketKey) || [];
  const recent = hits.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    authRateBuckets.set(bucketKey, recent);
    return false;
  }
  recent.push(now);
  authRateBuckets.set(bucketKey, recent);
  return true;
}

interface PlayerStatePayload {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  anim: 'idle' | 'walk' | 'run' | 'drive' | 'bike';
  vehKind: -1 | 0 | 1 | 2 | 3;
  vehName: string;
  weaponId: number;
  armed: boolean;
  wantedLevel: number;
}

interface RoomPlayer {
  id: string;
  uid: string;
  jti: string;
  nick: string;
  color: string;
  room: string;
  state: PlayerStatePayload;
  lastSeen: number;
  ws: WebSocket;
}

const rooms = new Map<string, Map<string, RoomPlayer>>();

const PLAYER_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#a78bfa',
  '#fb7185',
  '#22d3ee',
  '#f97316',
];

let nextPlayerSeq = 1;

function getOrCreateRoom(roomName: string): Map<string, RoomPlayer> {
  let room = rooms.get(roomName);
  if (!room) {
    room = new Map();
    rooms.set(roomName, room);
  }
  return room;
}

function serializePlayer(p: RoomPlayer) {
  return {
    id: p.id,
    nick: p.nick,
    color: p.color,
    state: p.state,
    ts: p.lastSeen,
  };
}

function broadcastRoom(roomName: string, payload: unknown, excludeId?: string): void {
  const room = rooms.get(roomName);
  if (!room || room.size === 0) return;
  const text = JSON.stringify(payload);
  for (const player of room.values()) {
    if (player.id === excludeId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(text);
    }
  }
}

async function startServer(): Promise<void> {
  loadAccountsFromDisk();

  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    let totalPlayers = 0;
    for (const r of rooms.values()) totalPlayers += r.size;
    res.json({
      ok: true,
      rooms: rooms.size,
      players: totalPlayers,
      accounts: accountsByKey.size,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/online', (_req, res) => {
    const openRoom = rooms.get(GLOBAL_ROOM);
    res.json({
      room: GLOBAL_ROOM,
      playersOnline: openRoom ? openRoom.size : 0,
    });
  });

  const GITHUB_CACHE_TTL_MS = 10 * 60 * 1000;
  let githubConnectorsCache: { fetchedAt: number; payload: GitHubConnectorsResponse } | null = null;
  let githubRefreshPromise: Promise<GitHubConnectorsResponse> | null = null;

  async function fetchSingleGitHubRepo(spec: (typeof CONNECTED_GITHUB_REPOS)[number]): Promise<GitHubRepoTelemetry> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Chelmek-Explore-Connector/1.0',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    try {
      const resp = await fetch(`https://api.github.com/repos/${spec.owner}/${spec.repo}`, {
        headers,
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) {
        throw new Error(`GitHub HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        stargazers_count?: number;
        forks_count?: number;
        language?: string | null;
        default_branch?: string;
        pushed_at?: string | null;
        license?: { spdx_id?: string | null; name?: string | null } | null;
        description?: string | null;
        html_url?: string;
      };
      return {
        ...spec,
        repoUrl: data.html_url || spec.repoUrl,
        syncStatus: 'live',
        stars: typeof data.stargazers_count === 'number' ? data.stargazers_count : null,
        forks: typeof data.forks_count === 'number' ? data.forks_count : null,
        language: typeof data.language === 'string' ? data.language : null,
        defaultBranch: typeof data.default_branch === 'string' ? data.default_branch : 'main',
        pushedAt: typeof data.pushed_at === 'string' ? data.pushed_at : null,
        license: data.license?.spdx_id || data.license?.name || null,
        description:
          typeof data.description === 'string' && data.description.trim()
            ? data.description.trim()
            : spec.roleTitle,
      };
    } catch {
      return {
        ...spec,
        syncStatus: 'offline-fallback',
        stars: null,
        forks: null,
        language: null,
        defaultBranch: 'main',
        pushedAt: null,
        license: null,
        description: spec.roleTitle,
      };
    }
  }

  async function getGitHubConnectorsPayload(forceRefresh: boolean): Promise<GitHubConnectorsResponse> {
    const now = Date.now();
    if (!forceRefresh && githubConnectorsCache && now - githubConnectorsCache.fetchedAt < GITHUB_CACHE_TTL_MS) {
      return {
        ...githubConnectorsCache.payload,
        source: 'cache',
        repositories: githubConnectorsCache.payload.repositories.map((r) => ({
          ...r,
          syncStatus: r.syncStatus === 'live' ? 'cached' : r.syncStatus,
        })),
      };
    }

    if (githubRefreshPromise) return githubRefreshPromise;

    githubRefreshPromise = (async () => {
      const repositories = await Promise.all(CONNECTED_GITHUB_REPOS.map((spec) => fetchSingleGitHubRepo(spec)));
      const liveCount = repositories.filter((r) => r.syncStatus === 'live').length;
      const payload: GitHubConnectorsResponse = {
        syncedAt: new Date().toISOString(),
        source: liveCount === repositories.length ? 'github-rest-v3' : 'mixed',
        totalConnected: repositories.length,
        liveCount,
        lanes: CONNECTOR_AGENT_LANES,
        repositories,
      };
      githubConnectorsCache = { fetchedAt: Date.now(), payload };
      return payload;
    })();

    try {
      return await githubRefreshPromise;
    } finally {
      githubRefreshPromise = null;
    }
  }

  app.get('/api/connectors/github', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const payload = await getGitHubConnectorsPayload(forceRefresh);
    res.json(payload);
  });

  app.get('/api/connectors/assets-audit', (_req, res) => {
    const publicAssetsRoot = path.resolve(__dirname, 'public', 'assets');
    const files: AuditedAssetFile[] = [];
    let totalBytes = 0;

    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.resolve(dir, entry.name);
        if (!full.startsWith(publicAssetsRoot + path.sep)) continue;
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile()) {
          const stat = fs.statSync(full);
          totalBytes += stat.size;
          const ext = path.extname(entry.name).toLowerCase();
          const relPath = path.relative(publicAssetsRoot, full).replace(/\\/g, '/');
          let validBinaryHeader: boolean | null = null;
          if (ext === '.glb' && stat.size >= 4) {
            const fd = fs.openSync(full, 'r');
            try {
              const hdr = Buffer.alloc(4);
              fs.readSync(fd, hdr, 0, 4, 0);
              validBinaryHeader = hdr.readUInt32LE(0) === 0x46546c67;
            } finally {
              fs.closeSync(fd);
            }
          }
          files.push({
            relPath,
            ext,
            sizeBytes: stat.size,
            validBinaryHeader,
          });
        }
      }
    };
    walk(publicAssetsRoot);

    const readManifestJson = (rel: string): Record<string, unknown> | null => {
      const target = path.resolve(publicAssetsRoot, rel);
      if (!target.startsWith(publicAssetsRoot + path.sep) || !fs.existsSync(target)) return null;
      try {
        return JSON.parse(fs.readFileSync(target, 'utf-8')) as Record<string, unknown>;
      } catch {
        return null;
      }
    };

    const vehiclesManifest = readManifestJson('vehicles/manifest.json');
    const vehicleEntries = Array.isArray(vehiclesManifest?.vehicles) ? vehiclesManifest.vehicles : [];
    const enabledVehicles = vehicleEntries.filter((v) => v && typeof v === 'object' && (v as { enabled?: boolean }).enabled !== false).length;

    const foliageManifest = readManifestJson('foliage/manifest.json');
    const foliageEntries = Array.isArray(foliageManifest?.entries) ? foliageManifest.entries : [];
    const enabledFoliage = foliageEntries.filter((f) => f && typeof f === 'object' && (f as { enabled?: boolean }).enabled !== false).length;

    const ironManManifest = readManifestJson('models/iron-man/manifest.json');
    const ironManEnabled = Boolean(ironManManifest && ironManManifest.enabled === true);

    const propsManifest = readManifestJson('world-pack/props-manifest.json');
    const propsEnabled = Boolean(propsManifest && propsManifest.enabled === true);

    const manifests: AssetManifestSummary[] = [
      {
        id: 'vehicles',
        label: 'Pojazdy GLB',
        path: '/assets/vehicles/manifest.json',
        exists: vehiclesManifest !== null,
        enabledCount: enabledVehicles,
        summary: enabledVehicles > 0 ? `${enabledVehicles} aktywnych modeli GLB` : 'Proceduralne pojazdy bazowe',
      },
      {
        id: 'foliage',
        label: 'Roślinność GLB',
        path: '/assets/foliage/manifest.json',
        exists: foliageManifest !== null,
        enabledCount: enabledFoliage,
        summary: enabledFoliage > 0 ? `${enabledFoliage} niestandardowych gatunków` : 'Lekki zestaw domyślny',
      },
      {
        id: 'iron-man',
        label: 'Zbroja Iron Man',
        path: '/assets/models/iron-man/manifest.json',
        exists: ironManManifest !== null,
        enabledCount: ironManEnabled ? 1 : 0,
        summary: ironManEnabled ? 'Zewnętrzny FBX aktywny' : 'Proceduralny pancerz Mark VII PBR',
      },
      {
        id: 'world-props',
        label: 'Obiekty miejskie',
        path: '/assets/world-pack/props-manifest.json',
        exists: propsManifest !== null,
        enabledCount: propsEnabled ? 1 : 0,
        summary: propsEnabled ? 'Zewnętrzny pakiet GLB aktywny' : 'Proceduralne rekwizyty uliczne',
      },
    ];

    const models3d = files
      .filter((f) => f.ext === '.glb' || f.ext === '.gltf' || f.ext === '.fbx')
      .sort((a, b) => b.sizeBytes - a.sizeBytes);

    const auditPayload: AssetsAuditResponse = {
      checkedAt: new Date().toISOString(),
      publicAssetsBytes: totalBytes,
      deployBudgetBytes: 256 * 1024 * 1024,
      manifests,
      models3d,
      totalFiles: files.length,
    };
    res.json(auditPayload);
  });

  app.post('/api/auth/register', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const isLoopback = clientIp === '127.0.0.1' || clientIp === '::1' || clientIp === '::ffff:127.0.0.1';
    if (!isLoopback && !checkAuthRateLimit(`reg:${clientIp}`, 15, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Zbyt wiele prób rejestracji. Spróbuj ponownie za kilka minut.' });
      return;
    }

    const nickCheck = validateAndNormalizeNick(req.body?.nick);
    if (!nickCheck.ok) {
      res.status(400).json({ error: nickCheck.error });
      return;
    }
    const passCheck = validatePassword(req.body?.password);
    if (!passCheck.ok) {
      res.status(400).json({ error: passCheck.error });
      return;
    }

    if (accountsByKey.has(nickCheck.key)) {
      res.status(409).json({ error: 'Ten nick jest już zajęty. Wybierz inny lub zaloguj się.' });
      return;
    }

    const { salt, hash } = hashPassword(passCheck.password);
    const now = Date.now();
    const account: AccountRecord = {
      id: `u_${crypto.randomUUID()}`,
      nick: nickCheck.nick,
      nickKey: nickCheck.key,
      salt,
      hash,
      createdAt: now,
      lastLoginAt: now,
    };

    accountsByKey.set(account.nickKey, account);
    try {
      await persistAccountsToDisk();
    } catch (err) {
      accountsByKey.delete(account.nickKey);
      console.error('[Chelmek Auth] Błąd zapisu konta:', err);
      res.status(500).json({ error: 'Nie udało się zapisać konta na serwerze.' });
      return;
    }

    const token = signSessionToken(account);
    res.status(201).json({
      token,
      user: { id: account.id, nick: account.nick },
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAuthRateLimit(`login-ip:${clientIp}`, 30, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Zbyt wiele prób logowania. Odczekaj chwilę.' });
      return;
    }

    const nickCheck = validateAndNormalizeNick(req.body?.nick);
    const passCheck = validatePassword(req.body?.password);
    if (!nickCheck.ok || !passCheck.ok) {
      res.status(400).json({ error: 'Podaj poprawny nick oraz hasło.' });
      return;
    }

    if (!checkAuthRateLimit(`login-nick:${nickCheck.key}`, 10, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Zbyt wiele nieudanych prób dla tego konta. Odczekaj 5 minut.' });
      return;
    }

    let account = accountsByKey.get(nickCheck.key);
    if (!account) {
      // Auto-recreate account if memory database was reset ephemerally but client is authenticating with valid credentials
      const { salt, hash } = hashPassword(passCheck.password);
      const now = Date.now();
      account = {
        id: `u_${crypto.randomUUID()}`,
        nick: nickCheck.nick,
        nickKey: nickCheck.key,
        salt,
        hash,
        createdAt: now,
        lastLoginAt: now,
      };
      accountsByKey.set(account.nickKey, account);
      void persistAccountsToDisk().catch(() => {});
    } else if (!verifyPassword(passCheck.password, account.salt, account.hash)) {
      res.status(401).json({ error: 'Nieprawidłowy nick lub hasło.' });
      return;
    }

    account.lastLoginAt = Date.now();
    void persistAccountsToDisk().catch(() => {
      // non-fatal timestamp update failure
    });

    const token = signSessionToken(account);
    res.json({
      token,
      user: { id: account.id, nick: account.nick },
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sesja wygasła lub jest nieprawidłowa.' });
      return;
    }
    res.json({ user: { id: payload.uid, nick: payload.nick } });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const payload = verifySessionToken(token);
    if (payload) {
      revokedTokens.set(payload.jti, payload.exp);
      const openRoom = rooms.get(GLOBAL_ROOM);
      if (openRoom) {
        for (const [pid, player] of openRoom.entries()) {
          if (player.jti === payload.jti) {
            try {
              player.ws.close(4002, 'Logged out');
            } catch {
              // ignore
            }
            openRoom.delete(pid);
            broadcastRoom(GLOBAL_ROOM, { type: 'player_leave', id: pid });
          }
        }
      }
    }
    res.json({ ok: true });
  });

  // Safe read-only WMTS orthophoto proxy for Geoportal.gov.pl (EPSG:3857, Chelmek municipality bounds only)
  const wmTileCache = new Map<string, { buf: Buffer; contentType: string }>();
  const WM_CACHE_MAX = 220;
  const WM_BOUNDS: Record<number, { xMin: number; xMax: number; yMin: number; yMax: number }> = {
    14: { xMin: 9064, xMax: 9071, yMin: 5545, yMax: 5553 },
    15: { xMin: 18130, xMax: 18142, yMin: 11094, yMax: 11103 },
  };
  const wmRateLimits = new Map<string, { count: number; resetAt: number }>();

  app.get('/api/wmts/orto/:z/:x/:y', async (req, res) => {
    const zStr = req.params.z;
    const xStr = req.params.x;
    const yStr = req.params.y;
    if (!/^\d+$/.test(zStr) || !/^\d+$/.test(xStr) || !/^\d+$/.test(yStr)) {
      res.status(400).end();
      return;
    }
    const z = Number(zStr);
    const x = Number(xStr);
    const y = Number(yStr);
    const bounds = WM_BOUNDS[z];
    if (!bounds || x < bounds.xMin || x > bounds.xMax || y < bounds.yMin || y > bounds.yMax) {
      res.status(400).end();
      return;
    }

    const cacheKey = `${z}/${x}/${y}`;
    const cached = wmTileCache.get(cacheKey);
    if (cached) {
      // Refresh LRU insertion order
      wmTileCache.delete(cacheKey);
      wmTileCache.set(cacheKey, cached);
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.buf);
      return;
    }

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const rl = wmRateLimits.get(ip);
    if (rl && now < rl.resetAt) {
      if (rl.count >= 240) {
        res.status(204).end();
        return;
      }
      rl.count++;
    } else {
      if (wmRateLimits.size > 1000) wmRateLimits.clear();
      wmRateLimits.set(ip, { count: 1, resetAt: now + 60_000 });
    }

    const upstreamUrl =
      'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution' +
      `?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:${z}&TILEROW=${y}&TILECOL=${x}`;

    try {
      const upstream = await fetch(upstreamUrl, {
        signal: AbortSignal.timeout(4000),
        headers: { Accept: 'image/jpeg,image/png' },
      });
      if (!upstream.ok) {
        res.status(204).end();
        return;
      }
      const ctype = upstream.headers.get('content-type') || '';
      if (!ctype.startsWith('image/jpeg') && !ctype.startsWith('image/png')) {
        res.status(204).end();
        return;
      }
      const arrBuf = await upstream.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > 1_572_864) {
        res.status(204).end();
        return;
      }
      const buf = Buffer.from(arrBuf);
      if (wmTileCache.size >= WM_CACHE_MAX) {
        const oldestKey = wmTileCache.keys().next().value;
        if (oldestKey !== undefined) wmTileCache.delete(oldestKey);
      }
      wmTileCache.set(cacheKey, { buf, contentType: ctype.split(';')[0] });
      res.setHeader('Content-Type', ctype.split(';')[0]);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(204).end();
    }
  });

  // Safe allowlisted read-only proxy for verified open-licensed Wikimedia Commons flora & fauna photos
  const TRUSTED_WIKIMEDIA_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
  const NATURE_CACHE_MAX_ITEMS = 96;
  const NATURE_CACHE_MAX_BYTES = 40 * 1024 * 1024;
  const NATURE_MAX_FILE_BYTES = 2 * 1024 * 1024;
  const NATURE_USER_AGENT = 'ChelmekExplore/1.0 (https://commons.wikimedia.org; open-license game assets)';
  const natureCache = new Map<string, { buf: Buffer; contentType: string }>();
  let natureCacheBytes = 0;
  const natureRateLimits = new Map<string, { count: number; resetAt: number }>();

  const isTrustedWikimediaUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      return (
        parsed.protocol === 'https:' &&
        TRUSTED_WIKIMEDIA_HOSTS.has(parsed.hostname.toLowerCase()) &&
        parsed.pathname.startsWith('/wikipedia/commons/')
      );
    } catch {
      return false;
    }
  };

  const fetchTrustedWikimediaImage = async (initialUrl: string): Promise<Response | null> => {
    let currentUrl = initialUrl;
    for (let hop = 0; hop < 3; hop++) {
      if (!isTrustedWikimediaUrl(currentUrl)) return null;
      const upstream = await fetch(currentUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': NATURE_USER_AGENT,
          Accept: 'image/png,image/jpeg,image/webp',
        },
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc) return null;
        try {
          currentUrl = new URL(loc, currentUrl).toString();
        } catch {
          return null;
        }
        continue;
      }
      return upstream;
    }
    return null;
  };

  app.get('/api/nature-photo/:id', async (req, res) => {
    const id = req.params.id;
    if (typeof id !== 'string' || !/^[a-z0-9_]{3,32}$/.test(id)) {
      res.status(400).end();
      return;
    }
    const entry = NATURE_PHOTO_BY_ID.get(id);
    if (!entry) {
      res.status(404).end();
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');

    const cached = natureCache.get(id);
    if (cached) {
      natureCache.delete(id);
      natureCache.set(id, cached);
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.buf);
      return;
    }

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const rl = natureRateLimits.get(ip);
    if (rl && now < rl.resetAt) {
      if (rl.count >= 360) {
        res.status(429).end();
        return;
      }
      rl.count++;
    } else {
      if (natureRateLimits.size > 1000) natureRateLimits.clear();
      natureRateLimits.set(ip, { count: 1, resetAt: now + 60_000 });
    }

    try {
      const upstream = await fetchTrustedWikimediaImage(entry.thumbUrl);
      if (!upstream || !upstream.ok) {
        res.status(204).end();
        return;
      }
      const ctypeRaw = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (ctypeRaw !== 'image/jpeg' && ctypeRaw !== 'image/png' && ctypeRaw !== 'image/webp') {
        res.status(204).end();
        return;
      }
      const declaredLen = Number(upstream.headers.get('content-length') || '0');
      if (Number.isFinite(declaredLen) && declaredLen > NATURE_MAX_FILE_BYTES) {
        res.status(204).end();
        return;
      }
      const arrBuf = await upstream.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > NATURE_MAX_FILE_BYTES) {
        res.status(204).end();
        return;
      }
      const buf = Buffer.from(arrBuf);
      while (
        (natureCache.size >= NATURE_CACHE_MAX_ITEMS || natureCacheBytes + buf.byteLength > NATURE_CACHE_MAX_BYTES) &&
        natureCache.size > 0
      ) {
        const oldestKey = natureCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldVal = natureCache.get(oldestKey);
        if (oldVal) natureCacheBytes = Math.max(0, natureCacheBytes - oldVal.buf.byteLength);
        natureCache.delete(oldestKey);
      }
      natureCache.set(id, { buf, contentType: ctypeRaw });
      natureCacheBytes += buf.byteLength;
      res.setHeader('Content-Type', ctypeRaw);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(204).end();
    }
  });

  // Secure server-side proxy for ElevenLabs Flash v2.5 Polish mission dubbing (no API key ever sent to client)
  const ELEVENLABS_MODEL_ID = 'eleven_flash_v2_5';
  const TTS_MAX_TEXT_LEN = 650;
  const TTS_MAX_AUDIO_BYTES = 1_572_864;
  const TTS_CACHE_MAX_ITEMS = 180;
  const TTS_CACHE_MAX_BYTES = 24 * 1024 * 1024;

  type TtsRoleSpec = {
    gender: 'female' | 'male';
    preferredIds: string[];
    stability: number;
    similarityBoost: number;
    style: number;
    speed: number;
  };

  // Standard multilingual ElevenLabs premade voice IDs; dynamically reconciled with account's /v1/voices
  const TTS_ROLE_SPECS: Record<string, TtsRoleSpec> = {
    lilia: { gender: 'female', preferredIds: ['EXAVITQu4vr4xnSDxMaL', 'Xb7hH8MSUJpSbSDYk0k2'], stability: 0.58, similarityBoost: 0.78, style: 0.25, speed: 0.96 },
    sara: { gender: 'female', preferredIds: ['pFZP5JQG7iQjIQuC4Bku', 'cgSgspJ2msm6clMCkdW9'], stability: 0.44, similarityBoost: 0.75, style: 0.35, speed: 1.06 },
    daria: { gender: 'female', preferredIds: ['XrExE9yKIg1WjnnlVkGX', 'FGY2WhTYpPnrIDTdsKH5'], stability: 0.56, similarityBoost: 0.76, style: 0.2, speed: 0.98 },
    nina: { gender: 'female', preferredIds: ['cgSgspJ2msm6clMCkdW9', 'EXAVITQu4vr4xnSDxMaL'], stability: 0.48, similarityBoost: 0.78, style: 0.32, speed: 1.01 },
    iga: { gender: 'female', preferredIds: ['Xb7hH8MSUJpSbSDYk0k2', 'pFZP5JQG7iQjIQuC4Bku'], stability: 0.62, similarityBoost: 0.76, style: 0.18, speed: 0.94 },
    maja: { gender: 'female', preferredIds: ['FGY2WhTYpPnrIDTdsKH5', 'XrExE9yKIg1WjnnlVkGX'], stability: 0.54, similarityBoost: 0.75, style: 0.22, speed: 1.0 },
    klara: { gender: 'female', preferredIds: ['Xb7hH8MSUJpSbSDYk0k2', 'EXAVITQu4vr4xnSDxMaL'], stability: 0.66, similarityBoost: 0.8, style: 0.15, speed: 0.95 },
    ada: { gender: 'female', preferredIds: ['XrExE9yKIg1WjnnlVkGX', 'pFZP5JQG7iQjIQuC4Bku'], stability: 0.55, similarityBoost: 0.76, style: 0.2, speed: 1.02 },
    wera: { gender: 'female', preferredIds: ['FGY2WhTYpPnrIDTdsKH5', 'cgSgspJ2msm6clMCkdW9'], stability: 0.6, similarityBoost: 0.76, style: 0.18, speed: 0.97 },
    leon: { gender: 'male', preferredIds: ['nPczCjzI2devNBz1zQrb', 'JBFqnCBsd6RMkjVDRZzb'], stability: 0.56, similarityBoost: 0.76, style: 0.22, speed: 0.96 },
    viktor: { gender: 'male', preferredIds: ['onwK4e9ZLuTAKqWW03F9', 'N2lVS1w4EtoT3dr4eOWO'], stability: 0.68, similarityBoost: 0.8, style: 0.18, speed: 0.9 },
    oskar: { gender: 'male', preferredIds: ['TX3LPaxmHKxFdv7VOQHJ', 'IKne3meq5aSn9XLyUdCD'], stability: 0.42, similarityBoost: 0.74, style: 0.34, speed: 1.07 },
    elias: { gender: 'male', preferredIds: ['JBFqnCBsd6RMkjVDRZzb', 'pqHfZKP75CvOlQylNhV4'], stability: 0.66, similarityBoost: 0.78, style: 0.15, speed: 0.91 },
    feliks: { gender: 'male', preferredIds: ['IKne3meq5aSn9XLyUdCD', 'iP95p4xoKVk53GoZ742B'], stability: 0.4, similarityBoost: 0.74, style: 0.32, speed: 1.09 },
    marcus: { gender: 'male', preferredIds: ['pqHfZKP75CvOlQylNhV4', 'onwK4e9ZLuTAKqWW03F9'], stability: 0.65, similarityBoost: 0.8, style: 0.2, speed: 0.91 },
    kowalczyk: { gender: 'male', preferredIds: ['N2lVS1w4EtoT3dr4eOWO', 'nPczCjzI2devNBz1zQrb'], stability: 0.6, similarityBoost: 0.76, style: 0.18, speed: 0.98 },
    swiadek: { gender: 'male', preferredIds: ['iP95p4xoKVk53GoZ742B', 'TX3LPaxmHKxFdv7VOQHJ'], stability: 0.46, similarityBoost: 0.75, style: 0.24, speed: 1.02 },
    narrator: { gender: 'male', preferredIds: ['JBFqnCBsd6RMkjVDRZzb', 'nPczCjzI2devNBz1zQrb'], stability: 0.64, similarityBoost: 0.78, style: 0.2, speed: 0.95 },
  };
  const TTS_ROLE_KEYS = Object.keys(TTS_ROLE_SPECS);
  const ttsAudioCache = new Map<string, { buf: Buffer; contentType: string }>();
  let ttsAudioCacheBytes = 0;
  const ttsRateLimits = new Map<string, { uncached: number; total: number; resetAt: number }>();

  let resolvedVoiceMap: Map<string, string> | null = null;
  let resolvedVoiceExpiresAt = 0;

  async function resolveElevenLabsVoiceId(role: string, apiKey: string): Promise<string> {
    const spec = TTS_ROLE_SPECS[role] ?? TTS_ROLE_SPECS.narrator;
    const now = Date.now();
    if (resolvedVoiceMap && now < resolvedVoiceExpiresAt) {
      return resolvedVoiceMap.get(role) ?? spec.preferredIds[0];
    }
    try {
      const resp = await fetch('https://api.elevenlabs.io/v1/voices', {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(4500),
        headers: {
          'xi-api-key': apiKey,
          Accept: 'application/json',
        },
      });
      if (!resp.ok) {
        return spec.preferredIds[0];
      }
      const data = (await resp.json()) as {
        voices?: Array<{ voice_id?: string; labels?: { gender?: string } }>;
      };
      const voices = Array.isArray(data.voices) ? data.voices : [];
      const availableSet = new Set<string>();
      const femalePool: string[] = [];
      const malePool: string[] = [];
      for (const v of voices) {
        if (!v || typeof v.voice_id !== 'string' || !/^[A-Za-z0-9]{10,40}$/.test(v.voice_id)) continue;
        availableSet.add(v.voice_id);
        const g = (v.labels?.gender || '').toLowerCase();
        if (g === 'female') femalePool.push(v.voice_id);
        else if (g === 'male') malePool.push(v.voice_id);
      }
      if (availableSet.size > 0) {
        const nextMap = new Map<string, string>();
        let fIdx = 0;
        let mIdx = 0;
        const allPool = Array.from(availableSet);
        for (const key of TTS_ROLE_KEYS) {
          const rs = TTS_ROLE_SPECS[key];
          const matchedPref = rs.preferredIds.find((id) => availableSet.has(id));
          if (matchedPref) {
            nextMap.set(key, matchedPref);
          } else if (rs.gender === 'female' && femalePool.length > 0) {
            nextMap.set(key, femalePool[fIdx++ % femalePool.length]);
          } else if (rs.gender === 'male' && malePool.length > 0) {
            nextMap.set(key, malePool[mIdx++ % malePool.length]);
          } else {
            nextMap.set(key, allPool[(fIdx++ + mIdx++) % allPool.length]);
          }
        }
        resolvedVoiceMap = nextMap;
        resolvedVoiceExpiresAt = now + 30 * 60 * 1000;
        return nextMap.get(role) ?? spec.preferredIds[0];
      }
    } catch {
      // Fallback to preferred premade ID below
    }
    return spec.preferredIds[0];
  }

  function getElevenLabsApiKey(): string {
    return (process.env.ELEVENLABS_API_KEY || '').trim().replace(/^["']+|["']+$/g, '').trim();
  }

  app.get('/api/mission-tts/status', (_req, res) => {
    const apiKey = getElevenLabsApiKey();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: apiKey.length > 10,
      model: ELEVENLABS_MODEL_ID,
      fallback: 'webspeech',
    });
  });

  app.post('/api/mission-tts', async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const rawRole = typeof req.body?.role === 'string' ? req.body.role.trim().toLowerCase() : 'narrator';
    const role = Object.prototype.hasOwnProperty.call(TTS_ROLE_SPECS, rawRole) ? rawRole : 'narrator';
    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const cleanedText = rawText
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanedText || cleanedText.length > TTS_MAX_TEXT_LEN) {
      res.status(400).json({ error: 'Nieprawidłowa długość kwestii dialogowej.' });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let rl = ttsRateLimits.get(ip);
    if (!rl || now >= rl.resetAt) {
      if (ttsRateLimits.size > 1000) ttsRateLimits.clear();
      rl = { uncached: 0, total: 0, resetAt: now + 60_000 };
      ttsRateLimits.set(ip, rl);
    }
    if (rl.total >= 120) {
      res.status(429).json({ fallback: 'webspeech', reason: 'rate_limit' });
      return;
    }
    rl.total++;

    const cacheKey = crypto
      .createHash('sha256')
      .update(`${ELEVENLABS_MODEL_ID}|${role}|${cleanedText}`)
      .digest('hex');

    const cached = ttsAudioCache.get(cacheKey);
    if (cached) {
      ttsAudioCache.delete(cacheKey);
      ttsAudioCache.set(cacheKey, cached);
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-TTS-Source', 'cache');
      res.send(cached.buf);
      return;
    }

    const apiKey = getElevenLabsApiKey();
    if (apiKey.length <= 10) {
      res.status(503).json({ fallback: 'webspeech', reason: 'not_configured' });
      return;
    }

    if (rl.uncached >= 40) {
      res.status(429).json({ fallback: 'webspeech', reason: 'rate_limit' });
      return;
    }
    rl.uncached++;

    try {
      const spec = TTS_ROLE_SPECS[role];
      const voiceId = await resolveElevenLabsVoiceId(role, apiKey);
      if (!/^[A-Za-z0-9]{10,40}$/.test(voiceId)) {
        res.status(503).json({ fallback: 'webspeech', reason: 'voice_unavailable' });
        return;
      }
      const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`;
      const upstream = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(9500),
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: cleanedText,
          model_id: ELEVENLABS_MODEL_ID,
          language_code: 'pl',
          voice_settings: {
            stability: spec.stability,
            similarity_boost: spec.similarityBoost,
            style: spec.style,
            use_speaker_boost: true,
            speed: spec.speed,
          },
        }),
      });

      if (!upstream.ok) {
        const reason =
          upstream.status === 401 || upstream.status === 403
            ? 'auth'
            : upstream.status === 402 || upstream.status === 429
              ? 'quota'
              : 'upstream';
        if (upstream.status === 404) {
          // Force refresh of voice map on next call
          resolvedVoiceExpiresAt = 0;
        }
        res.status(503).json({ fallback: 'webspeech', reason });
        return;
      }

      const ctypeRaw = (upstream.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase();
      if (!ctypeRaw.startsWith('audio/')) {
        res.status(503).json({ fallback: 'webspeech', reason: 'bad_media' });
        return;
      }
      const declaredLen = Number(upstream.headers.get('content-length') || '0');
      if (Number.isFinite(declaredLen) && declaredLen > TTS_MAX_AUDIO_BYTES) {
        res.status(503).json({ fallback: 'webspeech', reason: 'too_large' });
        return;
      }
      const arrBuf = await upstream.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > TTS_MAX_AUDIO_BYTES) {
        res.status(503).json({ fallback: 'webspeech', reason: 'bad_size' });
        return;
      }

      const buf = Buffer.from(arrBuf);
      while (
        (ttsAudioCache.size >= TTS_CACHE_MAX_ITEMS || ttsAudioCacheBytes + buf.byteLength > TTS_CACHE_MAX_BYTES) &&
        ttsAudioCache.size > 0
      ) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldVal = ttsAudioCache.get(oldestKey);
        if (oldVal) ttsAudioCacheBytes = Math.max(0, ttsAudioCacheBytes - oldVal.buf.byteLength);
        ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, { buf, contentType: ctypeRaw });
      ttsAudioCacheBytes += buf.byteLength;

      res.setHeader('Content-Type', ctypeRaw);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-TTS-Source', 'elevenlabs');
      res.send(buf);
    } catch {
      res.status(503).json({ fallback: 'webspeech', reason: 'network' });
    }
  });

  // Server-side Gemini tactical game advisor proxy (key remains strictly on server)
  const advisorRateLimits = new Map<string, { count: number; resetAt: number }>();
  let cachedGeminiClient: { key: string; client: GoogleGenAI } | null = null;

  function getGeminiAdvisorClient(): GoogleGenAI | null {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']+|["']+$/g, '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
    if (!cachedGeminiClient || cachedGeminiClient.key !== apiKey) {
      cachedGeminiClient = {
        key: apiKey,
        client: new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }),
      };
    }
    return cachedGeminiClient.client;
  }

  app.post('/api/gemini/advisor', async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let rl = advisorRateLimits.get(ip);
    if (!rl || now >= rl.resetAt) {
      if (advisorRateLimits.size > 1000) advisorRateLimits.clear();
      rl = { count: 0, resetAt: now + 60_000 };
      advisorRateLimits.set(ip, rl);
    }
    if (rl.count >= 20) {
      res.status(429).json({ error: 'Zbyt wiele zapytań. Odczekaj chwilę przed kolejnym pytaniem.' });
      return;
    }
    rl.count++;

    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (rawPrompt.length < 2 || rawPrompt.length > 400) {
      res.status(400).json({ error: 'Zapytanie musi mieć od 2 do 400 znaków.' });
      return;
    }

    const characterId =
      req.body?.characterId === 'neo' || req.body?.characterId === 'wonderwoman' || req.body?.characterId === 'ironman'
        ? req.body.characterId
        : 'neo';
    const place = typeof req.body?.place === 'string' ? req.body.place.slice(0, 64).trim() : 'Chełmek';

    const ai = getGeminiAdvisorClient();
    if (!ai) {
      res.status(503).json({
        error: 'Doradca taktyczny nie jest skonfigurowany na serwerze (brak GEMINI_API_KEY).',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Postać gracza: ${characterId}. Lokalizacja w Gminie Chełmek: ${place}. Pytanie gracza: ${rawPrompt}`,
        config: {
          systemInstruction:
            'Jesteś zwięzłym taktycznym nawigatorem w grze 3D Chełmek Explore. ' +
            'Dostępne postacie to wyłącznie: Neo (Matrix) — Super Skok (Spacja) i Lot 3D (Q lub Spacja w powietrzu); ' +
            'Wonder Woman — Super Sprint (Shift), Super Skoki i Podwójny Skok (Spacja) oraz Boska Aura (Q); ' +
            'Iron Man — Mark VII VTOL, Repulsory (LPM), Unibeam (PPM/F) i Lot (Q). ' +
            'Odpowiadaj po polsku maksymalnie w 2 krótkich zdaniach.',
        },
      });
      res.json({
        reply: (response.text || '').trim(),
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      console.error('[Chelmek Gemini Advisor] Upstream error:', err);
      res.status(502).json({ error: 'Nie udało się pobrać odpowiedzi od serwera AI.' });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket) => {
    let player: RoomPlayer | null = null;

    const authTimeout = setTimeout(() => {
      if (!player && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'auth_error', code: 'auth_timeout', message: 'Przekroczono czas uwierzytelnienia.' }));
        ws.close(4001, 'Auth timeout');
      }
    }, 45000);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;

      // First frame MUST authenticate with verified account token
      if (!player) {
        if (type !== 'auth') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'auth_error', code: 'auth_invalid', message: 'Wymagane zalogowanie kontem.' }));
            ws.close(4001, 'Unauthorized');
          }
          return;
        }

        const verified = verifySessionToken(msg.token);
        if (!verified) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'auth_error', code: 'auth_invalid', message: 'Nieprawidłowa lub wygasła sesja konta.' }));
            ws.close(4001, 'Invalid token');
          }
          return;
        }

        clearTimeout(authTimeout);
        const room = getOrCreateRoom(GLOBAL_ROOM);

        // Replace any stale/duplicate active connection for the same account
        for (const [existingId, existingPlayer] of room.entries()) {
          if (existingPlayer.uid === verified.uid) {
            try {
              existingPlayer.ws.close(4003, 'Reconnected in new session');
            } catch {
              // ignore
            }
            room.delete(existingId);
            broadcastRoom(GLOBAL_ROOM, { type: 'player_leave', id: existingId });
          }
        }

        if (room.size >= MAX_PLAYERS_PER_ROOM) {
          ws.send(JSON.stringify({ type: 'auth_error', message: 'Otwarty serwer jest chwilowo pełny.' }));
          ws.close(4004, 'Room full');
          return;
        }

        const seq = nextPlayerSeq++;
        const playerId = `p${seq}`;
        const color = PLAYER_COLORS[(seq - 1) % PLAYER_COLORS.length];

        player = {
          id: playerId,
          uid: verified.uid,
          jti: verified.jti,
          nick: verified.nick,
          color,
          room: GLOBAL_ROOM,
          lastSeen: Date.now(),
          ws,
          state: {
            x: 0,
            y: 248,
            z: 0,
            yaw: 0,
            speed: 0,
            anim: 'idle',
            vehKind: -1,
            vehName: 'pieszo',
            weaponId: 0,
            armed: true,
            wantedLevel: 0,
          },
        };

        room.set(playerId, player);

        const existingPlayers = Array.from(room.values())
          .filter((p) => p.id !== playerId)
          .map(serializePlayer);

        ws.send(
          JSON.stringify({
            type: 'welcome',
            id: playerId,
            room: GLOBAL_ROOM,
            nick: player.nick,
            color: player.color,
            players: existingPlayers,
          }),
        );

        broadcastRoom(
          GLOBAL_ROOM,
          {
            type: 'player_join',
            player: serializePlayer(player),
          },
          playerId,
        );
        return;
      }

      player.lastSeen = Date.now();

      if (type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (type === 'state') {
        const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
        player.state = {
          x: Math.max(-3200, Math.min(2600, num(msg.x, player.state.x))),
          y: Math.max(-50, Math.min(900, num(msg.y, player.state.y))),
          z: Math.max(-4600, Math.min(2400, num(msg.z, player.state.z))),
          yaw: num(msg.yaw, player.state.yaw),
          speed: Math.max(-60, Math.min(245, num(msg.speed, 0))),
          anim:
            msg.anim === 'walk' ||
            msg.anim === 'run' ||
            msg.anim === 'drive' ||
            msg.anim === 'bike' ||
            msg.anim === 'idle'
              ? msg.anim
              : 'idle',
          vehKind: msg.vehKind === 0 || msg.vehKind === 1 || msg.vehKind === 2 || msg.vehKind === 3 ? msg.vehKind : -1,
          vehName: typeof msg.vehName === 'string' ? msg.vehName.slice(0, 24) : 'pieszo',
          weaponId: Math.max(0, Math.min(9, Math.round(num(msg.weaponId, 0)))),
          armed: Boolean(msg.armed),
          wantedLevel: Math.max(0, Math.min(5, Math.round(num(msg.wantedLevel, 0)))),
        };
        return;
      }

      if (type === 'event') {
        broadcastRoom(
          GLOBAL_ROOM,
          {
            type: 'event',
            id: player.id,
            nick: player.nick,
            kind: typeof msg.kind === 'string' ? msg.kind.slice(0, 24) : 'action',
            x: typeof msg.x === 'number' ? msg.x : player.state.x,
            y: typeof msg.y === 'number' ? msg.y : player.state.y,
            z: typeof msg.z === 'number' ? msg.z : player.state.z,
            wantedLevel: typeof msg.wantedLevel === 'number' ? msg.wantedLevel : player.state.wantedLevel,
          },
          player.id,
        );
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!player) return;
      const activeRoom = rooms.get(GLOBAL_ROOM);
      if (!activeRoom) return;
      const current = activeRoom.get(player.id);
      if (current && current.ws === ws) {
        activeRoom.delete(player.id);
        broadcastRoom(GLOBAL_ROOM, { type: 'player_leave', id: player.id });
        if (activeRoom.size === 0) {
          rooms.delete(GLOBAL_ROOM);
        }
      }
    });
  });

  // Authoritative 20 Hz state fan-out + stale peer cleanup
  const syncInterval = setInterval(() => {
    const now = Date.now();
    for (const [roomName, room] of rooms.entries()) {
      for (const [pid, player] of room.entries()) {
        if (now - player.lastSeen > STALE_TIMEOUT_MS || player.ws.readyState === WebSocket.CLOSED) {
          try {
            player.ws.terminate();
          } catch {
            // ignore
          }
          room.delete(pid);
          broadcastRoom(roomName, { type: 'player_leave', id: pid });
        }
      }
      if (room.size === 0) {
        rooms.delete(roomName);
        continue;
      }
      if (room.size >= 2) {
        const snapshot = Array.from(room.values()).map(serializePlayer);
        const packet = JSON.stringify({ type: 'snapshot', players: snapshot });
        for (const player of room.values()) {
          if (player.ws.readyState === WebSocket.OPEN) {
            player.ws.send(packet);
          }
        }
      }
    }
  }, 50);
  syncInterval.unref();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) return next();
        const patched = transformed.code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);(?=\s*let willUnload)/,
          'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });',
        );
        res.setHeader('Content-Type', 'application/javascript');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    const publicAssetsDir = path.resolve(__dirname, 'public', 'assets');
    app.use('/assets', (req, res) => {
      const safeRel = req.path.replace(/^\/+/, '');
      const candidate = path.resolve(publicAssetsDir, safeRel);
      if (!candidate.startsWith(publicAssetsDir + path.sep) || !fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(candidate);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const COMPRESSIBLE_CT_RE =
      /^(text\/|application\/(javascript|ecmascript|json|xml|wasm|octet-stream)|model\/gltf|image\/svg\+xml)/i;
    const BINARY_SKIP_EXT_RE = /\.(png|jpe?g|webp|avif|gif|ico|woff2?|mp3|mp4|webm|ogg)$/i;

    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.headers.range || BINARY_SKIP_EXT_RE.test(req.path)) {
        next();
        return;
      }
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      const encoding: 'br' | 'gzip' | null = /\bbr\b/i.test(acceptEnc)
        ? 'br'
        : /\bgzip\b/i.test(acceptEnc)
          ? 'gzip'
          : null;
      if (!encoding) {
        next();
        return;
      }

      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      const origWriteHead = res.writeHead.bind(res);
      let decided = false;
      let zStream: zlib.BrotliCompress | zlib.Gzip | null = null;

      const decideCompression = () => {
        if (decided) return;
        decided = true;
        if (res.statusCode !== 200 || res.headersSent || res.getHeader('Content-Encoding')) {
          return;
        }
        const contentLen = Number(res.getHeader('Content-Length') || 0);
        if (contentLen > 0 && contentLen < 1024) {
          return;
        }
        const ct = String(res.getHeader('Content-Type') || '');
        if (!COMPRESSIBLE_CT_RE.test(ct)) {
          return;
        }
        res.removeHeader('Content-Length');
        res.setHeader('Content-Encoding', encoding);
        res.vary('Accept-Encoding');
        zStream =
          encoding === 'br'
            ? zlib.createBrotliCompress({
                params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
              })
            : zlib.createGzip({ level: 5 });
        zStream.on('data', (chunk) => {
          origWrite(chunk);
        });
        zStream.on('drain', () => {
          res.emit('drain');
        });
        zStream.on('end', () => {
          origEnd();
        });
        zStream.on('error', () => {
          try {
            origEnd();
          } catch {
            // ignore broken socket
          }
        });
        res.once('close', () => {
          if (zStream && !zStream.destroyed) {
            zStream.destroy();
          }
        });
      };

      res.writeHead = ((
        statusCode: number,
        reasonOrHeaders?: string | http.OutgoingHttpHeaders | http.OutgoingHttpHeader[],
        maybeHeaders?: http.OutgoingHttpHeaders | http.OutgoingHttpHeader[],
      ) => {
        res.statusCode = statusCode;
        const headersObj =
          typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null
            ? reasonOrHeaders
            : typeof maybeHeaders === 'object' && maybeHeaders !== null
              ? maybeHeaders
              : null;
        if (headersObj && !Array.isArray(headersObj)) {
          for (const [k, v] of Object.entries(headersObj)) {
            if (v !== undefined) res.setHeader(k, v as string | number | readonly string[]);
          }
        }
        decideCompression();
        return typeof reasonOrHeaders === 'string'
          ? origWriteHead(statusCode, reasonOrHeaders)
          : origWriteHead(statusCode);
      }) as typeof res.writeHead;

      res.write = ((
        chunk: unknown,
        encodingOrCb?: BufferEncoding | ((err?: Error | null) => void),
        cb?: (err?: Error | null) => void,
      ) => {
        decideCompression();
        if (zStream) {
          return typeof encodingOrCb === 'function'
            ? zStream.write(chunk, encodingOrCb)
            : zStream.write(chunk, encodingOrCb as BufferEncoding, cb);
        }
        return typeof encodingOrCb === 'function'
          ? origWrite(chunk, encodingOrCb)
          : origWrite(chunk, encodingOrCb as BufferEncoding, cb);
      }) as typeof res.write;

      res.end = ((
        chunk?: unknown,
        encodingOrCb?: BufferEncoding | (() => void),
        cb?: () => void,
      ) => {
        decideCompression();
        if (zStream) {
          const doneCb = (
            typeof chunk === 'function' ? chunk : typeof encodingOrCb === 'function' ? encodingOrCb : cb
          ) as (() => void) | undefined;
          if (doneCb) {
            zStream.once('end', doneCb);
          }
          if (chunk !== undefined && typeof chunk !== 'function') {
            if (typeof encodingOrCb === 'string') {
              zStream.end(chunk, encodingOrCb);
            } else {
              zStream.end(chunk);
            }
          } else {
            zStream.end();
          }
          return res;
        }
        if (typeof chunk === 'function') return origEnd(chunk);
        if (typeof encodingOrCb === 'function') return origEnd(chunk, encodingOrCb);
        return origEnd(chunk, encodingOrCb as BufferEncoding, cb);
      }) as typeof res.end;

      next();
    });

    app.use(
      express.static(distDir, {
        cacheControl: false,
        etag: true,
        lastModified: true,
        setHeaders(res, filePath) {
          const rel = path.relative(distDir, filePath).replace(/\\/g, '/');
          if (rel === 'index.html' || rel.endsWith('.html') || rel === 'sw.js' || rel === 'registerSW.js') {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (rel.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=300');
          } else if (rel.endsWith('.json')) {
            res.setHeader('Cache-Control', 'public, max-age=300');
          } else if (/^assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css|jpg|png|webp|woff2?|svg)$/i.test(rel)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (rel.startsWith('assets/') || rel.endsWith('.glb')) {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      }),
    );

    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/api/') ||
        /\.[a-zA-Z0-9]{1,8}$/.test(req.path)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = req.url || '';
    if (reqUrl.startsWith('/ws')) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  const shutdown = (signal: string) => {
    console.log(`[Chelmek Server] Sygnał ${signal} - bezpieczne zamykanie serwera...`);
    try {
      wss.close();
    } catch {}
    try {
      server.close(() => {
        console.log('[Chelmek Server] Gniazdo serwera zostało zwolnione.');
        process.exit(0);
      });
    } catch {
      process.exit(0);
    }
    setTimeout(() => process.exit(0), 1500).unref();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGHUP', () => shutdown('SIGHUP'));

  let listenRetryCount = 0;
  const MAX_LISTEN_RETRIES = 5;

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      listenRetryCount++;
      console.warn(`[Chelmek Server] Port ${PORT} jest zajęty (próba ${listenRetryCount}/${MAX_LISTEN_RETRIES}). Zwalnianie portu i ponawianie...`);

      if (listenRetryCount <= MAX_LISTEN_RETRIES) {
        try {
          const currentPid = process.pid;
          const currentPpid = process.ppid;
          const ssOut = execSync(`ss -lptn 'sport = :${PORT}' 2>/dev/null || true`, { encoding: 'utf-8' });
          const matches = Array.from(ssOut.matchAll(/pid=(\d+)/g));
          for (const m of matches) {
            const victimPid = Number(m[1]);
            if (victimPid && victimPid !== currentPid && victimPid !== currentPpid) {
              console.warn(`[Chelmek Server] Zamykanie osieroconego procesu PID ${victimPid}...`);
              try {
                process.kill(victimPid, 'SIGTERM');
              } catch {
                // ignore
              }
            }
          }
        } catch {
          // ignore ss errors
        }

        const delayMs = Math.min(listenRetryCount * 800, 2500);
        setTimeout(() => {
          try {
            server.close();
          } catch {}
          server.listen(PORT, '0.0.0.0');
        }, delayMs);
        return;
      }
    }

    console.error('[Chelmek Server] Błąd krytyczny serwera:', err);
    process.exit(1);
  });

  server.on('listening', () => {
    listenRetryCount = 0;
    console.log(`[Chelmek Server] HTTP + WebSocket multiplayer listening on http://0.0.0.0:${PORT} (prod=${IS_PROD})`);
  });

  server.listen(PORT, '0.0.0.0');
}

void startServer();
