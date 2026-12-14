import * as THREE from 'three';
import { createChelmekBike, createChelmekCar, createCitizenFactory, type CitizenFactory, type CitizenRig } from './chelmekModels';
import { getVehicleSlotsByRoles } from './chelmekVehicleAssets';
import type { EntityTextureSet } from './chelmekTextures';
import { isStaticHost } from './chelmekAssetUrl';
import type { MultiplayerHudState, RemotePlayerMarker, WeaponId } from './chelmekTypes';

interface NetPlayerState {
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

interface RemotePeer {
  id: string;
  nick: string;
  color: string;
  target: NetPlayerState;
  curX: number;
  curY: number;
  curZ: number;
  curYaw: number;
  walkPhase: number;
  lastUpdateAt: number;
  group: THREE.Group;
  rig: CitizenRig;
  carMesh: THREE.Group;
  bikeMesh: THREE.Group;
  badge: THREE.Sprite;
}

export interface LocalNetSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  vehKind: -1 | 0 | 1 | 2 | 3;
  vehName: string;
  weaponId: WeaponId;
  armed: boolean;
  wantedLevel: number;
}

export interface MultiplayerOptions {
  textures: EntityTextureSet;
  isSoftwareGl: boolean;
  authToken?: string;
  accountNick?: string;
  deferConnect?: boolean;
  onRemoteEvent?: (evt: { id: string; nick: string; kind: string; x: number; y: number; z: number }) => void;
  onPeerToast?: (title: string, body: string) => void;
  onAuthError?: (msg: string) => void;
}

const GLOBAL_OPEN_ROOM = 'chelmek-main';

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function makeNameBadge(nick: string, color: string): THREE.Sprite {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = 'rgba(11, 16, 22, 0.84)';
  ctx.beginPath();
  const rx = 14;
  const ry = 12;
  const rw = 228;
  const rh = 40;
  const rr = 18;
  ctx.moveTo(rx + rr, ry);
  ctx.lineTo(rx + rw - rr, ry);
  ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rr);
  ctx.lineTo(rx + rw, ry + rh - rr);
  ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rr, ry + rh);
  ctx.lineTo(rx + rr, ry + rh);
  ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rr);
  ctx.lineTo(rx, ry + rr);
  ctx.quadraticCurveTo(rx, ry, rx + rr, ry);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(nick.slice(0, 18), 128, 33);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.1, 0.52, 1);
  sprite.position.set(0, 2.35, 0);
  return sprite;
}

export class ChelmekMultiplayer {
  readonly group = new THREE.Group();
  private opts: MultiplayerOptions;
  private citizenFactory: CitizenFactory;
  private peers = new Map<string, RemotePeer>();
  private ws: WebSocket | null = null;
  private disposed = false;
  private authFailed = false;
  private connected = false;
  private connecting = false;
  private selfId: string | null = null;
  private room = GLOBAL_OPEN_ROOM;
  private nick: string;
  private authToken: string;
  private reconnectDelayMs = 1200;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private sendAccum = 0;

  constructor(opts: MultiplayerOptions) {
    this.opts = opts;
    this.authToken = opts.authToken || '';
    this.nick = (opts.accountNick || 'Gracz').trim().slice(0, 18) || 'Gracz';
    this.citizenFactory = createCitizenFactory(opts.textures, false);
    if (this.authToken && !opts.deferConnect) {
      this.connect();
    }
  }

