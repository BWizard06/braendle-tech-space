// Occasional shooting stars, rendered in the particle scene behind the figures so bloom applies
// and the particles' depth hides them.
import * as THREE from 'three';

type Star = { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; dur: number; x: number; y: number; dx: number; dy: number; len: number };

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// vUv.x runs from tail (0) to head (1).
const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uLife; uniform vec3 uTint;
  void main(){
    float u = vUv.x, v = abs(vUv.y - 0.5) * 2.0;
    float tail = pow(u, 1.7) * pow(max(0.0, 1.0 - v / (0.2 + 0.8 * u)), 1.5);
    float head = smoothstep(1.0, 0.0, length(vec2((1.0 - u) * 16.0, v)));
    float life = smoothstep(0.0, 0.14, uLife) * (1.0 - smoothstep(0.55, 1.0, uLife));
    gl_FragColor = vec4(uTint * (tail * 1.9 + head * 3.4) * life, 1.0);
  }
`;

// Placed behind the figures; FAR scales positions and sizes so they can be given in units at the
// figures' depth (camera at z = 6).
const DEPTH = -4;
const FAR = (6 - DEPTH) / 6;

const TINTS: [number, number, number][] = [[1.0, 0.95, 0.88], [0.82, 0.9, 1.0], [1.0, 0.8, 0.6]];

export function createShooter(scene: THREE.Scene) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const stars: Star[] = [];
  const pool: Star[] = [];
  let next = 5 + Math.random() * 5;

  function make(): Star {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uLife: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, mat, t: 0, dur: 1, x: 0, y: 0, dx: 0, dy: 0, len: 1 };
  }

  /** One star. `view` is the world size of the screen at the swarm's depth. */
  function fire(view: { width: number; height: number }) {
    const s = pool.pop() ?? make();
    const right = Math.random() < 0.5;
    // 8 to 34 degrees below horizontal.
    const a = (8 + Math.random() * 26) * (Math.PI / 180);
    const dist = view.width * (0.22 + Math.random() * 0.3);
    s.dx = Math.cos(a) * dist * (right ? 1 : -1);
    s.dy = -Math.sin(a) * dist;
    s.x = (Math.random() - 0.5) * view.width * 0.9 - s.dx * 0.5;
    s.y = view.height * (0.02 + Math.random() * 0.42);
    s.len = view.width * (0.07 + Math.random() * 0.09);
    s.dur = 0.55 + Math.random() * 0.5;
    s.t = 0;
    const tint = TINTS[Math.floor(Math.random() * TINTS.length)]!;
    const bright = 0.75 + Math.random() * 0.6;
    (s.mat.uniforms.uTint!.value as THREE.Vector3).set(tint[0] * bright, tint[1] * bright, tint[2] * bright);
    s.mesh.rotation.z = Math.atan2(s.dy, s.dx);
    s.mesh.scale.set(s.len * FAR, s.len * 0.045 * FAR, 1);
    s.mesh.visible = true;
    stars.push(s);
  }

  return {
    fire,
    /** Call every frame. `quiet` suppresses new stars. */
    update(dt: number, view: { width: number; height: number }, quiet = false) {
      next -= dt;
      if (next <= 0) {
        next = 6 + Math.random() * 9;
        if (!quiet) {
          fire(view);
          if (Math.random() < 0.14) next = 0.25 + Math.random() * 0.3;
        }
      }
      for (let i = stars.length - 1; i >= 0; i--) {
        const s = stars[i]!;
        s.t += dt / s.dur;
        if (s.t >= 1) { s.mesh.visible = false; stars.splice(i, 1); pool.push(s); continue; }
        // Ease-out; the mesh is centred, so offset by half a length to put the head on the path.
        const e = 1 - (1 - s.t) * (1 - s.t);
        const l = Math.hypot(s.dx, s.dy) || 1;
        s.mesh.position.set((s.x + s.dx * e - (s.dx / l) * s.len * 0.5) * FAR, (s.y + s.dy * e - (s.dy / l) * s.len * 0.5) * FAR, DEPTH);
        s.mat.uniforms.uLife!.value = s.t;
      }
    },
    dispose() {
      for (const s of [...stars, ...pool]) { s.mat.dispose(); s.mesh.removeFromParent(); }
      geo.dispose();
    },
  };
}
