export type ConnectorAgentLaneId =
  | 'asset-extraction'
  | 'graphics-3d'
  | 'design-ui'
  | 'cloud-api-ops';

export interface ConnectorAgentLane {
  id: ConnectorAgentLaneId;
  title: string;
  subtitle: string;
  appliedInGame: string;
}

export interface ConnectedGitHubRepoSpec {
  id: string;
  owner: string;
  repo: string;
  fullName: string;
  repoUrl: string;
  agentLane: ConnectorAgentLaneId;
  roleTitle: string;
  gameIntegration: string;
  workflowCommand: string;
}

export interface GitHubRepoTelemetry extends ConnectedGitHubRepoSpec {
  syncStatus: 'live' | 'cached' | 'offline-fallback';
  stars: number | null;
  forks: number | null;
  language: string | null;
  defaultBranch: string;
  pushedAt: string | null;
  license: string | null;
  description: string;
}

export interface GitHubConnectorsResponse {
  syncedAt: string;
  source: 'github-rest-v3' | 'cache' | 'mixed';
  totalConnected: number;
  liveCount: number;
  lanes: ConnectorAgentLane[];
  repositories: GitHubRepoTelemetry[];
}

export interface AssetManifestSummary {
  id: string;
  label: string;
  path: string;
  exists: boolean;
  enabledCount: number;
  summary: string;
}

export interface AuditedAssetFile {
  relPath: string;
  ext: string;
  sizeBytes: number;
  validBinaryHeader: boolean | null;
}

export interface AssetsAuditResponse {
  checkedAt: string;
  publicAssetsBytes: number;
  deployBudgetBytes: number;
  manifests: AssetManifestSummary[];
  models3d: AuditedAssetFile[];
  totalFiles: number;
}

export const CONNECTOR_AGENT_LANES: ConnectorAgentLane[] = [
  {
    id: 'asset-extraction',
    title: 'Agent Ekstrakcji Assetów',
    subtitle: 'Dekodowanie Unity, APK i tekstur PBR do katalogów gry',
    appliedInGame:
      'Walidacja nagłówków binarnych GLB/FBX i manifestów pojazdów, roślinności oraz modeli postaci bez błędów 404.',
  },
  {
    id: 'graphics-3d',
    title: 'Agent Grafiki 3D i Shaderów',
    subtitle: 'Pipeline PBR, post-processing, cienie CSM i woda/teren',
    appliedInGame:
      'LumaSharpen 5-tap w post-processingu, wielowarstwowa woda Przemszy/Dziećkowic, wyostrzony relief skał i studio 3D.',
  },
  {
    id: 'design-ui',
    title: 'Agent Designu Wektorowego i UI/UX',
    subtitle: 'UI/UX Pro Max, czyste SVG, kontrast WCAG i ergonomia HUD',
    appliedInGame:
      'Zero-dependency biblioteka ikon wektorowych, brak backdrop-blur nad WebGL i czytelna typografia tabular-nums.',
  },
  {
    id: 'cloud-api-ops',
    title: 'Agent Chmury, API i Automatyzacji',
    subtitle: 'Konektory REST/WS, audyt endpointów i gotowość wdrożeniowa',
    appliedInGame:
      'Żywa synchronizacja konektorów GitHub, tester endpointów API w stylu Hoppscotch oraz kontrola limitu 256 MB.',
  },
];