  connect(): void {
    if (this.disposed || this.authFailed || !this.authToken || typeof window === 'undefined' || isStaticHost()) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.connecting = true;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'auth', token: this.authToken }));
      };

      ws.onmessage = (ev) => {
        if (this.disposed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        this.handleMessage(msg);
      };

      ws.onerror = () => {
        // Handled cleanly in onclose; no noisy uncaught errors
      };

      ws.onclose = () => {
        this.connected = false;
        this.connecting = false;
        if (this.heartbeatTimer !== null) {
          window.clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        this.ws = null;
        if (!this.disposed && !this.authFailed) {
          this.scheduleReconnect();
        }
      };
    } catch {
      this.connected = false;
      this.connecting = false;
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.authFailed || !this.authToken || this.reconnectTimer !== null) return;
    const wait = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(15000, Math.round(this.reconnectDelayMs * 1.6));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, wait);
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = msg.type;

    if (type === 'auth_error') {
      const code = typeof msg.code === 'string' ? msg.code : '';
      const errText = typeof msg.message === 'string' ? msg.message : 'Sesja konta wygasła.';
      if (code === 'auth_timeout' || errText.includes('Przekroczono czas')) {
        this.connected = false;
        this.connecting = false;
        try {
          this.ws?.close();
        } catch {
          // ignore
        }
        return;
      }
      this.authFailed = true;
      this.connected = false;
      this.connecting = false;
      this.opts.onAuthError?.(errText);
      return;
    }

    if (type === 'welcome') {
      this.selfId = typeof msg.id === 'string' ? msg.id : null;
      this.room = GLOBAL_OPEN_ROOM;
      if (typeof msg.nick === 'string' && msg.nick.trim()) {
        this.nick = msg.nick.trim();
      }
      this.connected = true;
      this.connecting = false;
      this.reconnectDelayMs = 1200;
      if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 12000);
      this.clearPeers();
      const players = Array.isArray(msg.players) ? msg.players : [];
      for (const p of players) {
        this.upsertPeer(p as Record<string, unknown>);
      }
      return;
    }

    if (type === 'player_join') {
      const p = msg.player as Record<string, unknown> | undefined;
      if (p) {
        const peer = this.upsertPeer(p);
        if (peer) {
          this.opts.onPeerToast?.('Multiplayer', `${peer.nick} dołączył do Gminy Chełmek`);
        }
      }
      return;
    }

    if (type === 'player_leave') {
      const id = typeof msg.id === 'string' ? msg.id : '';
      this.removePeer(id);
      return;
    }

    if (type === 'player_meta') {
      const id = typeof msg.id === 'string' ? msg.id : '';
      const peer = this.peers.get(id);
      if (peer && typeof msg.nick === 'string') {
        peer.nick = msg.nick;
        this.refreshPeerBadge(peer);
      }
      return;
    }

    if (type === 'snapshot') {
      const players = Array.isArray(msg.players) ? msg.players : [];
      const seen = new Set<string>();
      for (const raw of players) {
        const rec = raw as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id : '';
        if (!id || id === this.selfId) continue;
        seen.add(id);
        this.upsertPeer(rec);
      }
      for (const id of this.peers.keys()) {
        if (!seen.has(id)) this.removePeer(id);
      }
      return;
    }

    if (type === 'event') {
      const id = typeof msg.id === 'string' ? msg.id : '';
      if (id && id !== this.selfId) {
        this.opts.onRemoteEvent?.({
          id,
          nick: typeof msg.nick === 'string' ? msg.nick : 'Gracz',
          kind: typeof msg.kind === 'string' ? msg.kind : 'action',
          x: typeof msg.x === 'number' ? msg.x : 0,
          y: typeof msg.y === 'number' ? msg.y : 248,
          z: typeof msg.z === 'number' ? msg.z : 0,
        });
      }
    }
  }

  private refreshPeerBadge(peer: RemotePeer): void {
    peer.group.remove(peer.badge);
    peer.badge.material.map?.dispose();
    peer.badge.material.dispose();
    peer.badge = makeNameBadge(peer.nick, peer.color);
    peer.group.add(peer.badge);
  }

  private upsertPeer(raw: Record<string, unknown>): RemotePeer | null {
    const id = typeof raw.id === 'string' ? raw.id : '';
    if (!id || id === this.selfId) return null;
    const nick = typeof raw.nick === 'string' ? raw.nick : id;
    const color = typeof raw.color === 'string' ? raw.color : '#38bdf8';
    const sRaw = (raw.state as Partial<NetPlayerState>) || {};
    const target: NetPlayerState = {
      x: typeof sRaw.x === 'number' ? sRaw.x : 0,
      y: typeof sRaw.y === 'number' ? sRaw.y : 248,
      z: typeof sRaw.z === 'number' ? sRaw.z : 0,
      yaw: typeof sRaw.yaw === 'number' ? sRaw.yaw : 0,
      speed: typeof sRaw.speed === 'number' ? sRaw.speed : 0,
      anim: sRaw.anim || 'idle',
      vehKind: sRaw.vehKind === 0 || sRaw.vehKind === 1 || sRaw.vehKind === 2 ? sRaw.vehKind : -1,
      vehName: typeof sRaw.vehName === 'string' ? sRaw.vehName : 'pieszo',
      weaponId: typeof sRaw.weaponId === 'number' ? sRaw.weaponId : 0,
      armed: Boolean(sRaw.armed),
      wantedLevel: typeof sRaw.wantedLevel === 'number' ? sRaw.wantedLevel : 0,
    };

    const existing = this.peers.get(id);
    if (existing) {
      if (existing.nick !== nick) {
        existing.nick = nick;
        this.refreshPeerBadge(existing);
      }
      existing.target = target;
      existing.lastUpdateAt = performance.now();
      return existing;
    }

    const seed = Math.abs(id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7));
    const group = new THREE.Group();
    const rig = this.citizenFactory.create(seed);
    const peerCarSlot = getVehicleSlotsByRoles(['starter', 'sport', 'civilian'])[0];
    const carMesh = createChelmekCar(color, '#111827', peerCarSlot?.style || 'sport', false, this.opts.textures, this.opts.isSoftwareGl, peerCarSlot?.id);
    carMesh.visible = false;
    const bikeMesh = createChelmekBike(color, this.opts.textures);
    bikeMesh.visible = false;
    const badge = makeNameBadge(nick, color);

    group.add(rig.g, carMesh, bikeMesh, badge);
    group.position.set(target.x, target.y, target.z);
    this.group.add(group);

    const peer: RemotePeer = {
      id,
      nick,
      color,
      target,
      curX: target.x,
      curY: target.y,
      curZ: target.z,
      curYaw: target.yaw,
      walkPhase: 0,
      lastUpdateAt: performance.now(),
      group,
      rig,
      carMesh,
      bikeMesh,
      badge,
    };
    this.peers.set(id, peer);
    return peer;
  }

  private removePeer(id: string): void {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.group.remove(peer.group);
    peer.badge.material.map?.dispose();
    peer.badge.material.dispose();
    this.peers.delete(id);
  }

  private clearPeers(): void {
    for (const id of Array.from(this.peers.keys())) {
      this.removePeer(id);
    }
  }

  setAuth(token: string, nick: string): void {
    this.authToken = token;
    this.nick = nick.trim().slice(0, 18) || this.nick;
    this.authFailed = false;
    this.room = GLOBAL_OPEN_ROOM;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.clearPeers();
    if (this.authToken) {
      this.connect();
    }
  }

  setNick(_nextNick: string): void {
    // Authoritative nick is tied to the authenticated server account
  }

  setRoom(_nextRoom: string): void {
    this.room = GLOBAL_OPEN_ROOM;
  }

  sendEvent(kind: 'shot' | 'explosion' | 'wanted', x: number, y: number, z: number, wantedLevel = 0): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'event', kind, x, y, z, wantedLevel }));
  }

  step(dt: number, time: number, local: LocalNetSnapshot): void {
    // 1. Send throttled local player state (~18 Hz)
    this.sendAccum += dt;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.sendAccum >= 0.055) {
      this.sendAccum = 0;
      const spd = Math.abs(local.speed);
      const anim: NetPlayerState['anim'] =
        local.vehKind === 0 || local.vehKind === 2
          ? 'drive'
          : local.vehKind === 1
            ? 'bike'
            : spd > 4.2
              ? 'run'
              : spd > 0.25
                ? 'walk'
                : 'idle';
      this.ws.send(
        JSON.stringify({
          type: 'state',
          x: Number(local.x.toFixed(2)),
          y: Number(local.y.toFixed(2)),
          z: Number(local.z.toFixed(2)),
          yaw: Number(local.yaw.toFixed(3)),
          speed: Number(local.speed.toFixed(2)),
          anim,
          vehKind: local.vehKind,
          vehName: local.vehName,
          weaponId: local.weaponId,
          armed: local.armed,
          wantedLevel: local.wantedLevel,
        }),
      );
    }

    // 2. Smoothly interpolate remote peers
    const lerpK = Math.min(1, dt * 11);
    for (const peer of this.peers.values()) {
      const t = peer.target;
      const dx = t.x - peer.curX;
      const dz = t.z - peer.curZ;
      if (dx * dx + dz * dz > 2500) {
        peer.curX = t.x;
        peer.curY = t.y;
        peer.curZ = t.z;
        peer.curYaw = t.yaw;
      } else {
        peer.curX += dx * lerpK;
        peer.curY += (t.y - peer.curY) * lerpK;
        peer.curZ += dz * lerpK;
        peer.curYaw = wrapAngle(peer.curYaw + wrapAngle(t.yaw - peer.curYaw) * lerpK);
      }

      peer.group.position.set(peer.curX, peer.curY, peer.curZ);

      const inCar = t.vehKind === 0;
      const onBike = t.vehKind === 1;
      const inHeli = t.vehKind === 2;
      peer.carMesh.visible = inCar;
      peer.bikeMesh.visible = onBike;
      peer.rig.g.visible = !inCar && !inHeli;

      if (inCar || inHeli) {
        peer.carMesh.rotation.y = peer.curYaw;
        peer.badge.position.y = inHeli ? 3.1 : 2.45;
      } else if (onBike) {
        peer.bikeMesh.rotation.y = peer.curYaw;
        peer.rig.g.position.set(0, 0.12, 0);
        peer.rig.g.rotation.y = peer.curYaw;
        peer.badge.position.y = 2.4;
      } else {
        peer.rig.g.position.set(0, 0, 0);
        peer.rig.g.rotation.y = peer.curYaw;
        const spd = Math.abs(t.speed);
        const moveMix = Math.min(1, spd / 3.2);
        peer.walkPhase += dt * Math.max(0, spd) * 2.4;
        peer.rig.pose(peer.walkPhase, moveMix, 0, 0, time);
        peer.badge.position.y = 2.28;
      }
    }
  }

  getHudState(): MultiplayerHudState {
    const remotePlayers: RemotePlayerMarker[] = [];
    for (const p of this.peers.values()) {
      remotePlayers.push({
        id: p.id,
        nick: p.nick,
        color: p.color,
        x: p.curX,
        z: p.curZ,
        yaw: p.curYaw,
        inVehicle: p.target.vehKind >= 0,
        wantedLevel: p.target.wantedLevel,
      });
    }
    return {
      connected: this.connected,
      connecting: this.connecting,
      selfId: this.selfId,
      nick: this.nick,
      room: this.room,
      playersOnline: (this.connected ? 1 : 0) + remotePlayers.length,
      remotePlayers,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.clearPeers();
    this.citizenFactory.dispose();
  }
}
