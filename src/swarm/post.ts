// Post: the scene is drawn into a float target, a soft bloom is added, and the sum is tone
// mapped. That keeps dense glowing sand from burning out to flat white.
import * as THREE from 'three';

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }
`;
const BRIGHT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uThreshold;
varying vec2 vUv;
void main(){
  vec3 c=texture2D(tMap,vUv+uTexel*vec2(-1.0,-1.0)).rgb+texture2D(tMap,vUv+uTexel*vec2(1.0,-1.0)).rgb
        +texture2D(tMap,vUv+uTexel*vec2(-1.0,1.0)).rgb+texture2D(tMap,vUv+uTexel*vec2(1.0,1.0)).rgb;
  c*=0.25;
  float l=max(c.r,max(c.g,c.b));
  gl_FragColor=vec4(c*smoothstep(uThreshold,uThreshold+0.6,l),1.0);
}
`;
const BLUR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap; uniform vec2 uDir;
varying vec2 vUv;
void main(){
  vec3 c=texture2D(tMap,vUv).rgb*0.227027;
  c+=(texture2D(tMap,vUv+uDir*1.384615).rgb+texture2D(tMap,vUv-uDir*1.384615).rgb)*0.316216;
  c+=(texture2D(tMap,vUv+uDir*3.230769).rgb+texture2D(tMap,vUv-uDir*3.230769).rgb)*0.070270;
  gl_FragColor=vec4(c,1.0);
}
`;
const FINAL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap; uniform sampler2D tBloom; uniform float uBloom; uniform float uExposure;
uniform vec3 uBg; uniform vec3 uBg2; uniform float uVignette; uniform float uGrain; uniform float uTime;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 c=texture2D(tMap,vUv).rgb+texture2D(tBloom,vUv).rgb*uBloom;
  c=1.0-exp(-c*uExposure);
  vec2 q=vUv-0.5;
  float v=dot(q,q);
  vec3 bg=mix(uBg2,uBg,smoothstep(0.0,0.5,v+0.12*q.y));
  c=bg+c*(1.0-bg);
  c*=1.0-uVignette*v*1.6;
  c+=(hash(vUv*vec2(1920.0,1080.0)+uTime)-0.5)*uGrain;
  gl_FragColor=vec4(c,1.0);
  #include <colorspace_fragment>
}
`;

export type PostLook = {
  bloom: number;
  threshold: number;
  exposure: number;
  vignette: number;
  grain: number;
  /** Background at the edge and in the middle (linear colours). */
  background: THREE.Color;
  backgroundCore: THREE.Color;
};

export class Post {
  readonly look: PostLook;
  readonly ok: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private full: THREE.WebGLRenderTarget;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private bright: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private final: THREE.ShaderMaterial;

  constructor(renderer: THREE.WebGLRenderer, look: Partial<PostLook> = {}) {
    this.renderer = renderer;
    this.look = {
      bloom: 0.42,
      threshold: 0.6,
      exposure: 1.15,
      vignette: 0.5,
      grain: 0.012,
      background: new THREE.Color(0x020308),
      backgroundCore: new THREE.Color(0x070a14),
      ...look,
    };
    const gl = renderer.getContext();
    this.ok = renderer.capabilities.isWebGL2 && !!gl.getExtension('EXT_color_buffer_float');
    const type = this.ok ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const rt = (depth: boolean) =>
      new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.full = rt(true);
    this.a = rt(false);
    this.b = rt(false);
    const mat = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.bright = mat(BRIGHT_FRAG, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.35 } });
    this.blur = mat(BLUR_FRAG, { tMap: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.final = mat(FINAL_FRAG, {
      tMap: { value: null },
      tBloom: { value: null },
      uBloom: { value: 0.5 },
      uExposure: { value: 1 },
      uBg: { value: this.look.background },
      uBg2: { value: this.look.backgroundCore },
      uVignette: { value: 0.5 },
      uGrain: { value: 0.012 },
      uTime: { value: 0 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(w: number, h: number) {
    this.full.setSize(w, h);
    const qw = Math.max(2, Math.round(w / 4));
    const qh = Math.max(2, Math.round(h / 4));
    this.a.setSize(qw, qh);
    this.b.setSize(qw, qh);
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number) {
    const r = this.renderer;
    const L = this.look;
    r.setRenderTarget(this.full);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(scene, camera);
    if (L.bloom > 0.001) {
      this.bright.uniforms.tMap.value = this.full.texture;
      this.bright.uniforms.uTexel.value.set(1 / this.full.width, 1 / this.full.height);
      this.bright.uniforms.uThreshold.value = L.threshold;
      this.pass(this.bright, this.a);
      for (let i = 0; i < 2; i++) {
        const s = 1 + i * 1.2;
        this.blur.uniforms.tMap.value = this.a.texture;
        this.blur.uniforms.uDir.value.set(s / this.a.width, 0);
        this.pass(this.blur, this.b);
        this.blur.uniforms.tMap.value = this.b.texture;
        this.blur.uniforms.uDir.value.set(0, s / this.a.height);
        this.pass(this.blur, this.a);
      }
    }
    const u = this.final.uniforms;
    u.tMap.value = this.full.texture;
    u.tBloom.value = this.a.texture;
    u.uBloom.value = L.bloom;
    u.uExposure.value = L.exposure;
    u.uVignette.value = L.vignette;
    u.uGrain.value = L.grain;
    u.uTime.value = time % 10;
    this.pass(this.final, null);
  }

  dispose() {
    this.full.dispose();
    this.a.dispose();
    this.b.dispose();
    this.bright.dispose();
    this.blur.dispose();
    this.final.dispose();
    this.quad.geometry.dispose();
  }
}
