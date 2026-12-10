// The night sky behind the swarm: a few thousand stars on a large sphere that turn slowly.
import * as THREE from 'three';
import { mulberry } from './figures';
import { SKY_VERT, SKY_FRAG } from './shaders';

const TINTS = [
  [0.72, 0.82, 1.0],
  [1.0, 0.96, 0.9],
  [1.0, 0.84, 0.66],
  [0.86, 0.9, 1.0],
];

export class Sky {
  readonly object: THREE.Points;
  /** 0..1 */
  fade = 1;
  /** rad/s */
  turn = 0.004;
  /** 0..1: share of stars shown. Each star pops in/out when the value passes its own threshold. */
  shown = 1;
  /**
   * 0..1: stars spiral into `sinkPoint` one after another and vanish. Stateless (computed in the
   * shader), so lowering the value returns every star to its place.
   */
  sink = 0;
  /** Where they are drawn to (world space), and the axis they turn around on the way. */
  readonly sinkPoint = new THREE.Vector3();
  readonly sinkAxis = new THREE.Vector3(0, 0, 1);
  private uniforms = {
    uTime: { value: 0 },
    uPx: { value: 1000 },
    uFade: { value: 1 },
    uShown: { value: 1 },
    uSink: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSinkAxis: { value: this.sinkAxis },
  };

  constructor(opts: { count?: number; radius?: number; seed?: number } = {}) {
    const n = opts.count ?? 5000;
    const R = opts.radius ?? 60;
    const rnd = mulberry(opts.seed ?? 5);
    const pos = new Float32Array(n * 3);
    const star = new Float32Array(n * 4);
    const tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // About a third of the stars are packed into a tilted band (a milky way).
      let u = rnd() * 2 - 1;
      if (rnd() < 0.36) u *= 0.2;
      const th = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = R * (0.7 + 0.3 * rnd());
      const x = r * s * Math.cos(th);
      const y = r * u;
      const z = r * s * Math.sin(th);
      pos[i * 3] = x;
      pos[i * 3 + 1] = y * 0.8 + z * 0.6;
      pos[i * 3 + 2] = z * 0.8 - y * 0.6;
      const big = Math.pow(rnd(), 9);
      star[i * 4] = 0.0016 * r * (0.7 + 2.6 * big + 0.5 * rnd());
      star[i * 4 + 1] = rnd() * 6.283;
      star[i * 4 + 2] = 0.4 + rnd() * 1.8;
      star[i * 4 + 3] = 0.25 + 0.75 * Math.pow(rnd(), 2.2) + big;
      const t = TINTS[Math.floor(rnd() * TINTS.length)];
      tint[i * 3] = t[0];
      tint[i * 3 + 1] = t[1];
      tint[i * 3 + 2] = t[2];
    }
    // Per-star timing for `shown` and `sink`. A separate generator keeps the star layout
    // independent of it.
    const rnd2 = mulberry((opts.seed ?? 5) + 1013);
    const seed = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) seed[i] = rnd2();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aStar', new THREE.BufferAttribute(star, 4));
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.object = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.object.frustumCulled = false;
    this.object.renderOrder = -10;
  }

  update(time: number, dt: number, px: number) {
    this.uniforms.uTime.value = time;
    // Star sizes are given in world units at distance 1; they do not shrink with distance.
    this.uniforms.uPx.value = px / 60;
    this.uniforms.uFade.value = this.fade;
    this.uniforms.uShown.value = Math.min(1, Math.max(0, this.shown));
    this.uniforms.uSink.value.set(this.sinkPoint.x, this.sinkPoint.y, this.sinkPoint.z, Math.min(1, Math.max(0, this.sink)));
    this.object.rotation.y += this.turn * dt;
  }

  dispose() {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
    this.object.removeFromParent();
  }
}
