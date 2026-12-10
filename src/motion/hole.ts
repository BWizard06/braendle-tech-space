// Ray-marched Schwarzschild black hole drawn behind the particle black-hole figure. Rays are bent
// around the hole (units of its radius, rs = 1, a = -1.5 h² r / |r|⁵), so the far side of the
// accretion disc appears above the shadow with a photon ring around it. No background of its own:
// the scene's stars show through. Rendered into a small offscreen target sized in CSS pixels, so
// its cost does not grow with device pixel ratio.
import * as THREE from 'three';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec3 uCamPos, uRight, uUp, uFwd;
  uniform vec2 uTan;
  uniform float uTime, uHeat, uOuter;

  float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x){
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }

  vec3 disk(vec3 hit, vec3 rd, out float alpha){
    float rr = length(hit.xz);
    float inner = 3.0, outer = uOuter + uHeat * 1.2;
    alpha = 0.0;
    if (rr < inner * 0.85 || rr > outer) return vec3(0.0);
    float omega = 1.0 / pow(rr, 1.5);
    float ang = atan(hit.z, hit.x) - uTime * omega * 1.6;
    float n = fbm(vec3(rr * 2.6, cos(ang) * 1.8, sin(ang) * 1.8));
    float streak = fbm(vec3(rr * 9.0, cos(ang) * 0.6, sin(ang) * 0.6));
    n = n * 0.7 + streak * 0.5;
    float temp = clamp(pow(inner / rr, 0.85), 0.0, 1.0);
    vec3 c = mix(vec3(0.95, 0.3, 0.07), vec3(1.0, 0.93, 0.82), temp);
    vec3 t = normalize(vec3(-hit.z, 0.0, hit.x));
    float v = clamp(sqrt(0.5 / rr), 0.0, 0.55);
    float dop = 1.0 / (1.0 - v * dot(t, -rd));
    float beam = clamp(pow(dop, 3.0), 0.15, 5.0);
    float edge = smoothstep(inner * 0.85, inner * 1.2, rr) * smoothstep(outer, outer * 0.5, rr);
    alpha = clamp(edge * (0.25 + 0.95 * n), 0.0, 1.0);
    c = mix(c, vec3(1.0, 0.86, 0.7), uHeat * 0.35);
    return c * (0.4 + 2.0 * n * n) * beam * (0.25 + 1.6 * temp) * (1.0 + uHeat * 1.1);
  }

  void main(){
    vec2 p = vUv * 2.0 - 1.0;
    vec3 rd = normalize(uFwd + p.x * uTan.x * uRight + p.y * uTan.y * uUp);
    vec3 pos = uCamPos; vec3 v = rd;
    vec3 hv = cross(pos, v); float h2 = dot(hv, hv);
    vec3 col = vec3(0.0); float a = 0.0; float hole = 0.0;
    float rStart = length(pos);
    for (int i = 0; i < 260; i++){
      float r = length(pos);
      if (r < 1.0){ hole = 1.0; break; }
      if (r > rStart * 1.02 && dot(pos, v) > 0.0) break;
      float dt = max(0.06 * r, 0.012);
      v += -1.5 * h2 * pos / pow(r, 5.0) * dt;
      vec3 np = pos + v * dt;
      if (pos.y * np.y < 0.0){
        vec3 hit = pos + (np - pos) * (pos.y / (pos.y - np.y));
        float al; vec3 dc = disk(hit, normalize(v), al);
        col += (1.0 - a) * dc * al; a += (1.0 - a) * al;
        if (a > 0.98) break;
      }
      pos = np;
    }
    // Premultiplied colour; alpha is 1 in the shadow and the disc's coverage elsewhere.
    // Fades out towards the edge of the quad.
    float fade = smoothstep(1.0, 0.82, max(abs(p.x), abs(p.y)));
    gl_FragColor = vec4(col * fade, max(hole, a * 0.92) * fade);
  }
`;

export type Hole = {
  /** Add this to the particle scene. */
  object: THREE.Mesh;
  /** x, y: world position; radius: world radius of the disc; tilt: view angle above the disc
   *  plane (rad); roll: rad; presence and heat 0..1; px: CSS pixels per world unit. */
  update(o: { x: number; y: number; radius: number; tilt: number; roll: number; time: number; heat: number; presence: number; px: number }): void;
  dispose(): void;
};

/** Disc radius in hole radii. 8.6 sizes the shadow to match the inner ring of the particle
 *  figure (`orbitMinR` 0.36). */
const OUTER = 8.6;
const AIR = 1.22; // quad width relative to the disc diameter
const ASPECT = 1.5; // quad width : height

export function createHole(renderer: THREE.WebGLRenderer, opts: { phone?: boolean } = {}): Hole {
  const float = renderer.capabilities.isWebGL2 && !!renderer.getContext().getExtension('EXT_color_buffer_float');
  const target = new THREE.WebGLRenderTarget(2, 2, {
    type: float ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  const march = new THREE.ShaderMaterial({
    uniforms: {
      uCamPos: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3() },
      uFwd: { value: new THREE.Vector3() }, uTan: { value: new THREE.Vector2() }, uTime: { value: 0 }, uHeat: { value: 0 }, uOuter: { value: OUTER },
    },
    vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), march);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // Composites the premultiplied target into the particle scene: the shadow hides the stars
  // behind it, the disc adds light.
  const show = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: target.texture }, uMix: { value: 0 }, uGain: { value: 0.62 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform float uMix, uGain; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tMap, vUv); gl_FragColor = vec4(c.rgb * uGain * uMix, c.a * uMix); }`,
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const object = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), show);
  object.frustumCulled = false;
  object.renderOrder = -5; // above the sky, below the particles
  object.visible = false;

  const D = 46; // camera distance in hole radii
  let tw = 0, th = 0;
  const scale = opts.phone ? 0.6 : 0.85;

  return {
    object,
    update(o) {
      const on = o.presence > 0.004 && o.radius > 0.01;
      object.visible = on;
      if (!on) return;
      const w = o.radius * 2 * AIR, h = w / ASPECT;
      object.position.set(o.x, o.y, 0);
      object.scale.set(w, h, 1);
      object.rotation.z = o.roll;
      show.uniforms.uMix!.value = o.presence;
      show.uniforms.uGain!.value = 0.62 + o.heat * 0.16;
      // Size the target to the on-screen size in CSS pixels; resize only on larger changes.
      const pw = Math.max(64, Math.min(1400, Math.round(w * o.px * scale))), ph = Math.max(48, Math.round(pw / ASPECT));
      if (Math.abs(pw - tw) > 24 || Math.abs(ph - th) > 24) { tw = pw; th = ph; target.setSize(tw, th); }
      const u = march.uniforms;
      const ct = Math.cos(o.tilt), st = Math.sin(o.tilt);
      (u.uCamPos!.value as THREE.Vector3).set(0, st * D, ct * D);
      (u.uFwd!.value as THREE.Vector3).set(0, -st, -ct);
      (u.uUp!.value as THREE.Vector3).set(0, ct, -st);
      const tx = (OUTER * AIR) / D;
      (u.uTan!.value as THREE.Vector2).set(tx, tx / ASPECT);
      u.uTime!.value = o.time;
      u.uHeat!.value = o.heat;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, ortho);
      renderer.setRenderTarget(prev);
    },
    dispose() {
      target.dispose(); march.dispose(); show.dispose();
      quad.geometry.dispose(); object.geometry.dispose(); object.removeFromParent();
    },
  };
}
