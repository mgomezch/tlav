import { generateEndlessLevel } from './generator';
import { LEVELS } from './levels';
import { DEFAULT_TUNING } from './tuning';
import type {
  AntiVirusState,
  BulletEntity,
  GameEvents,
  GameMode,
  GameStatus,
  GameTuning,
  InfectionPulse,
  InputState,
  LevelSpec,
  MachineNode,
  ParticleEntity,
  ShockwaveEntity,
  VirusEntity,
  VirusKind,
} from './types';

const JUMP_SPEED = 58.0;
const BULLET_SPEED = 11.2;
const BULLET_RADIUS = 0.44;
const CORE_HIT_RADIUS = 2.2;
const MAX_VIRUSES_PER_NODE = 24;
const MELTDOWN_DURATION = 6.0;
const BEST_WAVE_STORAGE_KEY = 'tlav.endless.bestWave.v1';

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function normalizeAngleDiff(diff: number): number {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function loadBestWave(): number {
  try {
    const raw = window.localStorage.getItem(BEST_WAVE_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestWave(wave: number): void {
  try {
    window.localStorage.setItem(BEST_WAVE_STORAGE_KEY, String(wave));
  } catch {
    // Ignore storage errors
  }
}

export class GameEngine {
  public mode: GameMode = 'campaign';
  public status: GameStatus = 'title';
  public levelIndex = 0;
  public endlessWave = 1;
  public bestEndlessWave = loadBestWave();
  public level: LevelSpec = LEVELS[0];
  public tuning: GameTuning = { ...DEFAULT_TUNING };
  public nodes: MachineNode[] = [];
  public edges: [number, number][] = [];
  public viruses: VirusEntity[] = [];
  public bullets: BulletEntity[] = [];
  public pulses: InfectionPulse[] = [];
  public particles: ParticleEntity[] = [];
  public shockwaves: ShockwaveEntity[] = [];
  public av!: AntiVirusState;

  public score = 0;
  public virusesDestroyed = 0;
  public nodesCuredCount = 0;
  public elapsedSeconds = 0;
  public meltdownTimer = 0;
  public readonly meltdownDuration = MELTDOWN_DURATION;

  private nextEntityId = 1;
  private worldTime = 0;
  private events: GameEvents;

  constructor(events: GameEvents = {}, initialTuning?: GameTuning) {
    this.events = events;
    if (initialTuning) {
      this.tuning = { ...initialTuning };
    }
    this.loadLevel(0, 'title');
  }

  public setTuning(next: GameTuning): void {
    this.tuning = { ...next };
    const orbCap = this.tuning.orbSpawnInterval / this.level.spawnRateMultiplier;
    const cubeCap = this.tuning.cubeSpawnInterval / this.level.spawnRateMultiplier;
    for (const node of this.nodes) {
      node.orbSpawnTimer = Math.min(node.orbSpawnTimer, orbCap);
      node.cubeSpawnTimer = Math.min(node.cubeSpawnTimer, cubeCap);
    }
    for (const v of this.viruses) {
      const base = v.kind === 'orb' ? this.tuning.orbSpeed : this.tuning.cubeSpeed;
      v.speed = base * this.level.virusSpeedMultiplier * randRange(0.9, 1.1);
    }
  }

  public loadLevelSpec(spec: LevelSpec, nextStatus: GameStatus = 'playing'): void {
    this.level = spec;
    this.status = nextStatus;

    this.viruses = [];
    this.bullets = [];
    this.pulses = [];
    this.particles = [];
    this.shockwaves = [];
    this.elapsedSeconds = 0;
    this.meltdownTimer = 0;

    this.edges = this.level.edges.map(([a, b]) => [a, b]);
    const adj = new Map<number, number[]>();
    for (const n of this.level.nodes) {
      adj.set(n.id, []);
    }
    for (const [a, b] of this.edges) {
      adj.get(a)?.push(b);
      adj.get(b)?.push(a);
    }

    const orbBase = this.tuning.orbSpawnInterval / this.level.spawnRateMultiplier;
    const cubeBase = this.tuning.cubeSpawnInterval / this.level.spawnRateMultiplier;

    this.nodes = this.level.nodes.map((nodeSpec, idx) => ({
      id: nodeSpec.id,
      baseX: nodeSpec.x,
      baseY: nodeSpec.y,
      x: nodeSpec.x,
      y: nodeSpec.y,
      wobblePhase: idx * 1.7,
      radius: nodeSpec.radius,
      maxInfection: nodeSpec.maxInfection,
      infection: Math.round(nodeSpec.maxInfection * nodeSpec.initialInfection),
      connections: adj.get(nodeSpec.id) ?? [],
      orbSpawnTimer: randRange(0.4, orbBase),
      cubeSpawnTimer: randRange(0.7, cubeBase),
      hitFlash: 0,
      cureFlash: 0,
      infectFlash: 0,
    }));

    const startNode = this.getNode(this.level.startNodeId) ?? this.nodes[0];
    const startAngle = -Math.PI * 0.5;
    this.av = {
      state: 'orbiting',
      nodeId: startNode.id,
      targetNodeId: null,
      suggestedJumpNodeId: null,
      angle: startAngle,
      x: startNode.x + Math.cos(startAngle) * startNode.radius,
      y: startNode.y + Math.sin(startAngle) * startNode.radius,
      jumpFromX: 0,
      jumpFromY: 0,
      jumpProgress: 0,
      fireCooldown: 0,
      trail: [],
    };
    this.updateSuggestedJumpNode();
    this.recomputeCuredCount();
  }

  public loadLevel(index: number, nextStatus: GameStatus = 'playing'): void {
    const safeIdx = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.mode = 'campaign';
    this.levelIndex = safeIdx;
    if (nextStatus === 'playing' && safeIdx === 0) {
      this.score = 0;
      this.virusesDestroyed = 0;
    }
    this.loadLevelSpec(LEVELS[safeIdx], nextStatus);
  }

  public previewEndlessWave(wave: number): void {
    const safeWave = Math.max(1, Math.floor(wave));
    this.mode = 'endless';
    this.endlessWave = safeWave;
    this.loadLevelSpec(generateEndlessLevel(safeWave), 'title');
  }

  public startNewGame(levelIndex = this.levelIndex): void {
    this.score = 0;
    this.virusesDestroyed = 0;
    this.loadLevel(levelIndex, 'playing');
  }

  public startEndlessGame(startWave = this.endlessWave, reuseCurrentPreview = false): void {
    const safeWave = Math.max(1, Math.floor(startWave));
    this.mode = 'endless';
    this.endlessWave = safeWave;
    this.score = 0;
    this.virusesDestroyed = 0;
    if (reuseCurrentPreview && this.level.id >= 10000) {
      this.loadLevelSpec(this.level, 'playing');
    } else {
      this.loadLevelSpec(generateEndlessLevel(safeWave), 'playing');
    }
  }

  public restartLevel(): void {
    if (this.mode === 'endless') {
      // Retry the exact same graph layout for this endless wave
      this.loadLevelSpec(this.level, 'playing');
    } else {
      this.loadLevel(this.levelIndex, 'playing');
    }
  }

  public nextLevel(): void {
    if (this.mode === 'endless') {
      this.endlessWave += 1;
      this.loadLevelSpec(generateEndlessLevel(this.endlessWave), 'playing');
    } else {
      const nextIdx = (this.levelIndex + 1) % LEVELS.length;
      this.loadLevel(nextIdx, 'playing');
    }
  }

  public togglePause(): void {
    if (this.status === 'playing') {
      this.status = 'paused';
    } else if (this.status === 'paused') {
      this.status = 'playing';
    }
  }

  public getNode(id: number): MachineNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  public getCurrentNode(): MachineNode {
    return this.getNode(this.av.nodeId) ?? this.nodes[0];
  }

  public getHealthyNodeCount(): number {
    return this.nodes.filter((n) => n.infection <= 0).length;
  }

  public requestJump(explicitTargetId?: number): boolean {
    if (this.status !== 'playing' || this.av.state !== 'orbiting') {
      return false;
    }

    const current = this.getCurrentNode();
    if (current.connections.length === 0) return false;

    let targetId: number | null = null;
    if (explicitTargetId !== undefined) {
      if (current.connections.includes(explicitTargetId)) {
        targetId = explicitTargetId;
      } else {
        return false;
      }
    } else {
      targetId = this.av.suggestedJumpNodeId;
    }

    if (targetId === null) return false;

    this.av.state = 'jumping';
    this.av.targetNodeId = targetId;
    this.av.jumpFromX = this.av.x;
    this.av.jumpFromY = this.av.y;
    this.av.jumpProgress = 0;
    this.av.trail = [];
    this.events.onJump?.();
    return true;
  }

  public update(rawDt: number, input: InputState): void {
    const dt = Math.min(rawDt, 0.05);
    if (dt <= 0) return;

    if (this.status === 'paused') return;

    this.worldTime += dt;

    for (const node of this.nodes) {
      const wobbleScale = Math.min(0.65, node.radius * 0.032);
      node.x = node.baseX + Math.sin(this.worldTime * 0.9 + node.wobblePhase) * wobbleScale;
      node.y = node.baseY + Math.cos(this.worldTime * 0.75 + node.wobblePhase) * wobbleScale;
      node.hitFlash = Math.max(0, node.hitFlash - dt * 5.0);
      node.cureFlash = Math.max(0, node.cureFlash - dt * 1.4);
      node.infectFlash = Math.max(0, node.infectFlash - dt * 2.0);
    }

    if (this.status === 'title') {
      this.updateAttractMode(dt);
      this.updateParticlesAndShockwaves(dt);
      return;
    }

    if (this.status !== 'playing') {
      this.updateParticlesAndShockwaves(dt);
      return;
    }

    this.elapsedSeconds += dt;

    this.updateAntiVirus(dt, input);
    this.updateBullets(dt);
    this.updateNodesAndViruses(dt);
    this.updatePulses(dt);
    this.updateParticlesAndShockwaves(dt);
    this.recomputeCuredCount();
    this.checkWinLose(dt);
  }

  private updateAttractMode(dt: number): void {
    const node = this.getCurrentNode();
    this.av.angle += (this.tuning.orbitSpeed * 0.42 * dt) / node.radius;
    this.av.x = node.x + Math.cos(this.av.angle) * node.radius;
    this.av.y = node.y + Math.sin(this.av.angle) * node.radius;
    this.updateSuggestedJumpNode();

    for (const n of this.nodes) {
      if (n.infection > 0) {
        n.orbSpawnTimer -= dt;
        if (n.orbSpawnTimer <= 0) {
          n.orbSpawnTimer = randRange(1.5, 2.5);
          this.spawnVirusOnNode(n, Math.random() < 0.5 ? 'orb' : 'cube');
        }
      }
    }
    for (const v of this.viruses) {
      const host = this.getNode(v.nodeId);
      if (!host) {
        v.alive = false;
        continue;
      }
      this.advanceVirus(v, dt);
      if (v.localX * v.localX + v.localY * v.localY >= host.radius * host.radius) {
        v.alive = false;
      }
    }
    this.viruses = this.viruses.filter((v) => v.alive);
  }

  private updateAntiVirus(dt: number, input: InputState): void {
    const av = this.av;
    av.fireCooldown = Math.max(0, av.fireCooldown - dt);

    for (const pt of av.trail) {
      pt.alpha -= dt * 3.8;
    }
    av.trail = av.trail.filter((pt) => pt.alpha > 0.02);

    if (av.state === 'orbiting') {
      const node = this.getCurrentNode();
      const maxAngularStep = (this.tuning.orbitSpeed * dt) / node.radius;

      if (input.orbitLeft !== input.orbitRight) {
        if (input.orbitLeft) av.angle += maxAngularStep;
        if (input.orbitRight) av.angle -= maxAngularStep;
      } else if (input.pointerActive && input.pointerAngle !== null) {
        const diff = normalizeAngleDiff(input.pointerAngle - av.angle);
        if (Math.abs(diff) <= maxAngularStep) {
          av.angle = input.pointerAngle;
        } else {
          av.angle += Math.sign(diff) * maxAngularStep;
        }
      }

      av.x = node.x + Math.cos(av.angle) * node.radius;
      av.y = node.y + Math.sin(av.angle) * node.radius;

      this.updateSuggestedJumpNode();

      const wantsShoot = input.shoot || input.autoFire || input.pointerActive;
      if (wantsShoot && av.fireCooldown <= 0) {
        this.fireBullet(node);
        av.fireCooldown = 1 / Math.max(1, this.tuning.fireRate);
      }
    } else if (av.state === 'jumping') {
      const target = av.targetNodeId !== null ? this.getNode(av.targetNodeId) : undefined;
      if (!target) {
        av.state = 'orbiting';
        av.targetNodeId = null;
        return;
      }

      const dxToTarget = target.x - av.x;
      const dyToTarget = target.y - av.y;
      const distToCenter = Math.hypot(dxToTarget, dyToTarget);

      if (distToCenter <= target.radius + 0.35) {
        av.angle = Math.atan2(av.y - target.y, av.x - target.x);
        av.nodeId = target.id;
        av.targetNodeId = null;
        av.state = 'orbiting';
        av.x = target.x + Math.cos(av.angle) * target.radius;
        av.y = target.y + Math.sin(av.angle) * target.radius;
        this.updateSuggestedJumpNode();
        this.spawnBurst(av.x, av.y, 0.2, 1.0, 0.35, 10, 8.0);
      } else {
        const step = Math.min(JUMP_SPEED * dt, distToCenter - target.radius + 0.1);
        av.x += (dxToTarget / distToCenter) * step;
        av.y += (dyToTarget / distToCenter) * step;
        av.trail.push({ x: av.x, y: av.y, alpha: 0.9 });
      }
    }
  }

  private updateSuggestedJumpNode(): void {
    const current = this.getCurrentNode();
    let bestId: number | null = null;
    let bestScore = Infinity;

    for (const neighborId of current.connections) {
      const neighbor = this.getNode(neighborId);
      if (!neighbor) continue;
      const dist = Math.hypot(neighbor.x - this.av.x, neighbor.y - this.av.y) - neighbor.radius;
      if (dist < bestScore) {
        bestScore = dist;
        bestId = neighbor.id;
      }
    }
    this.av.suggestedJumpNodeId = bestId;
  }

  private fireBullet(node: MachineNode): void {
    const localX = this.av.x - node.x;
    const localY = this.av.y - node.y;
    const dist = Math.hypot(localX, localY) || 1;
    const velX = (-localX / dist) * BULLET_SPEED;
    const velY = (-localY / dist) * BULLET_SPEED;

    this.bullets.push({
      id: this.nextEntityId++,
      nodeId: node.id,
      localX,
      localY,
      velX,
      velY,
      radius: BULLET_RADIUS,
      alive: true,
    });
    this.events.onShoot?.();
  }

  private updateBullets(dt: number): void {
    const bulletDamage = 1000 / Math.max(1, this.tuning.shotsToCleanse);

    for (const bullet of this.bullets) {
      if (!bullet.alive) continue;
      const host = this.getNode(bullet.nodeId);
      if (!host) {
        bullet.alive = false;
        continue;
      }

      bullet.localX += bullet.velX * dt;
      bullet.localY += bullet.velY * dt;

      for (const virus of this.viruses) {
        if (!virus.alive || virus.nodeId !== bullet.nodeId) continue;
        const dx = bullet.localX - virus.localX;
        const dy = bullet.localY - virus.localY;
        const hitDist = bullet.radius + virus.size * 1.25;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          virus.alive = false;
          bullet.alive = false;
          this.virusesDestroyed++;
          this.score += virus.kind === 'cube' ? 150 : 100;

          const wx = host.x + virus.localX;
          const wy = host.y + virus.localY;
          if (virus.kind === 'orb') {
            this.spawnBurst(wx, wy, 1.0, 0.15, 1.0, 14, 11.0);
          } else {
            this.spawnBurst(wx, wy, 0.1, 1.0, 1.0, 14, 11.0);
          }
          this.events.onVirusKill?.(virus.kind);
          break;
        }
      }

      if (!bullet.alive) continue;

      const dist2 = bullet.localX * bullet.localX + bullet.localY * bullet.localY;
      if (dist2 <= CORE_HIT_RADIUS * CORE_HIT_RADIUS) {
        bullet.alive = false;
        const wasInfected = host.infection > 0;
        if (wasInfected) {
          host.infection = Math.max(0, host.infection - bulletDamage);
          host.hitFlash = 1.0;
          this.score += 10;
          this.spawnBurst(
            host.x + bullet.localX * 0.4,
            host.y + bullet.localY * 0.4,
            0.25,
            1.0,
            0.35,
            5,
            7.0,
          );

          if (host.infection === 0) {
            host.cureFlash = 1.0;
            this.score += 1000;
            this.shockwaves.push({
              x: host.x,
              y: host.y,
              radius: 2.0,
              maxRadius: host.radius * 1.25,
              life: 0.75,
              maxLife: 0.75,
              r: 0.15,
              g: 1.0,
              b: 0.35,
            });
            this.spawnBurst(host.x, host.y, 0.15, 1.0, 0.35, 36, 18.0);

            for (const v of this.viruses) {
              if (v.nodeId === host.id && v.alive) {
                v.alive = false;
                this.spawnBurst(host.x + v.localX, host.y + v.localY, 0.2, 1.0, 0.5, 8, 9.0);
              }
            }
            this.events.onNodeCured?.(host.id);
          } else {
            this.events.onNodeHit?.();
          }
        }
      }
    }

    this.bullets = this.bullets.filter((b) => b.alive);
  }

  private updateNodesAndViruses(dt: number): void {
    const virusCounts = new Map<number, number>();
    for (const v of this.viruses) {
      if (v.alive) {
        virusCounts.set(v.nodeId, (virusCounts.get(v.nodeId) ?? 0) + 1);
      }
    }

    const orbInterval = this.tuning.orbSpawnInterval / this.level.spawnRateMultiplier;
    const cubeInterval = this.tuning.cubeSpawnInterval / this.level.spawnRateMultiplier;

    for (const node of this.nodes) {
      if (node.infection <= 0) continue;

      const infectionRatio = node.infection / node.maxInfection;
      const rateBoost = 0.78 + infectionRatio * 0.37;
      let count = virusCounts.get(node.id) ?? 0;

      node.orbSpawnTimer -= dt * rateBoost;
      if (node.orbSpawnTimer <= 0) {
        node.orbSpawnTimer = orbInterval * randRange(0.82, 1.18);
        if (count < MAX_VIRUSES_PER_NODE) {
          this.spawnVirusOnNode(node, 'orb');
          count++;
        }
      }

      node.cubeSpawnTimer -= dt * rateBoost;
      if (node.cubeSpawnTimer <= 0) {
        node.cubeSpawnTimer = cubeInterval * randRange(0.82, 1.18);
        if (count < MAX_VIRUSES_PER_NODE) {
          this.spawnVirusOnNode(node, 'cube');
          count++;
        }
      }
    }

    for (const virus of this.viruses) {
      if (!virus.alive) continue;
      const host = this.getNode(virus.nodeId);
      if (!host) {
        virus.alive = false;
        continue;
      }

      this.advanceVirus(virus, dt);

      const dist2 = virus.localX * virus.localX + virus.localY * virus.localY;
      if (dist2 >= host.radius * host.radius) {
        virus.alive = false;
        const wx = host.x + virus.localX;
        const wy = host.y + virus.localY;
        if (virus.kind === 'orb') {
          this.spawnBurst(wx, wy, 1.0, 0.2, 0.85, 8, 7.0);
        } else {
          this.spawnBurst(wx, wy, 0.1, 0.9, 1.0, 8, 7.0);
        }
        this.spreadInfectionFrom(host, virus.kind);
      }
    }

    this.viruses = this.viruses.filter((v) => v.alive);
  }

  private spawnVirusOnNode(node: MachineNode, kind: VirusKind): void {
    const theta = Math.random() * Math.PI * 2;
    const baseSpeed =
      (kind === 'orb' ? this.tuning.orbSpeed : this.tuning.cubeSpeed) *
      this.level.virusSpeedMultiplier *
      randRange(0.9, 1.1);

    this.viruses.push({
      id: this.nextEntityId++,
      nodeId: node.id,
      kind,
      localX: Math.cos(theta) * 1.4,
      localY: Math.sin(theta) * 1.4,
      dirX: Math.cos(theta),
      dirY: Math.sin(theta),
      speed: baseSpeed,
      age: 0,
      wavePhase: Math.random() * Math.PI * 2,
      waveFreq: randRange(2.8, 4.4),
      waveAmp: randRange(1.6, 2.6),
      size: kind === 'orb' ? 0.56 : 0.44,
      alive: true,
    });
  }

  private advanceVirus(virus: VirusEntity, dt: number): void {
    virus.age += dt;
    if (virus.kind === 'orb') {
      virus.localX += virus.dirX * virus.speed * dt;
      virus.localY += virus.dirY * virus.speed * dt;
    } else {
      const perpX = -virus.dirY;
      const perpY = virus.dirX;
      const sway = Math.sin(virus.age * virus.waveFreq + virus.wavePhase) * virus.waveAmp;
      virus.localX += (virus.dirX * virus.speed + perpX * sway) * dt;
      virus.localY += (virus.dirY * virus.speed + perpY * sway) * dt;
    }
  }

  private spreadInfectionFrom(host: MachineNode, kind: VirusKind): void {
    if (host.connections.length === 0) return;

    if (Math.random() > this.tuning.spreadChance) return;

    const candidates = host.connections
      .map((id) => this.getNode(id))
      .filter((n): n is MachineNode => Boolean(n && n.infection < n.maxInfection));

    if (candidates.length === 0) return;

    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const kindWeight = kind === 'orb' ? 1.0 : 0.8;
    const amount = Math.round(target.maxInfection * this.tuning.spreadAmount * kindWeight);

    this.pulses.push({
      id: this.nextEntityId++,
      fromNodeId: host.id,
      toNodeId: target.id,
      progress: 0,
      speed: 1.05,
      amount: Math.max(15, amount),
      kind,
    });
  }

  private updatePulses(dt: number): void {
    const remaining: InfectionPulse[] = [];
    for (const pulse of this.pulses) {
      pulse.progress += pulse.speed * dt;
      if (pulse.progress >= 1) {
        const target = this.getNode(pulse.toNodeId);
        if (target) {
          const wasHealthy = target.infection <= 0;
          target.infection = Math.min(target.maxInfection, target.infection + pulse.amount);
          target.infectFlash = 1.0;
          this.spawnBurst(target.x, target.y, 1.0, 0.25, 0.15, 10, 9.0);
          if (wasHealthy) {
            this.shockwaves.push({
              x: target.x,
              y: target.y,
              radius: 1.8,
              maxRadius: target.radius * 0.9,
              life: 0.55,
              maxLife: 0.55,
              r: 1.0,
              g: 0.15,
              b: 0.25,
            });
            this.events.onNodeInfected?.(target.id);
          }
        }
      } else {
        remaining.push(pulse);
      }
    }
    this.pulses = remaining;
  }

  private spawnBurst(
    x: number,
    y: number,
    r: number,
    g: number,
    b: number,
    count: number,
    speed: number,
  ): void {
    const budget = Math.max(0, 320 - this.particles.length);
    const n = Math.min(count, budget);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = randRange(0.25, 1.0) * speed;
      const life = randRange(0.25, 0.65);
      this.particles.push({
        x,
        y,
        z: randRange(-0.4, 0.4),
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: randRange(-3.0, 4.5),
        life,
        maxLife: life,
        size: randRange(0.22, 0.52),
        r,
        g,
        b,
      });
    }
  }

  private updateParticlesAndShockwaves(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.vz *= 0.95;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const sw of this.shockwaves) {
      sw.life -= dt;
      const t = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.radius = 1.8 + (sw.maxRadius - 1.8) * (1 - (1 - t) * (1 - t));
    }
    this.shockwaves = this.shockwaves.filter((sw) => sw.life > 0);
  }

  private recomputeCuredCount(): void {
    this.nodesCuredCount = this.nodes.filter((n) => n.infection <= 0).length;
  }

  private checkWinLose(dt: number): void {
    const allHealthy = this.nodes.every((n) => n.infection <= 0);
    if (allHealthy && this.pulses.length === 0) {
      this.status = 'victory';
      this.score += 2500;
      if (this.mode === 'endless' && this.endlessWave > this.bestEndlessWave) {
        this.bestEndlessWave = this.endlessWave;
        saveBestWave(this.bestEndlessWave);
      }
      this.events.onVictory?.();
      return;
    }

    const allCritical = this.nodes.every((n) => n.infection >= n.maxInfection * 0.99);
    if (allCritical) {
      this.meltdownTimer += dt;
      if (this.meltdownTimer >= MELTDOWN_DURATION) {
        this.status = 'gameover';
        this.events.onGameOver?.();
      }
    } else {
      this.meltdownTimer = Math.max(0, this.meltdownTimer - dt * 2.5);
    }
  }
}