export const CONNECTED_GITHUB_REPOS: ConnectedGitHubRepoSpec[] = [
  {
    id: 'unitypy',
    owner: 'K0lb3',
    repo: 'UnityPy',
    fullName: 'K0lb3/UnityPy',
    repoUrl: 'https://github.com/K0lb3/UnityPy',
    agentLane: 'asset-extraction',
    roleTitle: 'Ekstrakcja zasobów Unity (.assets / Bundle)',
    gameIntegration: 'Pipeline przygotowania siatek i tekstur do formatów GLB i manifestów w public/assets.',
    workflowCommand: 'python -m UnityPy -o public/assets/vehicles',
  },
  {
    id: 'assetstudio',
    owner: 'Perfare',
    repo: 'AssetStudio',
    fullName: 'Perfare/AssetStudio',
    repoUrl: 'https://github.com/Perfare/AssetStudio',
    agentLane: 'asset-extraction',
    roleTitle: 'Podgląd i eksport modeli 3D oraz FBX/GLB',
    gameIntegration: 'Standaryzacja orientacji +Z, skali w metrach i map PBR dla pojazdów oraz postaci.',
    workflowCommand: 'AssetStudioCLI extract --type Mesh,Texture2D',
  },
  {
    id: 'apktool',
    owner: 'iBotPeaches',
    repo: 'Apktool',
    fullName: 'iBotPeaches/Apktool',
    repoUrl: 'https://github.com/iBotPeaches/Apktool',
    agentLane: 'asset-extraction',
    roleTitle: 'Dekompilacja paczek APK i zasobów mobilnych',
    gameIntegration: 'Kontrola tekstur, audio i manifestów paczek przed importem do gry przeglądarkowej.',
    workflowCommand: 'apktool d package.apk -o extracted/',
  },
  {
    id: 'bepinex',
    owner: 'BepInEx',
    repo: 'BepInEx',
    fullName: 'BepInEx/BepInEx',
    repoUrl: 'https://github.com/BepInEx/BepInEx',
    agentLane: 'asset-extraction',
    roleTitle: 'Hooki runtime i diagnostyka sceny Unity',
    gameIntegration: 'Wzorzec separacji warstw (warstwy kolizji i masek balistycznych vs warstwa wizualna).',
    workflowCommand: 'BepInEx runtime layer-mask inspector',
  },
  {
    id: 'blender',
    owner: 'blender',
    repo: 'blender',
    fullName: 'blender/blender',
    repoUrl: 'https://github.com/blender/blender',
    agentLane: 'graphics-3d',
    roleTitle: 'Modelowanie PBR, wypalanie normalnych i eksport glTF/GLB',
    gameIntegration: 'Kalibracja materiałów PBR (roughness/metalness), cieniowania CSM oraz proporcji pojazdów i zbroi Mark VII.',
    workflowCommand: 'blender --background --python export_chelmek_glb.py',
  },
  {
    id: 'godot',
    owner: 'godotengine',
    repo: 'godot',
    fullName: 'godotengine/godot',
    repoUrl: 'https://github.com/godotengine/godot',
    agentLane: 'graphics-3d',
    roleTitle: 'Techniki renderera Forward+, mgły i shaderów wody',
    gameIntegration: 'Inspiracja dla ulepszonego shadera wody Przemszy, kaskad cieni i atmosferycznej głębi.',
    workflowCommand: 'World3D atmosphere + water Fresnel pass',
  },
  {
    id: 'skillspector',
    owner: 'NVIDIA',
    repo: 'skillspector',
    fullName: 'NVIDIA/skillspector',
    repoUrl: 'https://github.com/NVIDIA/skillspector',
    agentLane: 'graphics-3d',
    roleTitle: 'Analiza wydajności GPU i jakości pipeline’u renderowania',
    gameIntegration: 'LumaSharpen 5-tap w pojedynczym przebiegu post-processingu oraz automatyczne wykrywanie WebGL programowego.',
    workflowCommand: 'GPU pass audit + LumaSharpen single-pass',
  },
  {
    id: 'inkscape',
    owner: 'inkscape',
    repo: 'inkscape',
    fullName: 'inkscape/inkscape',
    repoUrl: 'https://github.com/inkscape/inkscape',
    agentLane: 'design-ui',
    roleTitle: 'Wektorowa grafika SVG, ikony broni i symbolika HUD',
    gameIntegration: 'Zoptymalizowana biblioteka ikon SVG w LucideIcons.tsx oraz wektorowe sylwetki arsenału bez ciężkich paczek.',
    workflowCommand: 'inkscape --export-plain-svg icons/',
  },
  {
    id: 'penpot',
    owner: 'penpot',
    repo: 'penpot',
    fullName: 'penpot/penpot',
    repoUrl: 'https://github.com/penpot/penpot',
    agentLane: 'design-ui',
    roleTitle: 'System komponentów UI, siatka i tokeny interfejsu',
    gameIntegration: 'Jednolite panele neo-noir, precyzyjne siatki i kontrast typografii Outfit / Plus Jakarta Sans / JetBrains Mono.',
    workflowCommand: 'Penpot design-tokens -> Tailwind v4 CSS',
  },
  {
    id: 'ui-ux-pro-max-skill',
    owner: 'nextlevelbuilder',
    repo: 'ui-ux-pro-max-skill',
    fullName: 'nextlevelbuilder/ui-ux-pro-max-skill',
    repoUrl: 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill',
    agentLane: 'design-ui',
    roleTitle: 'Reguły UX Pro Max dla scen 3D i gier przeglądarkowych',
    gameIntegration: 'Usunięcie backdrop-blur znad aktywnego canvasu WebGL, czyste kontrolki dotykowe i modal Studio Konektorów.',
    workflowCommand: 'uiux-pro-max --stack react-three --no-llm',
  },
  {
    id: 'nextjs',
    owner: 'vercel',
    repo: 'next.js',
    fullName: 'vercel/next.js',
    repoUrl: 'https://github.com/vercel/next.js',
    agentLane: 'cloud-api-ops',
    roleTitle: 'Architektura hybrydowa SPA/API i optymalizacja paczki',
    gameIntegration: 'Wydzielone lekkie moduły runtime i ścisła separacja serwera Express/Vite od klienta React 19.',
    workflowCommand: 'npm run build && npm run lint',
  },
  {
    id: 'hoppscotch',
    owner: 'hoppscotch',
    repo: 'hoppscotch',
    fullName: 'hoppscotch/hoppscotch',
    repoUrl: 'https://github.com/hoppscotch/hoppscotch',
    agentLane: 'cloud-api-ops',
    roleTitle: 'Diagnostyka i testowanie endpointów REST/WebSocket',
    gameIntegration: 'Wbudowany tester endpointów (/api/health, /api/online, /api/connectors/*) w panelu Studio Konektorów.',
    workflowCommand: 'GET /api/health /api/connectors/github',
  },
  {
    id: 'supabase',
    owner: 'supabase',
    repo: 'supabase',
    fullName: 'supabase/supabase',
    repoUrl: 'https://github.com/supabase/supabase',
    agentLane: 'cloud-api-ops',
    roleTitle: 'Wzorce autoryzacji Bearer, RLS i synchronizacji stanu',
    gameIntegration: 'Bezpieczne sesje tokenowe HMAC-SHA256, limity zapytań i reguły Firestore obok lokalnego magazynu kont.',
    workflowCommand: 'Bearer HMAC + firestore.rules audit',
  },
  {
    id: 'coolify',
    owner: 'coollabsio',
    repo: 'coolify',
    fullName: 'coollabsio/coolify',
    repoUrl: 'https://github.com/coollabsio/coolify',
    agentLane: 'cloud-api-ops',
    roleTitle: 'Budżet wdrożenia kontenera i kontrola rozmiaru paczki',
    gameIntegration: 'Audyt wagi zasobów public/assets w odniesieniu do limitu publikacji 256 MB.',
    workflowCommand: 'GET /api/connectors/assets-audit',
  },
  {
    id: 'openhands',
    owner: 'OpenHands',
    repo: 'OpenHands',
    fullName: 'OpenHands/OpenHands',
    repoUrl: 'https://github.com/OpenHands/OpenHands',
    agentLane: 'cloud-api-ops',
    roleTitle: 'Orkiestracja wielu wyspecjalizowanych agentów roboczych',
    gameIntegration: 'Podział zadań na 4 strumienie agentów (Ekstrakcja, Grafika 3D, Design UI/UX, Chmura/API).',
    workflowCommand: 'Multi-Agent 4-lane pipeline orchestration',
  },
];
