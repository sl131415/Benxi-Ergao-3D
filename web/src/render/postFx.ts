import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export class PostFxPipeline {
  public composer: EffectComposer;
  public bloomPass: UnrealBloomPass;
  public enabled = true;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    // Gentle anime bloom: high threshold so daytime walls never wash out, only sky/lights/crystals softly glow
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.16,
      0.32,
      1.05
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  setRainyMood(isRainy: boolean, isNight: boolean) {
    if (isRainy) {
      this.bloomPass.strength = 0.28;
      this.bloomPass.threshold = 0.92;
    } else if (isNight) {
      this.bloomPass.strength = 0.24;
      this.bloomPass.threshold = 0.95;
    } else {
      this.bloomPass.strength = 0.16;
      this.bloomPass.threshold = 1.05;
    }
  }

  resize(width: number, height: number) {
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  render() {
    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
