import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const AnimeOutlineShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uCameraNear: { value: 0.2 },
    uCameraFar: { value: 6500.0 },
    uStrength: { value: 0.48 },
    uEnabled: { value: 1.0 },
    uOutlineColor: { value: new THREE.Color('#1d2433') },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uStrength;
    uniform float uEnabled;
    uniform vec3 uOutlineColor;
    varying vec2 vUv;

    float getViewZ(vec2 uv) {
      float fragCoordZ = texture2D(tDepth, uv).x;
      return -perspectiveDepthToViewZ(fragCoordZ, uCameraNear, uCameraFar);
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uEnabled < 0.5) {
        gl_FragColor = base;
        return;
      }

      vec2 texel = 1.0 / uResolution;
      float dC = getViewZ(vUv);
      // Fade out outlines in the very far city horizon so thousands of buildings stay crisp & airy!
      float distFade = (1.0 - smoothstep(140.0, 420.0, dC)) * smoothstep(0.5, 2.0, dC);
      if (distFade <= 0.01) {
        gl_FragColor = base;
        return;
      }

      float dL = getViewZ(vUv - vec2(texel.x, 0.0));
      float dR = getViewZ(vUv + vec2(texel.x, 0.0));
      float dU = getViewZ(vUv + vec2(0.0, texel.y));
      float dD = getViewZ(vUv - vec2(0.0, texel.y));

      float diff = max(max(abs(dC - dL), abs(dC - dR)), max(abs(dC - dU), abs(dC - dD)));
      float relDiff = diff / max(1.0, dC);
      float edge = smoothstep(0.055, 0.14, relDiff) * distFade * uStrength;

      vec3 outCol = mix(base.rgb, uOutlineColor, clamp(edge, 0.0, 0.65));
      gl_FragColor = vec4(outCol, base.a);
    }
  `,
};

export class PostFxPipeline {
  public composer: EffectComposer;
  public outlinePass: ShaderPass;
  public bloomPass: UnrealBloomPass;
  public enabled = true;
  public outlineEnabled = true;

  private depthTarget: THREE.WebGLRenderTarget;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera
  ) {
    const w = window.innerWidth;
    const h = window.innerHeight;

    const depthTex = new THREE.DepthTexture(w, h);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;
    this.depthTarget = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      depthTexture: depthTex,
    });

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.outlinePass = new ShaderPass(AnimeOutlineShader);
    this.outlinePass.uniforms.tDepth.value = depthTex;
    this.outlinePass.uniforms.uResolution.value.set(w, h);
    this.outlinePass.uniforms.uCameraNear.value = camera.near;
    this.outlinePass.uniforms.uCameraFar.value = camera.far;
    this.composer.addPass(this.outlinePass);

    // Gentle anime bloom: high threshold so daytime walls never wash out
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.15, 0.32, 1.06);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  public toggleOutline(): boolean {
    this.outlineEnabled = !this.outlineEnabled;
    this.outlinePass.uniforms.uEnabled.value = this.outlineEnabled ? 1.0 : 0.0;
    return this.outlineEnabled;
  }

  setRainyMood(isRainy: boolean, isNight: boolean) {
    if (isRainy) {
      this.bloomPass.strength = 0.28;
      this.bloomPass.threshold = 0.92;
      this.outlinePass.uniforms.uStrength.value = 0.36;
      this.outlinePass.uniforms.uOutlineColor.value.set('#0f172a');
    } else if (isNight) {
      this.bloomPass.strength = 0.24;
      this.bloomPass.threshold = 0.95;
      this.outlinePass.uniforms.uStrength.value = 0.38;
      this.outlinePass.uniforms.uOutlineColor.value.set('#0f172a');
    } else {
      this.bloomPass.strength = 0.15;
      this.bloomPass.threshold = 1.06;
      this.outlinePass.uniforms.uStrength.value = 0.48;
      this.outlinePass.uniforms.uOutlineColor.value.set('#1d2433');
    }
  }

  resize(width: number, height: number) {
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    this.depthTarget.setSize(width, height);
    this.outlinePass.uniforms.uResolution.value.set(width, height);
  }

  render() {
    if (this.enabled) {
      if (this.outlineEnabled) {
        // Capture clean linear depth pass for crisp Genshin-lite anime contour lines
        this.renderer.setRenderTarget(this.depthTarget);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        this.outlinePass.uniforms.uCameraNear.value = this.camera.near;
        this.outlinePass.uniforms.uCameraFar.value = this.camera.far;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
