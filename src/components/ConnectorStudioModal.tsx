import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Cpu,
  Database,
  ExternalLink,
  GitBranch,
  Layers,
  LogOut,
  Play,
  RefreshCw,
  Terminal,
  X,
} from './LucideIcons';
import {
  CONNECTOR_AGENT_LANES,
  type AssetsAuditResponse,
  type ConnectorAgentLaneId,
  type GitHubConnectorsResponse,
} from '../game/chelmekConnectors';
import {
  DRIVE_ASSET_FOLDERS,
  getCachedDriveAccessToken,
  initDriveAuth,
  listDriveFolderFiles,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  type DriveFileEntry,
} from '../game/chelmekDriveSync';

interface ConnectorStudioModalProps {
  open: boolean;
  onClose: () => void;
}

type StudioTab = 'repos' | 'drive' | 'assets' | 'api';

const API_PROBE_TARGETS = [
  { id: 'health', method: 'GET', path: '/api/health', label: 'Stan serwera i WebSocket' },
  { id: 'online', method: 'GET', path: '/api/online', label: 'Gracze online' },
  { id: 'github', method: 'GET', path: '/api/connectors/github', label: 'Synchronizacja 15 repozytoriów GitHub' },
  { id: 'assets', method: 'GET', path: '/api/connectors/assets-audit', label: 'Audyt GLB i limitu 256 MB' },
] as const;

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDriveFileSize(rawSize: string | undefined): string {
  const n = Number(rawSize || '0');
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

function formatDatePl(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pl-PL', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

export function ConnectorStudioModal({ open, onClose }: ConnectorStudioModalProps) {
  const [tab, setTab] = useState<StudioTab>('repos');
  const [laneFilter, setLaneFilter] = useState<'all' | ConnectorAgentLaneId>('all');

  const [githubData, setGithubData] = useState<GitHubConnectorsResponse | null>(null);
  const [githubLoading, setGithubLoading] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);

  const [auditData, setAuditData] = useState<AssetsAuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(() => getCachedDriveAccessToken());
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveFolders, setDriveFolders] = useState<Record<string, DriveFileEntry[]>>({});

  const [apiSelectedPath, setApiSelectedPath] = useState<string>(API_PROBE_TARGETS[0].path);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiResult, setApiResult] = useState<{
    status: number;
    durationMs: number;
    body: string;
  } | null>(null);

  const loadGitHub = useCallback(async (forceRefresh = false) => {
    setGithubLoading(true);
    setGithubError(null);
    try {
      const url = forceRefresh ? '/api/connectors/github?refresh=1' : '/api/connectors/github';
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as GitHubConnectorsResponse;
      setGithubData(json);
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : 'Nie udało się pobrać statusu GitHub.');
    } finally {
      setGithubLoading(false);
    }
  }, []);

  const loadAssetsAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/connectors/assets-audit', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as AssetsAuditResponse;
      setAuditData(json);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Nie udało się wykonać audytu plików.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const refreshDriveFolders = useCallback(async (token: string) => {
    setDriveLoading(true);
    setDriveError(null);
    try {
      const results = await Promise.all(
        DRIVE_ASSET_FOLDERS.map(async (folder) => ({
          id: folder.id,
          files: await listDriveFolderFiles(folder.id, token),
        })),
      );
      const next: Record<string, DriveFileEntry[]> = {};
      for (const r of results) next[r.id] = r.files;
      setDriveFolders(next);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Nie udało się odczytać folderów Google Drive.');
    } finally {
      setDriveLoading(false);
    }
  }, []);

  const handleDriveSignIn = useCallback(async () => {
    setDriveLoading(true);
    setDriveError(null);
    try {
      const res = await signInWithGoogleDrive();
      if (res) {
        setDriveUser(res.user);
        setDriveToken(res.accessToken);
        await refreshDriveFolders(res.accessToken);
      }
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Logowanie Google Drive nie powiodło się.');
    } finally {
      setDriveLoading(false);
    }
  }, [refreshDriveFolders]);

  const handleDriveSignOut = useCallback(async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveToken(null);
    setDriveFolders({});
    setDriveError(null);
  }, []);

  const runApiProbe = useCallback(async (endpointPath: string) => {
    setApiSelectedPath(endpointPath);
    setApiLoading(true);
    const t0 = performance.now();
    try {
      const res = await fetch(endpointPath, { cache: 'no-cache' });
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      setApiResult({
        status: res.status,
        durationMs: Math.round(performance.now() - t0),
        body: formatted.slice(0, 6000),
      });
    } catch (err) {
      setApiResult({
        status: 0,
        durationMs: Math.round(performance.now() - t0),
        body: err instanceof Error ? err.message : 'Błąd połączenia z API',
      });
    } finally {
      setApiLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadGitHub(false);
    void loadAssetsAudit();
    const unsub = initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
        void refreshDriveFolders(token);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
      },
    );
    return () => unsub();
  }, [open, loadGitHub, loadAssetsAudit, refreshDriveFolders]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const filteredRepos =
    githubData?.repositories.filter((r) => laneFilter === 'all' || r.agentLane === laneFilter) ?? [];

  const budgetPct = auditData
    ? Math.min(100, Math.round((auditData.publicAssetsBytes / auditData.deployBudgetBytes) * 100))
    : 0;

  return (
    <div
      data-testid="connector-studio-modal"
      role="dialog"
      aria-label="Konektory GitHub, Google Drive i Pipeline 3D"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#06080b]/92 p-3 sm:p-6 pointer-events-auto"
    >
      <div className="w-full max-w-5xl max-h-[90dvh] flex flex-col rounded-xl border border-[#2d3642] bg-[#0e1217] text-[#edf0f2] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#242c37] bg-[#0b0e13]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#c6a66b]">
              <GitBranch className="w-3.5 h-3.5 shrink-0" />
              <span>GitHub Pipeline · 15 Repozytoriów · Google Drive Sync</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#edf0f2] mt-0.5 truncate">
              Studio Konektorów i Grafiki 3D
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadGitHub(true);
                void loadAssetsAudit();
                if (driveToken) void refreshDriveFolders(driveToken);
              }}
              disabled={githubLoading || auditLoading || driveLoading}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#2b3440] bg-[#141920] hover:bg-[#1b222c] text-xs font-semibold text-[#d5dce2] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#c6a66b]" />
              Odśwież
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij Studio Konektorów"
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#bd453e] hover:bg-[#cf4e46] text-xs font-bold text-[#edf0f2] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <X className="w-4 h-4" />
              Zamknij
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-[#242c37] bg-[#11161d]">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#090c10] border border-[#242c37]">
            <button
              type="button"
              onClick={() => setTab('repos')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                tab === 'repos'
                  ? 'bg-[#bd453e] text-[#edf0f2]'
                  : 'text-[#9ca6b1] hover:text-[#edf0f2]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              Repozytoria GitHub (15)
            </button>
            <button
              type="button"
              onClick={() => setTab('drive')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                tab === 'drive'
                  ? 'bg-[#bd453e] text-[#edf0f2]'
                  : 'text-[#9ca6b1] hover:text-[#edf0f2]'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              Google Drive (2)
            </button>
            <button
              type="button"
              onClick={() => setTab('assets')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                tab === 'assets'
                  ? 'bg-[#bd453e] text-[#edf0f2]'
                  : 'text-[#9ca6b1] hover:text-[#edf0f2]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Audyt 3D i Manifesty
            </button>
            <button
              type="button"
              onClick={() => setTab('api')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                tab === 'api'
                  ? 'bg-[#bd453e] text-[#edf0f2]'
                  : 'text-[#9ca6b1] hover:text-[#edf0f2]'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Tester API
            </button>
          </div>

          {githubData && (
            <div className="text-xs font-mono-tabular text-[#9ca6b1]">
              Połączono live: <span className="text-[#c6a66b] font-semibold">{githubData.liveCount}/{githubData.totalConnected}</span>
              <span aria-hidden="true"> · </span>
              <span>Źródło: {githubData.source}</span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scroll-modal-y p-5 space-y-5">
          {tab === 'repos' && (
            <>
              {/* 4 Multi-Agent Lanes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {CONNECTOR_AGENT_LANES.map((lane) => {
                  const active = laneFilter === lane.id;
                  return (
                    <button
                      key={lane.id}
                      type="button"
                      onClick={() => setLaneFilter(active ? 'all' : lane.id)}
                      className={`text-left rounded-lg border p-3.5 transition cursor-pointer ${
                        active
                          ? 'border-[#c6a66b] bg-[#191f28]'
                          : 'border-[#252e3a] bg-[#12171e] hover:border-[#3c4858]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#edf0f2]">
                        <span className="truncate">{lane.title}</span>
                        <Cpu className="w-3.5 h-3.5 text-[#c6a66b] shrink-0" />
                      </div>
                      <p className="mt-1 text-[11px] text-[#9ca6b1] leading-snug">{lane.subtitle}</p>
                      <p className="mt-2 pt-2 border-t border-[#232b35] text-[11px] text-[#d5dce2] leading-snug">
                        {lane.appliedInGame}
                      </p>
                    </button>
                  );
                })}
              </div>

              {githubError && (
                <div className="rounded-lg border border-[#bd453e] bg-[#bd453e]/15 px-4 py-3 text-xs text-[#f8cbc8]">
                  {githubError}
                </div>
              )}

              {githubLoading && !githubData && (
                <div className="py-10 text-center text-sm text-[#9ca6b1]">
                  Synchronizacja połączonych repozytoriów GitHub…
                </div>
              )}

              {githubData && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredRepos.map((repo) => (
                    <div
                      key={repo.id}
                      className="rounded-lg border border-[#252e3a] bg-[#12171e] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <a
                            href={repo.repoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-display text-sm font-bold text-[#edf0f2] hover:text-[#c6a66b] inline-flex items-center gap-1.5 truncate"
                          >
                            <span>{repo.fullName}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#8398a8]" />
                          </a>
                          <span className="font-mono-tabular text-[11px] text-[#9ca6b1] shrink-0">
                            {repo.language || 'Tooling'} · {repo.defaultBranch}
                          </span>
                        </div>

                        <div className="text-xs font-semibold text-[#c6a66b]">{repo.roleTitle}</div>
                        <p className="text-xs text-[#aeb7c1] leading-relaxed">{repo.gameIntegration}</p>
                      </div>

                      <div className="pt-2.5 border-t border-[#232b35] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#8b98a6]">
                        <span>
                          {repo.stars !== null ? `★ ${repo.stars.toLocaleString('pl-PL')}` : 'Tryb offline'}
                          {repo.license ? ` · ${repo.license}` : ''}
                        </span>
                        <span>Aktualizacja: {formatDatePl(repo.pushedAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'drive' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#252e3a] bg-[#12171e] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#edf0f2]">
                    Integracja Google Drive (tylko do odczytu)
                  </div>
                  <p className="text-xs text-[#9ca6b1]">
                    {driveUser
                      ? `Połączono jako ${driveUser.displayName || driveUser.email || 'użytkownik Google'}`
                      : 'Połącz konto Google, aby przeglądać foldery 3D bezpośrednio z Google Drive.'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!driveToken ? (
                    <button
                      type="button"
                      onClick={() => void handleDriveSignIn()}
                      disabled={driveLoading}
                      className="gsi-material-button inline-flex items-center justify-center h-[40px] px-3 rounded-[4px] border border-[#747775] bg-white hover:bg-[#f8f9fa] text-[#1f1f1f] text-[14px] font-medium tracking-[0.25px] cursor-pointer disabled:opacity-60 transition"
                    >
                      <span className="flex items-center gap-2.5">
                        <svg
                          version="1.1"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 48 48"
                          className="w-[18px] h-[18px] block shrink-0"
                          aria-hidden="true"
                        >
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                        </svg>
                        <span>Sign in with Google</span>
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDriveSignOut()}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#2b3440] bg-[#141920] hover:bg-[#1b222c] text-xs font-semibold text-[#d5dce2] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 text-[#bd453e]" />
                      Wyloguj Google Drive
                    </button>
                  )}
                </div>
              </div>

              {driveError && (
                <div className="rounded-lg border border-[#bd453e] bg-[#bd453e]/15 px-4 py-3 text-xs text-[#f8cbc8]">
                  {driveError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {DRIVE_ASSET_FOLDERS.map((folder) => {
                  const files = driveFolders[folder.id] || [];
                  return (
                    <div
                      key={folder.id}
                      className="rounded-lg border border-[#252e3a] bg-[#12171e] overflow-hidden flex flex-col"
                    >
                      <div className="px-4 py-3 border-b border-[#232b35] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#edf0f2] truncate">{folder.label}</div>
                          <div className="text-[11px] font-mono-tabular text-[#8b98a6] truncate">
                            {folder.targetDir}
                          </div>
                        </div>
                        <a
                          href={`https://drive.google.com/drive/folders/${folder.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#c6a66b] hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          Drive
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <div className="divide-y divide-[#202731] max-h-[280px] overflow-y-auto scroll-modal-y">
                        {!driveToken ? (
                          <div className="p-4 text-xs text-[#9ca6b1]">
                            Zaloguj się powyżej, aby wczytać bieżącą zawartość folderu Google Drive.
                          </div>
                        ) : driveLoading && files.length === 0 ? (
                          <div className="p-4 text-xs text-[#9ca6b1]">Pobieranie listy plików…</div>
                        ) : files.length === 0 ? (
                          <div className="p-4 text-xs text-[#9ca6b1]">Brak plików lub brak uprawnień do folderu.</div>
                        ) : (
                          files.map((file) => (
                            <div
                              key={file.id}
                              className="px-4 py-2 flex items-center justify-between gap-2 text-xs font-mono-tabular"
                            >
                              <span className="text-[#d5dce2] truncate">{file.name}</span>
                              <span className="text-[#9ca6b1] shrink-0">{formatDriveFileSize(file.size)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'assets' && (
            <div className="space-y-4">
              {auditError && (
                <div className="rounded-lg border border-[#bd453e] bg-[#bd453e]/15 px-4 py-3 text-xs text-[#f8cbc8]">
                  {auditError}
                </div>
              )}

              {auditData && (
                <>
                  <div className="rounded-lg border border-[#252e3a] bg-[#12171e] p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#edf0f2] inline-flex items-center gap-1.5">
                        <Database className="w-4 h-4 text-[#c6a66b]" />
                        Budżet paczki assetów 3D (public/assets)
                      </span>
                      <span className="font-mono-tabular text-[#c6a66b] font-semibold">
                        {formatBytesMb(auditData.publicAssetsBytes)} / {formatBytesMb(auditData.deployBudgetBytes)} ({budgetPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-[#090c10] overflow-hidden">
                      <div
                        className="h-full bg-[#bd453e]"
                        style={{ width: `${Math.max(2, budgetPct)}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-[#9ca6b1] font-mono-tabular">
                      Plików w public/assets: {auditData.totalFiles} · Ostatnia kontrola: {formatDatePl(auditData.checkedAt)}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {auditData.manifests.map((m) => (
                      <div key={m.id} className="rounded-lg border border-[#252e3a] bg-[#12171e] p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#edf0f2]">
                          <span>{m.label}</span>
                          {m.exists ? (
                            <Check className="w-4 h-4 text-[#34d399]" />
                          ) : (
                            <X className="w-4 h-4 text-[#bd453e]" />
                          )}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#8398a8] truncate">{m.path}</div>
                        <div className="text-xs text-[#c6a66b] pt-1">{m.summary}</div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-[#252e3a] bg-[#12171e] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[#252e3a] text-xs font-bold text-[#edf0f2]">
                      Zweryfikowane modele 3D w paczce gry ({auditData.models3d.length})
                    </div>
                    <div className="divide-y divide-[#202731]">
                      {auditData.models3d.map((f) => (
                        <div
                          key={f.relPath}
                          className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular"
                        >
                          <span className="text-[#d5dce2] truncate">{f.relPath}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[#9ca6b1]">{formatBytesMb(f.sizeBytes)}</span>
                            <span className={f.validBinaryHeader ? 'text-[#34d399]' : 'text-[#c6a66b]'}>
                              {f.validBinaryHeader === true
                                ? 'GLB OK'
                                : f.validBinaryHeader === false
                                  ? 'USZKODZONY'
                                  : f.ext.toUpperCase()}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'api' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {API_PROBE_TARGETS.map((ep) => {
                  const active = apiSelectedPath === ep.path;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => void runApiProbe(ep.path)}
                      className={`text-left rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                        active
                          ? 'border-[#c6a66b] bg-[#191f28]'
                          : 'border-[#252e3a] bg-[#12171e] hover:border-[#3c4858]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono-tabular text-xs font-bold text-[#edf0f2] truncate">
                          <span className="text-[#34d399] mr-2">{ep.method}</span>
                          {ep.path}
                        </div>
                        <div className="text-[11px] text-[#9ca6b1] truncate mt-0.5">{ep.label}</div>
                      </div>
                      <Play className="w-3.5 h-3.5 text-[#c6a66b] shrink-0" />
                    </button>
                  );
                })}
              </div>

              <div className="rounded-lg border border-[#252e3a] bg-[#090c10] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono-tabular">
                  <span className="text-[#9ca6b1]">Endpoint: {apiSelectedPath}</span>
                  {apiResult && (
                    <span className={apiResult.status >= 200 && apiResult.status < 300 ? 'text-[#34d399]' : 'text-[#bd453e]'}>
                      HTTP {apiResult.status} · {apiResult.durationMs} ms
                    </span>
                  )}
                </div>
                <pre className="text-[11px] font-mono-tabular text-[#d5dce2] overflow-x-auto max-h-[320px] leading-relaxed">
                  {apiLoading
                    ? 'Wykonywanie zapytania…'
                    : apiResult
                      ? apiResult.body
                      : 'Wybierz endpoint powyżej, aby przetestować połączenie z serwerem.'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
