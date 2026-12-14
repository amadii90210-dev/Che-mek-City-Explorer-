/**
 * Resolves a public/ static asset path respecting Vite's configured `BASE_URL`
 * (e.g. `/` in local/Cloud Run dev and `/Che-mek-City-Explorer-/` on GitHub Pages).
 */
export function resolvePublicAssetUrl(assetPath: string): string {
  if (
    /^(?:https?:)?\/\//i.test(assetPath) ||
    assetPath.startsWith('data:') ||
    assetPath.startsWith('blob:')
  ) {
    return assetPath;
  }
  const clean = assetPath.replace(/^\/+/, '');
  const rawBase =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}${clean}`;
}

export function isStaticHost(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('github.io') ||
      window.location.protocol === 'file:')
  );
}
