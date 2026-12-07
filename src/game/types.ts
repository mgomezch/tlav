export type GameStatus = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type GameMode = 'campaign' | 'endless';

export type CameraMode = 'overhead' | 'follow' | 'focus' | 'chase';

export type VirusKind = 'orb' | 'cube';

export interface GameTuning {
  orbSpawnInterval: number; // seconds between magenta orb spawns per infected node
  cubeSpawnInterval: number; // seconds between cyan cube spawns per infected node
  orbSpeed: number; // world units/sec for magenta orb viruses
  cubeSpeed: number; // world units/sec for cyan weaving cube viruses
  shotsToCleanse: number; // bullets needed to cure a standard 1000-HP node
  fireRate: number; // antivirus shots per second
  orbitSpeed: number; // linear speed along orbit rings
  spreadChance: number; // 0..1 chance an escaped virus spreads to a neighbor
  spreadAmount: number; // 0.02..0.30 fraction of target maxInfection added per pulse
}

export interface NodeSpec {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxInfection: number;
  initialInfection: number; // 0..1 fraction of maxInfection
}

export interface LevelSpec {
  id: number;
  name: string;
  shortLabel: string;
  subtitle: string;
  nodes: NodeSpec[];
  edges: [number, number][];
  startNodeId: number;
  spawnRateMultiplier: number;
  virusSpeedMultiplier: number;
}

export interface MachineNode {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  wobblePhase: number;
  radius: number;
  maxInfection: number;
  infection: number; // 0 = healthy, maxInfection = 100% infected
  connections: number[];
  orbSpawnTimer: number;
  cubeSpawnTimer: number;
  hitFlash: number; // 0..1
  cureFlash: number; // 0..1
  infectFlash: number; // 0..1
}

export interface VirusEntity {
  id: number;
  nodeId: number;
  kind: VirusKind;
  // Local coordinates relative to host machine center
  localX: number;
  localY: number;
  // Radial unit direction
  dirX: number;
  dirY: number;
  speed: number;
  age: number;
  wavePhase: number;
  waveFreq: number;
  waveAmp: number;
  size: number;
  alive: boolean;
}

export interface BulletEntity {
  id: number;
  nodeId: number;
  localX: number;
  localY: number;
  velX: number;
  velY: number;
  radius: number;
  alive: boolean;
}

export interface InfectionPulse {
  id: number;
  fromNodeId: number;
  toNodeId: number;
  progress: number; // 0..1
  speed: number;
  amount: number;
  kind: VirusKind;
}

export interface ParticleEntity {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

export interface ShockwaveEntity {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
}

export interface AntiVirusState {
  state: 'orbiting' | 'jumping';
  nodeId: number;
  targetNodeId: number | null;
  suggestedJumpNodeId: number | null;
  angle: number;
  x: number;
  y: number;
  jumpFromX: number;
  jumpFromY: number;
  jumpProgress: number;
  fireCooldown: number;
  trail: Array<{ x: number; y: number; alpha: number }>;
}

export interface InputState {
  orbitLeft: boolean;
  orbitRight: boolean;
  shoot: boolean;
  autoFire: boolean;
  // Optional target world angle when user drags directly on the canvas
  pointerAngle: number | null;
  pointerActive: boolean;
}

export interface GameEvents {
  onShoot?: () => void;
  onVirusKill?: (kind: VirusKind) => void;
  onNodeHit?: () => void;
  onNodeCured?: (nodeId: number) => void;
  onNodeInfected?: (nodeId: number) => void;
  onJump?: () => void;
  onVictory?: () => void;
  onGameOver?: () => void;
}
