import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GameEngine } from './engine';
import type { CameraMode, MachineNode } from './types';

interface NodeVisual {
  group: THREE.Group;
  cube: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  wire: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  activeRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  targetRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  radius: number;
}

interface EdgeVisual {
  aId: number;
  bId: number;
  ribbon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  coreLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
}

const MAX_BULLETS = 400;
const MAX_VIRUSES = 256;
const MAX_PARTICLES = 360;
const MAX_PULSES = 64;
const MAX_TRAIL = 32;
const MAX_SHOCKWAVES = 16;

function infectionToColor(ratio: number, target: THREE.Color): THREE.Color {
  const t = Math.max(0, Math.min(1, ratio));
  // Bright neon green (0) -> electric yellow (0.5) -> vivid red (1)
  const r = Math.min(1, t * 2.0);
  const g = Math.min(1, (1.0 - t) * 2.0);
  const b = 0.04;
  return target.setRGB(r, g, b);
}

export class GameRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private skySphere: THREE.Mesh;
  private fallbackStars: THREE.Points;
  private worldGroup = new THREE.Group();

  private nodeVisuals = new Map<number, NodeVisual>();
  private edgeVisuals: EdgeVisual[] = [];

  // Antivirus ship visuals
  private shipGroup = new THREE.Group();
  private shipBody: THREE.Mesh;
  private shipNozzle: THREE.Mesh;
  private shipOrb: THREE.Mesh;
  private jumpGuideLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;

  // Instanced pools
  private bulletMesh: THREE.InstancedMesh;
  private orbVirusMesh: THREE.InstancedMesh;
  private cubeVirusMesh: THREE.InstancedMesh;
  private particleMesh: THREE.InstancedMesh;
  private pulseMesh: THREE.InstancedMesh;
  private trailMesh: THREE.InstancedMesh;
  private shockwaveMeshes: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];

  // Camera state
  public cameraMode: CameraMode = 'overhead';
  private zoomFactor = 1.0;
  private camPos = new THREE.Vector3(0, 0, 95);
  private camLook = new THREE.Vector3(0, 0, 0);
  private camUp = new THREE.Vector3(0, 1, 0);
  private desiredPos = new THREE.Vector3(0, 0, 95);
  private desiredLook = new THREE.Vector3(0, 0, 0);
  private desiredUp = new THREE.Vector3(0, 1, 0);
  private time = 0;
  private lastLevelId = -1;

  // Reusable scratch objects to keep render loop allocation-free
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private tmpColorA = new THREE.Color();
  private tmpColorB = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private zPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private hitPoint = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000004, 1);
    this.renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.add(this.worldGroup);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(52, w / Math.max(1, h), 0.5, 1600);
    this.camera.position.copy(this.camPos);

    // Post-processing bloom matching the iconic 2011 PASS_BLUR neon glow without whiteout
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.58, 0.36, 0.38);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Deep space starfield skybox using the original 2011 stars.png (optimized to stars.jpg)
    const skyGeo = new THREE.SphereGeometry(800, 48, 32);
    const skyMat = new THREE.MeshBasicMaterial({
      color: 0xc2c4cc,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skySphere = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skySphere);

    // Immediate procedural starfield fallback while stars.jpg loads
    this.fallbackStars = this.createFallbackStarfield();
    this.scene.add(this.fallbackStars);

    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      './assets/stars.jpg',
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        skyMat.map = texture;
        skyMat.needsUpdate = true;
        this.fallbackStars.visible = false;
      },
      undefined,
      () => {
        // Keep procedural starfield visible if image fails
      },
    );

    // Antivirus ship: green turret paddle + energy orb for jumping
    const bodyGeo = new THREE.BoxGeometry(1.05, 2.6, 0.95);
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x18ff38 });
    this.shipBody = new THREE.Mesh(bodyGeo, bodyMat);
    const bodyWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeo),
      new THREE.LineBasicMaterial({ color: 0xb8ffc4 }),
    );
    this.shipBody.add(bodyWire);

    const nozzleGeo = new THREE.ConeGeometry(0.45, 1.1, 6);
    nozzleGeo.rotateZ(Math.PI / 2);
    const nozzleMat = new THREE.MeshBasicMaterial({ color: 0x80ff95 });
    this.shipNozzle = new THREE.Mesh(nozzleGeo, nozzleMat);
    this.shipNozzle.position.set(-0.95, 0, 0);

    this.shipOrb = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x30ff55 }),
    );
    this.shipOrb.visible = false;

    this.shipGroup.add(this.shipBody, this.shipNozzle, this.shipOrb);
    this.worldGroup.add(this.shipGroup);

    // Jump guide line (subtle glowing arc/line to suggested jump node)
    const guideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const guideMat = new THREE.LineBasicMaterial({
      color: 0x38ff88,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.jumpGuideLine = new THREE.Line(guideGeo, guideMat);
    this.worldGroup.add(this.jumpGuideLine);

    // Instanced bullets (neon green orbs)
    this.bulletMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.44, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x22ff44 }),
      MAX_BULLETS,
    );
    this.bulletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletMesh.count = 0;
    this.bulletMesh.frustumCulled = false;
    this.worldGroup.add(this.bulletMesh);

    // Instanced magenta sphere viruses
    this.orbVirusMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.6, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xff22ff }),
      MAX_VIRUSES,
    );
    this.orbVirusMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbVirusMesh.count = 0;
    this.orbVirusMesh.frustumCulled = false;
    this.worldGroup.add(this.orbVirusMesh);

    // Instanced cyan cube viruses
    this.cubeVirusMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.88, 0.88, 0.88),
      new THREE.MeshBasicMaterial({ color: 0x18ffff }),
      MAX_VIRUSES,
    );
    this.cubeVirusMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cubeVirusMesh.count = 0;
    this.cubeVirusMesh.frustumCulled = false;
    this.worldGroup.add(this.cubeVirusMesh);

    // Instanced infection pulses traveling along links
    this.pulseMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.68, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      MAX_PULSES,
    );
    this.pulseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pulseMesh.count = 0;
    this.pulseMesh.frustumCulled = false;
    this.worldGroup.add(this.pulseMesh);

    // Instanced jump trail orbs
    this.trailMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.55, 10, 8),
      new THREE.MeshBasicMaterial({
        color: 0x35ff66,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      MAX_TRAIL,
    );
    this.trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trailMesh.count = 0;
    this.trailMesh.frustumCulled = false;
    this.worldGroup.add(this.trailMesh);

    // Instanced triangular spark particles (homage to original boom triangles)
    this.particleMesh = new THREE.InstancedMesh(
      new THREE.TetrahedronGeometry(0.55, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      MAX_PARTICLES,
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.worldGroup.add(this.particleMesh);

    // Shockwave rings pool
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const geo = new THREE.RingGeometry(0.92, 1.0, 64);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x22ff55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.worldGroup.add(mesh);
      this.shockwaveMeshes.push(mesh);
    }

    this.resize();
  }

  private createFallbackStarfield(): THREE.Points {
    const count = 1600;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 340 + Math.random() * 60;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xb8c8e8,
      size: 1.5,
      sizeAttenuation: true,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['overhead', 'follow', 'focus', 'chase'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    return this.cameraMode;
  }

  public getZoom(): number {
    return this.zoomFactor;
  }

  public setZoom(factor: number): number {
    this.zoomFactor = Math.max(0.4, Math.min(2.4, factor));
    return this.zoomFactor;
  }

  public zoomIn(): number {
    return this.setZoom(this.zoomFactor * 1.2);
  }

  public zoomOut(): number {
    return this.setZoom(this.zoomFactor / 1.2);
  }

  public resetZoom(): number {
    this.zoomFactor = 1.0;
    return this.zoomFactor;
  }

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  public screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.zPlane, this.hitPoint);
    if (!hit) return null;
    return { x: hit.x, y: hit.y };
  }

  private rebuildLevelMeshes(engine: GameEngine): void {
    // Clear existing node visuals
    for (const nv of this.nodeVisuals.values()) {
      this.worldGroup.remove(nv.group);
      nv.cube.geometry.dispose();
      nv.cube.material.dispose();
      nv.wire.geometry.dispose();
      nv.wire.material.dispose();
      nv.ring.geometry.dispose();
      nv.ring.material.dispose();
      nv.activeRing.geometry.dispose();
      nv.activeRing.material.dispose();
      nv.targetRing.geometry.dispose();
      nv.targetRing.material.dispose();
    }
    this.nodeVisuals.clear();

    for (const ev of this.edgeVisuals) {
      this.worldGroup.remove(ev.ribbon);
      this.worldGroup.remove(ev.coreLine);
      ev.ribbon.geometry.dispose();
      ev.ribbon.material.dispose();
      ev.coreLine.geometry.dispose();
      ev.coreLine.material.dispose();
    }
    this.edgeVisuals = [];

    // Build computer node visuals
    for (const node of engine.nodes) {
      const group = new THREE.Group();
      const cubeGeo = new THREE.BoxGeometry(3.4, 3.4, 3.4);
      const cubeMat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
      const cube = new THREE.Mesh(cubeGeo, cubeMat);

      const wireGeo = new THREE.EdgesGeometry(cubeGeo);
      const wireMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
      });
      const wire = new THREE.LineSegments(wireGeo, wireMat);
      cube.add(wire);
      group.add(cube);

      // Primary orbit ring (thin neon circle matching original PDK_Ogl::drawDisk)
      const ringGeo = new THREE.RingGeometry(node.radius - 0.17, node.radius, 96);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x00ff00,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      group.add(ring);

      // Subtle outer halo ring for the active node
      const activeGeo = new THREE.RingGeometry(node.radius + 0.25, node.radius + 0.55, 96);
      const activeMat = new THREE.MeshBasicMaterial({
        color: 0x44ff77,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const activeRing = new THREE.Mesh(activeGeo, activeMat);
      activeRing.visible = false;
      group.add(activeRing);

      // Suggested jump target ring highlight
      const targetGeo = new THREE.RingGeometry(node.radius + 0.35, node.radius + 0.85, 64);
      const targetMat = new THREE.MeshBasicMaterial({
        color: 0x44ffbb,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const targetRing = new THREE.Mesh(targetGeo, targetMat);
      targetRing.visible = false;
      group.add(targetRing);

      this.worldGroup.add(group);
      this.nodeVisuals.set(node.id, {
        group,
        cube,
        wire,
        ring,
        activeRing,
        targetRing,
        radius: node.radius,
      });
    }

    // Build glowing gradient network links
    for (const [aId, bId] of engine.edges) {
      const ribbonGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(6 * 3);
      const colors = new Float32Array(6 * 3);
      ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      ribbonGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const ribbonMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);

      const lineGeo = new THREE.BufferGeometry();
      const linePos = new Float32Array(2 * 3);
      const lineCol = new Float32Array(2 * 3);
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
      lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreLine = new THREE.Line(lineGeo, lineMat);

      this.worldGroup.add(ribbon, coreLine);
      this.edgeVisuals.push({ aId, bId, ribbon, coreLine });
    }

    this.lastLevelId = engine.level.id;
  }

  public render(engine: GameEngine, dt: number): void {
    this.time += Math.min(dt, 0.05);

    if (this.lastLevelId !== engine.level.id || this.nodeVisuals.size !== engine.nodes.length) {
      this.rebuildLevelMeshes(engine);
      // Snap camera on level change so there's no jarring swoop from old bounds
      this.computeDesiredCamera(engine);
      this.camPos.copy(this.desiredPos);
      this.camLook.copy(this.desiredLook);
      this.camUp.copy(this.desiredUp);
    }

    // Slowly drift the starfield skybox for cosmic depth
    this.skySphere.rotation.y = this.time * 0.008;
    this.skySphere.rotation.x = Math.sin(this.time * 0.005) * 0.05;

    this.updateNodesVisuals(engine);
    this.updateEdgesVisuals(engine);
    this.updateShipVisuals(engine);
    this.updateBulletsVisuals(engine);
    this.updateVirusesVisuals(engine);
    this.updatePulsesVisuals(engine);
    this.updateParticlesVisuals(engine);
    this.updateShockwavesVisuals(engine);
    this.updateCamera(engine, dt);

    this.composer.render();
  }

  private updateNodesVisuals(engine: GameEngine): void {
    for (const node of engine.nodes) {
      const nv = this.nodeVisuals.get(node.id);
      if (!nv) continue;

      nv.group.position.set(node.x, node.y, 0);

      const ratio = node.infection / node.maxInfection;
      infectionToColor(ratio, this.tmpColor);

      // Subtle saturated flash when hit, cured, or re-infected
      if (node.hitFlash > 0) {
        this.tmpColor.lerp(new THREE.Color(0.2, 1.0, 0.3), node.hitFlash * 0.25);
      }
      if (node.cureFlash > 0) {
        this.tmpColor.lerp(new THREE.Color(0.35, 1.0, 0.55), node.cureFlash * 0.45);
      }
      if (node.infectFlash > 0) {
        this.tmpColor.lerp(new THREE.Color(1.0, 0.1, 0.25), node.infectFlash * 0.45);
      }

      nv.cube.material.color.copy(this.tmpColor);
      nv.ring.material.color.copy(this.tmpColor);

      // Subtle 3D cube rotation + pulse scale
      const pulse = 1.0 + node.hitFlash * 0.09 + node.cureFlash * 0.22 + Math.sin(this.time * 2.5 + node.id) * 0.03 * ratio;
      nv.cube.scale.setScalar(pulse);
      nv.cube.rotation.x = Math.sin(this.time * 0.7 + node.wobblePhase) * 0.25;
      nv.cube.rotation.y = Math.cos(this.time * 0.6 + node.wobblePhase) * 0.25;
      nv.cube.rotation.z = this.time * (0.18 + ratio * 0.35);

      const isActive = engine.av.nodeId === node.id && engine.av.state === 'orbiting';
      nv.activeRing.visible = isActive;
      if (isActive) {
        nv.activeRing.material.opacity = 0.2 + 0.08 * Math.sin(this.time * 5.0);
      }

      const isJumpTarget =
        engine.status === 'playing' &&
        engine.av.state === 'orbiting' &&
        engine.av.suggestedJumpNodeId === node.id;
      nv.targetRing.visible = isJumpTarget;
      if (isJumpTarget) {
        const s = 1.0 + 0.025 * Math.sin(this.time * 7.0);
        nv.targetRing.scale.set(s, s, 1);
        nv.targetRing.material.opacity = 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(this.time * 7.0));
      }
    }
  }

  private updateEdgesVisuals(engine: GameEngine): void {
    const halfWidth = 0.42;

    for (const ev of this.edgeVisuals) {
      const a = engine.getNode(ev.aId);
      const b = engine.getNode(ev.bId);
      if (!a || !b) continue;

      infectionToColor(a.infection / a.maxInfection, this.tmpColorA);
      infectionToColor(b.infection / b.maxInfection, this.tmpColorB);

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * halfWidth;
      const ny = (dx / len) * halfWidth;

      const posAttr = ev.ribbon.geometry.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = ev.ribbon.geometry.getAttribute('color') as THREE.BufferAttribute;

      // Two triangles forming a glowing energy beam quad at z = -0.25
      const z = -0.25;
      posAttr.setXYZ(0, a.x + nx, a.y + ny, z);
      posAttr.setXYZ(1, a.x - nx, a.y - ny, z);
      posAttr.setXYZ(2, b.x + nx, b.y + ny, z);

      posAttr.setXYZ(3, b.x + nx, b.y + ny, z);
      posAttr.setXYZ(4, a.x - nx, a.y - ny, z);
      posAttr.setXYZ(5, b.x - nx, b.y - ny, z);
      posAttr.needsUpdate = true;

      colAttr.setXYZ(0, this.tmpColorA.r, this.tmpColorA.g, this.tmpColorA.b);
      colAttr.setXYZ(1, this.tmpColorA.r, this.tmpColorA.g, this.tmpColorA.b);
      colAttr.setXYZ(2, this.tmpColorB.r, this.tmpColorB.g, this.tmpColorB.b);

      colAttr.setXYZ(3, this.tmpColorB.r, this.tmpColorB.g, this.tmpColorB.b);
      colAttr.setXYZ(4, this.tmpColorA.r, this.tmpColorA.g, this.tmpColorA.b);
      colAttr.setXYZ(5, this.tmpColorB.r, this.tmpColorB.g, this.tmpColorB.b);
      colAttr.needsUpdate = true;

      const linePos = ev.coreLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const lineCol = ev.coreLine.geometry.getAttribute('color') as THREE.BufferAttribute;
      linePos.setXYZ(0, a.x, a.y, -0.15);
      linePos.setXYZ(1, b.x, b.y, -0.15);
      linePos.needsUpdate = true;

      lineCol.setXYZ(0, this.tmpColorA.r, this.tmpColorA.g, this.tmpColorA.b);
      lineCol.setXYZ(1, this.tmpColorB.r, this.tmpColorB.g, this.tmpColorB.b);
      lineCol.needsUpdate = true;
    }
  }

  private updateShipVisuals(engine: GameEngine): void {
    const av = engine.av;
    this.shipGroup.position.set(av.x, av.y, 0.35);

    if (av.state === 'orbiting') {
      this.shipBody.visible = true;
      this.shipNozzle.visible = true;
      this.shipOrb.visible = false;
      this.shipGroup.rotation.set(0, 0, av.angle);

      // Update subtle guide line to suggested jump neighbor
      const suggested =
        engine.status === 'playing' && av.suggestedJumpNodeId !== null
          ? engine.getNode(av.suggestedJumpNodeId)
          : undefined;
      if (suggested) {
        const dx = suggested.x - av.x;
        const dy = suggested.y - av.y;
        const dist = Math.hypot(dx, dy) || 1;
        const landX = suggested.x - (dx / dist) * suggested.radius;
        const landY = suggested.y - (dy / dist) * suggested.radius;
        const attr = this.jumpGuideLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        attr.setXYZ(0, av.x, av.y, 0.1);
        attr.setXYZ(1, landX, landY, 0.1);
        attr.needsUpdate = true;
        this.jumpGuideLine.visible = true;
      } else {
        this.jumpGuideLine.visible = false;
      }
    } else {
      this.shipBody.visible = false;
      this.shipNozzle.visible = false;
      this.shipOrb.visible = true;
      this.shipOrb.scale.setScalar(1.0 + 0.15 * Math.sin(this.time * 24));
      this.jumpGuideLine.visible = false;
    }

    // Jump trail
    const trailCount = Math.min(av.trail.length, MAX_TRAIL);
    this.trailMesh.count = trailCount;
    for (let i = 0; i < trailCount; i++) {
      const pt = av.trail[i];
      this.dummy.position.set(pt.x, pt.y, 0.25);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(Math.max(0.15, pt.alpha));
      this.dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
  }

  private updateBulletsVisuals(engine: GameEngine): void {
    let count = 0;
    for (const b of engine.bullets) {
      if (count >= MAX_BULLETS) break;
      const host = engine.getNode(b.nodeId);
      if (!host) continue;
      this.dummy.position.set(host.x + b.localX, host.y + b.localY, 0.22);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1.0);
      this.dummy.updateMatrix();
      this.bulletMesh.setMatrixAt(count++, this.dummy.matrix);
    }
    this.bulletMesh.count = count;
    this.bulletMesh.instanceMatrix.needsUpdate = true;
  }

  private updateVirusesVisuals(engine: GameEngine): void {
    let orbCount = 0;
    let cubeCount = 0;

    for (const v of engine.viruses) {
      const host = engine.getNode(v.nodeId);
      if (!host) continue;
      const wx = host.x + v.localX;
      const wy = host.y + v.localY;

      if (v.kind === 'orb' && orbCount < MAX_VIRUSES) {
        const pulse = 1.0 + 0.14 * Math.sin(v.age * 8.0 + v.wavePhase);
        this.dummy.position.set(wx, wy, 0.2);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(pulse);
        this.dummy.updateMatrix();
        this.orbVirusMesh.setMatrixAt(orbCount++, this.dummy.matrix);
      } else if (v.kind === 'cube' && cubeCount < MAX_VIRUSES) {
        this.dummy.position.set(wx, wy, 0.2);
        this.dummy.rotation.set(v.age * 2.8, v.age * 3.4, v.age * 1.9);
        this.dummy.scale.setScalar(1.0);
        this.dummy.updateMatrix();
        this.cubeVirusMesh.setMatrixAt(cubeCount++, this.dummy.matrix);
      }
    }

    this.orbVirusMesh.count = orbCount;
    this.orbVirusMesh.instanceMatrix.needsUpdate = true;
    this.cubeVirusMesh.count = cubeCount;
    this.cubeVirusMesh.instanceMatrix.needsUpdate = true;
  }

  private updatePulsesVisuals(engine: GameEngine): void {
    let count = 0;
    for (const pulse of engine.pulses) {
      if (count >= MAX_PULSES) break;
      const a = engine.getNode(pulse.fromNodeId);
      const b = engine.getNode(pulse.toNodeId);
      if (!a || !b) continue;

      const x = a.x + (b.x - a.x) * pulse.progress;
      const y = a.y + (b.y - a.y) * pulse.progress;
      const scale = 1.0 + 0.35 * Math.sin(pulse.progress * Math.PI);

      this.dummy.position.set(x, y, 0.35);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.pulseMesh.setMatrixAt(count, this.dummy.matrix);

      if (pulse.kind === 'orb') {
        this.tmpColor.setRGB(1.0, 0.18, 0.95);
      } else {
        this.tmpColor.setRGB(0.15, 0.95, 1.0);
      }
      this.pulseMesh.setColorAt(count, this.tmpColor);
      count++;
    }
    this.pulseMesh.count = count;
    this.pulseMesh.instanceMatrix.needsUpdate = true;
    if (this.pulseMesh.instanceColor) {
      this.pulseMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateParticlesVisuals(engine: GameEngine): void {
    const count = Math.min(engine.particles.length, MAX_PARTICLES);
    for (let i = 0; i < count; i++) {
      const p = engine.particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      this.dummy.position.set(p.x, p.y, p.z + 0.25);
      this.dummy.rotation.set(p.life * 8, p.life * 6, p.life * 10);
      this.dummy.scale.setScalar(p.size * (0.4 + alpha * 0.9));
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);

      this.tmpColor.setRGB(p.r * alpha, p.g * alpha, p.b * alpha);
      this.particleMesh.setColorAt(i, this.tmpColor);
    }
    this.particleMesh.count = count;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateShockwavesVisuals(engine: GameEngine): void {
    for (let i = 0; i < this.shockwaveMeshes.length; i++) {
      const mesh = this.shockwaveMeshes[i];
      const sw = engine.shockwaves[i];
      if (!sw) {
        mesh.visible = false;
        continue;
      }
      const alpha = Math.max(0, sw.life / sw.maxLife);
      mesh.visible = true;
      mesh.position.set(sw.x, sw.y, 0.15);
      mesh.scale.set(sw.radius, sw.radius, 1);
      mesh.material.color.setRGB(sw.r, sw.g, sw.b);
      mesh.material.opacity = alpha * 0.85;
    }
  }

  private computeDesiredCamera(engine: GameEngine): void {
    const aspect = this.camera.aspect;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(vFovRad / 2);
    const tanHalfH = tanHalfV * aspect;
    const isPortrait = aspect < 0.9;
    const invZoom = 1 / Math.max(0.4, this.zoomFactor);

    if (this.cameraMode === 'overhead') {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (const node of engine.nodes) {
        minX = Math.min(minX, node.baseX - node.radius);
        maxX = Math.max(maxX, node.baseX + node.radius);
        minY = Math.min(minY, node.baseY - node.radius);
        maxY = Math.max(maxY, node.baseY + node.radius);
      }

      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      // Extra margin for top LED HUD and bottom touch controls on narrow/portrait viewports
      const padX = isPortrait ? 4.2 : 8.0;
      const padY = isPortrait ? 13.0 : 9.5;
      const halfW = (maxX - minX) * 0.5 + padX;
      const halfH = (maxY - minY) * 0.5 + padY;

      const distV = halfH / tanHalfV;
      const distH = halfW / tanHalfH;
      const dist = Math.min(520, Math.max(24, Math.max(distV, distH, 52) * invZoom));

      // Slight vertical offset on portrait phones so playfield sits cleanly above thumb buttons
      const yBias = isPortrait ? -2.2 : 0.8;
      this.desiredPos.set(cx, cy + yBias, dist);
      this.desiredLook.set(cx, cy + yBias, 0);
      this.desiredUp.set(0, 1, 0);
      return;
    }

    const activeNode: MachineNode =
      engine.av.state === 'jumping' && engine.av.targetNodeId !== null
        ? engine.getNode(engine.av.targetNodeId) ?? engine.getCurrentNode()
        : engine.getCurrentNode();

    if (this.cameraMode === 'follow') {
      // Center on the current node while framing its connected neighbors and local surroundings
      let reachX = activeNode.radius * 2.8;
      let reachY = activeNode.radius * 2.8;

      for (const neighborId of activeNode.connections) {
        const neighbor = engine.getNode(neighborId);
        if (!neighbor) continue;
        reachX = Math.max(reachX, Math.abs(neighbor.baseX - activeNode.baseX) + neighbor.radius);
        reachY = Math.max(reachY, Math.abs(neighbor.baseY - activeNode.baseY) + neighbor.radius);
      }

      // Clamp automatic neighborhood span so huge graphs stay comfortably playable
      const halfW = Math.min(62, Math.max(activeNode.radius * 2.9, reachX + (isPortrait ? 4.5 : 7.5)));
      const halfH = Math.min(62, Math.max(activeNode.radius * 2.9, reachY + (isPortrait ? 11.5 : 8.5)));

      const distV = halfH / tanHalfV;
      const distH = halfW / tanHalfH;
      const baseDist = Math.max(distV, distH, 64);
      const dist = Math.min(480, Math.max(24, baseDist * invZoom));

      const yBias = isPortrait ? -2.0 : 0.0;
      this.desiredPos.set(activeNode.x, activeNode.y + yBias, dist);
      this.desiredLook.set(activeNode.x, activeNode.y + yBias, 0);
      this.desiredUp.set(0, 1, 0);
      return;
    }

    if (this.cameraMode === 'focus') {
      const margin = activeNode.radius * 1.38 + 4.0;
      const distV = margin / tanHalfV;
      const distH = margin / tanHalfH;
      const dist = Math.min(260, Math.max(18, Math.max(distV, distH, 26) * invZoom));

      this.desiredPos.set(activeNode.x, activeNode.y - 3.5, dist);
      this.desiredLook.set(activeNode.x, activeNode.y, 0);
      this.desiredUp.set(0, 1, 0);
      return;
    }

    // Chase / Orbit 3D cam: perched dramatically behind and above the orbiting ship looking inward
    const outX = Math.cos(engine.av.angle);
    const outY = Math.sin(engine.av.angle);
    const chaseScale = Math.pow(invZoom, 0.72);
    const backDist = activeNode.radius + 11.5 * chaseScale;
    this.desiredPos.set(
      activeNode.x + outX * backDist,
      activeNode.y + outY * backDist,
      12.5 * chaseScale,
    );
    this.desiredLook.set(activeNode.x - outX * 2.5, activeNode.y - outY * 2.5, 0.5);
    this.desiredUp.set(0, 0, 1);
  }

  private updateCamera(engine: GameEngine, dt: number): void {
    this.computeDesiredCamera(engine);
    const smooth = 1 - Math.exp(-Math.min(dt, 0.05) * 6.5);
    this.camPos.lerp(this.desiredPos, smooth);
    this.camLook.lerp(this.desiredLook, smooth);
    this.camUp.lerp(this.desiredUp, smooth).normalize();

    this.camera.position.copy(this.camPos);
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(this.camLook);
  }

  public dispose(): void {
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
