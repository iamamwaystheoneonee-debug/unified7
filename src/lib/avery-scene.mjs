import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function mountAvery(host, pose, signal) {
  const response = await fetch('/models/avery.glb', { signal, redirect: 'error' });
  if (!response.ok) throw Error('Model unavailable');
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:')) throw Error('External avatar resources disabled');
    return url;
  });
  const { scene: model } = await new GLTFLoader(manager).parseAsync(bytes, '');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const bounds = new THREE.Box3().setFromObject(model);
  const height = bounds.max.y - bounds.min.y;
  const center = bounds.getCenter(new THREE.Vector3());
  const key = new THREE.DirectionalLight(0xffeddc, 2.1);
  key.position.set(2, 4, 4);
  scene.add(model, new THREE.HemisphereLight(0xfffaff, 0x969db8, 1.8), key);
  const controls = [];
  const materials = new Set();
  let head;
  model.traverse(node => {
    if (node.isBone && /^(mixamorig)?head$/i.test(node.name)) head = node;
    if (node.material) [node.material].flat().forEach(m => materials.add(m));
    for (const [key, index] of Object.entries(node.morphTargetDictionary ?? {})) {
      const name = key.toLowerCase().replace(/[^a-z]/g, '');
      if (/^(viseme|eyeblink|mouthsmile|browinnerup|jawopen)/.test(name))
        controls.push({ node, index, name });
    }
  });
  const shapes = new Set(controls.map(control => control.name));
  const rest = head?.rotation.clone();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let renderer, timer;
  function dispose() {
    cancelAnimationFrame(timer);
    model.traverse(node => { node.geometry?.dispose(); node.skeleton?.dispose(); });
    materials.forEach(material => {
      Object.values(material).forEach(v => { if (v?.isTexture) { v.dispose(); v.image?.close?.(); } });
      material.dispose();
    });
    renderer?.dispose();
    renderer?.domElement.remove();
  }
  let last = -Infinity;
  function draw(now) {
    timer = requestAnimationFrame(draw);
    if (document.hidden || now - last < (reduced.matches ? 200 : 33)) return;
    last = now;
    const w = host.clientWidth || 320, h = host.clientHeight || 380;
    const { full, mode, motion, start } = pose.current;
    if (renderer.domElement.clientWidth !== w || renderer.domElement.clientHeight !== h)
      renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.position.set(center.x, center.y + (full ? 0 : height * 0.35),
      center.z + height * (full ? 2.25 : 0.79) * Math.max(1, 0.77 / camera.aspect));
    camera.updateProjectionMatrix();
    const t = now / 1000;
    const moving = !reduced.matches;
    const speaking = mode === 'speaking' && moving;
    const progress = motion ? (now - start) / motion.duration : 1;
    const frame = motion && progress < 1 ? motion.frames.findLastIndex(f => f.offset <= progress) : -1;
    const sound = motion?.visemes[frame]?.toLowerCase();
    const blink = moving ? Math.max(0, 1 - Math.abs(t % 4.2 - 3.7) * 11) : 0;
    if (head) {
      head.rotation.x = rest.x + (moving ? 0.028 * Math.sin(t * (speaking ? 6 : 2)) : 0);
      head.rotation.y = rest.y + (moving ? 0.065 * Math.sin(t * 0.95) : 0);
      head.rotation.z = rest.z + (moving && mode === 'listening' ? 0.09 : 0);
    }
    for (const { node, name, index } of controls) {
      let goal = 0;
      if (name.startsWith('eyeblink')) goal = blink;
      if (name.startsWith('mouthsmile') && mode === 'idle') goal = 0.22;
      if (name === 'browinnerup' && (mode === 'thinking' || mode === 'listening')) goal = 0.35;
      if (speaking && sound && name === 'viseme' + sound) goal = 0.88;
      if (speaking && name === 'jawopen') {
        if (!motion) goal = 0.15 + Math.sin(t * 24) * 0.1;
        else if (sound && sound !== 'pp' && !shapes.has('viseme' + sound))
          goal = sound === 'aa' ? 0.5 : 0.22;
      }
      const weights = node.morphTargetInfluences;
      weights[index] += (goal - weights[index]) * (moving ? 0.61 : 1);
    }
    renderer.render(scene, camera);
  }
  try {
    signal.throwIfAborted();
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    host.appendChild(renderer.domElement);
    draw(performance.now());
    return dispose;
  } catch (error) { dispose(); throw error; }
}
