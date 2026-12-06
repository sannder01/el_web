/* Volt — герой: настоящая 3D-модель видеокарты (three.js) + облако частиц вместо ауры.
   Модель собирается кодом. Если положить свою модель в img/models/rtx5090.glb — загрузится она.
   Мышь: карта поворачивается за курсором; зажать и тянуть — крутить на 360° с инерцией. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const FLOOR_Y = -1.08;   // высота «пола» под картой

const stage = document.getElementById('hero-stage');
const canvas = document.getElementById('hero-canvas');
if (stage && canvas) init().catch(err => console.warn('[hero3d]', err));

async function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch { return; } // нет WebGL — остаётся картинка
  const mobile = matchMedia('(max-width: 759px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(28, 1.6, 0.1, 100);
  camera.position.set(0, 0.75, 7.6);
  camera.lookAt(0, -0.25, 0);

  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 6); scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 1.1); fill.position.set(-5, -2, 4); scene.add(fill);
  const rimA = new THREE.PointLight(0xdfe8ff, 18, 12); rimA.position.set(-3, 1, 2); scene.add(rimA);
  const rimB = new THREE.PointLight(0xffffff, 18, 12); rimB.position.set(3, -1, 2); scene.add(rimB);

  // ---------- модель ----------
  const pivot = new THREE.Group(); scene.add(pivot);
  let fans = [], rgb = null;
  const glb = await tryGLB();
  if (glb) { pivot.add(glb.group); fans = glb.fans; }
  else { const m = buildGPU(); pivot.add(m.group); fans = m.fans.map(obj => ({ obj, axis: new THREE.Vector3(0, 0, 1) })); rgb = m.rgb; }

  // ---------- свечение за картой ----------
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.4, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();
  const glows = [0xcfdcff, 0xcfdcff].map((c, i) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
    m.scale.set(4.5, 3.2, 1); m.position.set(i ? 1 : -1, 0, -2.2); scene.add(m); return m;
  });

  // ---------- полированный пол: отражение, которое растворяется к краям ----------
  const floor = new Reflector(new THREE.PlaneGeometry(12, 7), {
    textureWidth: Math.round(stage.clientWidth * Math.min(devicePixelRatio, 1.5) * 0.6),
    textureHeight: Math.round(stage.clientHeight * Math.min(devicePixelRatio, 1.5) * 0.6),
    shader: {
      name: 'PolishedFloor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, strength: { value: 0.4 } },
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vLocal;
        void main() { vUv = textureMatrix * vec4(position, 1.0); vLocal = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float strength; varying vec4 vUv; varying vec2 vLocal;
        void main() {
          // лёгкое размытие: несколько выборок вокруг — пол не идеальное зеркало
          vec4 c = vec4(0.0); float b = 0.004 * vUv.w;
          c += texture2DProj(tDiffuse, vUv);
          c += texture2DProj(tDiffuse, vUv + vec4(b, 0.0, 0.0, 0.0));
          c += texture2DProj(tDiffuse, vUv - vec4(b, 0.0, 0.0, 0.0));
          c += texture2DProj(tDiffuse, vUv + vec4(0.0, b, 0.0, 0.0));
          c += texture2DProj(tDiffuse, vUv - vec4(0.0, b, 0.0, 0.0));
          c /= 5.0;
          vec2 d = (vLocal - vec2(0.5, 0.5)) * vec2(1.6, 2.2);
          float fade = smoothstep(1.0, 0.0, length(d));
          gl_FragColor = vec4(c.rgb, c.a * strength * fade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  floor.material.transparent = true;
  floor.material.depthWrite = false;
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR_Y;
  scene.add(floor);

  // ---------- частицы ----------
  const P = buildParticles(mobile ? 380 : 900);
  scene.add(P.points);

  // ---------- тема ----------
  const applyTheme = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    P.material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    P.material.color.set(dark ? 0xe6eeff : 0x3a3f4a);
    P.material.opacity = dark ? 1 : 0.6;
    P.material.needsUpdate = true;
    floor.material.uniforms.strength.value = dark ? 0.42 : 0.3;
    rimA.intensity = rimB.intensity = (dark ? 22 : 10) * (glb ? 0.7 : 1);
    renderer.toneMappingExposure = dark ? 1.0 : 1.12;
    for (const g of glows) { g.material.opacity = dark ? 0.22 : 0.0; g.material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending; }
  };
  applyTheme();
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---------- размер ----------
  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // на узком экране отъезжаем, чтобы карта влезала
    camera.position.z = camera.aspect < 1.2 ? 7.4 + (1.2 - camera.aspect) * 9 : 7.4;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage); resize();

  // ---------- управление ----------
  const hero = stage.closest('.hero') || stage;
  let hover = false, mx = 0, my = 0;          // мышь в -1..1 относительно сцены
  let dragging = false, lastX = 0, spin = 0, spinV = 0;
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const mouseWorld = new THREE.Vector3(99, 99, 0), mousePrev = new THREE.Vector3(99, 99, 0), mouseVel = new THREE.Vector3();

  hero.addEventListener('pointermove', e => {
    const r = stage.getBoundingClientRect();
    mx = Math.max(-1.3, Math.min(1.3, ((e.clientX - r.left) / r.width) * 2 - 1));
    my = Math.max(-1.3, Math.min(1.3, ((e.clientY - r.top) / r.height) * 2 - 1));
    hover = true;
    ndc.set(mx, -my); ray.setFromCamera(ndc, camera); ray.ray.intersectPlane(plane, mouseWorld);
    if (dragging) { const dx = e.clientX - lastX; lastX = e.clientX; spinV = dx * 0.012; spin += spinV; }
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { hover = false; mouseWorld.set(99, 99, 0); });
  stage.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; spinV = 0; stage.setPointerCapture(e.pointerId); });
  const up = () => { dragging = false; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);

  // ---------- цикл ----------
  let visible = true;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) loop(); }).observe(stage);
  const clock = new THREE.Clock();
  const baseY = -0.45;
  let rx = 0.12, ry = baseY, t = 0, running = false;

  stage.classList.add('ready');

  function loop() {
    if (running) return; running = true;
    const frame = () => {
      if (!visible) { running = false; return; }
      const dt = Math.min(clock.getDelta(), 1 / 30); t += dt;
      // инерция вращения после броска
      if (!dragging) { spin += spinV; spinV *= Math.pow(0.04, dt); }
      const idleY = hover ? 0 : Math.sin(t * 0.5) * 0.35;
      const idleX = hover ? 0 : Math.sin(t * 0.8) * 0.06;
      const tY = baseY + (hover ? mx * 0.7 : idleY) + spin;
      const tX = 0.12 + (hover ? my * 0.35 : idleX);
      const k = 1 - Math.pow(0.0015, dt);   // плавное догоняние
      ry += (tY - ry) * k; rx += (tX - rx) * k;
      pivot.rotation.set(rx, ry, 0);
      pivot.position.y = Math.sin(t * 1.1) * 0.08;       // парение

      for (const f of fans) f.obj.rotateOnAxis(f.axis, -dt * (hover ? 14 : 7));
      if (rgb) rgb.material.emissive.setHSL((t * 0.08) % 1, 1, 0.5);
      rimA.position.x = Math.sin(t * 0.6) * 3.2; rimA.position.y = Math.cos(t * 0.6) * 1.6;
      glows[0].position.x = -1 + Math.sin(t * 0.4) * 0.6; glows[1].position.x = 1 - Math.sin(t * 0.4) * 0.6;
      rimB.position.x = -rimA.position.x; rimB.position.y = -rimA.position.y;

      // скорость курсора в мире сцены (сглаженная) — это «ветер» для частиц
      if (hover && mousePrev.x < 50) {
        mouseVel.lerp(new THREE.Vector3().subVectors(mouseWorld, mousePrev).divideScalar(Math.max(dt, 1e-3)), 0.35);
      } else mouseVel.multiplyScalar(0.8);
      mousePrev.copy(mouseWorld);
      P.update(dt, t, mouseWorld, mouseVel, hover);
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
    };
    clock.getDelta();
    requestAnimationFrame(frame);
  }
  loop();
}

// Модель из img/models/rtx5090.glb (сжата Draco). Центрируем, масштабируем, находим вентиляторы.
async function tryGLB() {
  const url = 'img/models/rtx5090.glb';
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) return null;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
    const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
    const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(url);
    const obj = gltf.scene;
    obj.updateMatrixWorld(true);
    // вентиляторы: переносим лопасти в группу с осью ровно по центру крыльчатки
    const fans = [];
    for (const name of ['Fan_Front', 'Fan_back']) {
      const node = obj.getObjectByName(name);
      if (!node) continue;
      const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
      const box = new THREE.Box3();
      node.traverse(c => { if (c.isMesh) { c.geometry.computeBoundingBox(); box.union(c.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld))); } });
      const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const axis = size.x < size.y && size.x < size.z ? new THREE.Vector3(1, 0, 0) : size.y < size.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      const spinner = new THREE.Group(); spinner.position.copy(center);
      for (const c of [...node.children]) { spinner.add(c); c.position.sub(center); }
      node.add(spinner);
      fans.push({ obj: spinner, axis });
    }
    obj.traverse(c => { if (c.isMesh) { c.material.envMapIntensity = 2.2; } });
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    obj.position.sub(center);
    const group = new THREE.Group(); group.add(obj);
    group.rotation.y = Math.PI; // в файле карта стоит задом: разворачиваем лицом, надпись RTX 5090 читается
    group.scale.setScalar(3.6 / Math.max(size.x, size.y, size.z));
    return { group, fans };
  } catch (e) { console.warn('[hero3d] glb', e); return null; }
}

// ---------- процедурная видеокарта в стиле TUF RTX 5090 ----------
function buildGPU() {
  const group = new THREE.Group();
  const L = 3.5, H = 1.45, D = 0.78;
  const gun = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.85, roughness: 0.38 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.6, roughness: 0.5 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.22 });
  const alu = new THREE.MeshStandardMaterial({ color: 0x8d9299, metalness: 1, roughness: 0.35 });
  const blade = new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.2, roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.25 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: 1, roughness: 0.25 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xffb000, emissiveIntensity: 1.2 });

  // передняя панель кожуха с тремя отверстиями под вентиляторы
  const fanX = [-1.13, 0, 1.13], R = 0.52;
  const shape = roundedRect(L, H, 0.12);
  for (const x of fanX) { const h = new THREE.Path(); h.absarc(x, 0, R, 0, Math.PI * 2, true); shape.holes.push(h); }
  const front = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 48 }), gun);
  front.position.z = D / 2 - 0.12; group.add(front);

  // стенки корпуса (верх, низ, торцы) — внутри видны рёбра радиатора
  const wall = (w, h, d, x, y, z, m = gun) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.02), m); b.position.set(x, y, z); group.add(b); return b; };
  wall(L, 0.07, D - 0.1, 0, H / 2 - 0.035, -0.02);
  wall(L, 0.07, D - 0.1, 0, -H / 2 + 0.035, -0.02);
  wall(0.08, H, D - 0.1, L / 2 - 0.04, 0, -0.02);
  wall(0.08, H, D - 0.1, -L / 2 + 0.04, 0, -0.02);
  wall(L, H, 0.05, 0, 0, -D / 2 + 0.02, dark);          // бэкплейт
  // прорези на бэкплейте
  for (let i = 0; i < 9; i++) wall(0.06, 0.6, 0.02, 0.55 + i * 0.12, 0, -D / 2 - 0.01, gun);

  // рёбра радиатора (инстансами — дёшево)
  const finsN = 74, finGeo = new THREE.BoxGeometry(0.012, H - 0.16, D - 0.32);
  const fins = new THREE.InstancedMesh(finGeo, alu, finsN), m4 = new THREE.Matrix4();
  for (let i = 0; i < finsN; i++) { m4.makeTranslation(-L / 2 + 0.12 + i * ((L - 0.24) / (finsN - 1)), 0, -0.06); fins.setMatrixAt(i, m4); }
  group.add(fins);
  // тепловые трубки
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, L - 0.3, 16), new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1, roughness: 0.3 }));
    p.rotation.z = Math.PI / 2; p.position.set(0, -0.45 + i * 0.22, 0.05); group.add(p);
  }

  // вентиляторы
  const fans = [];
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0.12, -0.03);
  bladeShape.quadraticCurveTo(0.32, -0.13, 0.48, -0.02);
  bladeShape.quadraticCurveTo(0.42, 0.16, 0.12, 0.1);
  bladeShape.lineTo(0.12, -0.03);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: false, curveSegments: 12 });
  for (const x of fanX) {
    const fan = new THREE.Group();
    for (let i = 0; i < 11; i++) {
      const b = new THREE.Mesh(bladeGeo, blade);
      const holder = new THREE.Group(); holder.rotation.z = (i / 11) * Math.PI * 2;
      b.rotation.x = 0.35; holder.add(b); fan.add(holder);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 40), dark);
    hub.rotation.x = Math.PI / 2; fan.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 40), silver);
    cap.rotation.x = Math.PI / 2; cap.position.z = 0.045; fan.add(cap);
    fan.position.set(x, 0, D / 2 - 0.16);
    group.add(fan); fans.push(fan);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.005, 0.028, 16, 80), dark);
    ring.position.set(x, 0, D / 2 + 0.005); group.add(ring);
  }

  // серебряные уголки и жёлтые огоньки (как у TUF)
  for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) wall(0.32, 0.14, 0.05, sx * (L / 2 - 0.2), sy * (H / 2 - 0.1), D / 2 + 0.01, silver);
  for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), yellow); d.position.set(1.05 + i * 0.075, H / 2 - 0.07, D / 2 + 0.03); group.add(d); }

  // RGB-полоса по верхней грани
  const rgb = new THREE.Mesh(new THREE.BoxGeometry(L - 0.5, 0.025, 0.03), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x76b900, emissiveIntensity: 2.2 }));
  rgb.position.set(0, H / 2 + 0.005, D / 2 - 0.06); group.add(rgb);

  // надписи
  group.add(label('GEFORCE RTX 5090', 1.7, 0.16, -0.55, H / 2 + 0.002, 0.02, true));
  group.add(label('RTX 5090', 0.7, 0.1, -1.2, -H / 2 + 0.13, D / 2 + 0.008));

  // планка с портами и разъём PCIe
  const bracket = wall(0.03, H + 0.25, D, -L / 2 - 0.03, -0.08, -0.02, silver);
  bracket.scale.set(1, 1, 1);
  for (let i = 0; i < 4; i++) wall(0.035, 0.13, 0.28, -L / 2 - 0.05, 0.38 - i * 0.24, 0, dark);
  wall(1.3, 0.13, 0.04, -0.75, -H / 2 - 0.07, -0.2, gold);
  wall(1.45, 0.06, 0.06, -0.75, -H / 2 - 0.0, -0.2, dark);
  // разъём питания 12V-2x6 сверху
  wall(0.34, 0.12, 0.2, 0.75, H / 2 + 0.06, -0.12, dark);

  group.rotation.y = 0;
  return { group, fans, rgb };
}

function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function label(text, w, h, x, y, z, onTop = false) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = '#e8eaed'; g.font = `800 ${Math.round(c.height * 0.72)}px Inter, system-ui, sans-serif`;
  g.textBaseline = 'middle'; g.fillText(text, 8, c.height / 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  m.position.set(x, y, z); if (onTop) m.rotation.x = -Math.PI / 2;
  return m;
}

// ---------- частицы-пылинки с физикой ----------
// У каждой есть скорость. Силы: слабая пружина к «своему» месту, плавный вихревой поток,
// гравитация, ветер от движения мыши и отталкивание от курсора. Пол — отскок с потерей энергии.
function buildParticles(n) {
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), home = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let x, y, z;
    do { x = (Math.random() - 0.5) * 9; y = FLOOR_Y + 0.1 + Math.random() * 3.4; z = -2.6 + Math.random() * 3.6; }
    while (Math.abs(x) < 1.9 && Math.abs(y) < 0.9 && z > -0.5 && z < 0.5);   // не внутри карты
    home[i * 3] = pos[i * 3] = x; home[i * 3 + 1] = pos[i * 3 + 1] = y; home[i * 3 + 2] = pos[i * 3 + 2] = z;
    ph[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const material = new THREE.PointsMaterial({
    size: 0.11, map: new THREE.CanvasTexture(c), color: 0xe6eeff, transparent: true,
    depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, material);

  const K = 0.35, DAMP = 1.1, GRAV = 0.35, BOUNCE = 0.45, R = 1.25;
  function update(dt, t, mouse, mvel, hover) {
    const wind = Math.min(mvel.length(), 14);
    for (let i = 0; i < n; i++) {
      const ix = i * 3, iy = ix + 1, iz = ix + 2;
      let x = pos[ix], y = pos[iy], z = pos[iz];
      // поток: гладкое псевдо-вихревое поле
      const f = ph[i];
      let ax = Math.sin(y * 1.7 + t * 0.35 + f) * 0.22;
      let ay = Math.cos(x * 1.3 + t * 0.3 + f) * 0.18 + 0.32;   // лёгкая «плавучесть», почти гасит гравитацию
      let az = Math.sin(x * 1.1 + y + t * 0.25) * 0.12;
      ax += (home[ix] - x) * K; ay += (home[iy] - y) * K * 0.6 - GRAV; az += (home[iz] - z) * K;
      // мышь: ветер по направлению движения + мягкое отталкивание
      if (hover) {
        const dx = x - mouse.x, dy = y - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const fall = 1 - Math.sqrt(d2) / R;
          ax += mvel.x * fall * 2.2 + dx * fall * 3.5;
          ay += mvel.y * fall * 2.2 + dy * fall * 3.5;
          az += (Math.sin(f) * wind) * fall * 0.6;
        }
      }
      let vx = vel[ix] + ax * dt, vy = vel[iy] + ay * dt, vz = vel[iz] + az * dt;
      const damp = Math.exp(-DAMP * dt); vx *= damp; vy *= damp; vz *= damp;
      x += vx * dt; y += vy * dt; z += vz * dt;
      // пол
      if (y < FLOOR_Y + 0.02) { y = FLOOR_Y + 0.02; if (vy < 0) vy = -vy * BOUNCE; vx *= 0.9; vz *= 0.9; }
      pos[ix] = x; pos[iy] = y; pos[iz] = z; vel[ix] = vx; vel[iy] = vy; vel[iz] = vz;
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { points, material, update };
}
