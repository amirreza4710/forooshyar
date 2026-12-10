/* صحنه سه‌بعدی هیرو — فروشیار پلاس
   فقط از طریق import پویا در main.js بارگذاری می‌شود؛ هرگز رندر را بلاک نمی‌کند.
   بودجه عملکرد (GoodHandover / three-3d-web): هندسه رویه‌ای بدون دانلود مدل،
   ~۳ draw call، DPR سقفی ۱٫۵، بدون سایه real-time، توقف رندر بیرون دید یا تب مخفی. */
import * as THREE from "three";

const PALETTE = [0x8860ff, 0x54de96, 0xede49d, 0xff6daa];

export function mountScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 1.2, 11);

  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
  dirLight.position.set(4, 6, 8);
  scene.add(dirLight);

  /* بسته‌ها: یک InstancedMesh — یک draw call برای همه بسته‌ها */
  const boxGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
  const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 });
  const COUNT = 64;
  const parcels = new THREE.InstancedMesh(boxGeo, boxMat, COUNT);
  const dummy = new THREE.Object3D();
  const parcelSeeds = [];
  const color = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const angle = (i / COUNT) * Math.PI * 2;
    const radius = 3.2 + Math.random() * 4.2;
    const x = Math.cos(angle) * radius;
    const y = (Math.random() - 0.5) * 4.4;
    const z = -Math.random() * 3.5;
    parcelSeeds.push({ x, y, z, speed: 0.25 + Math.random() * 0.5, phase: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.6 });
    parcels.setColorAt(i, color.setHex(PALETTE[i % PALETTE.length]));
  }
  parcels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(parcels);

  /* مسیر تحویل: منحنی نرم + نشان متحرک پیک */
  const routePoints = [
    new THREE.Vector3(-6.5, -1.8, -1),
    new THREE.Vector3(-3, 0.6, -0.5),
    new THREE.Vector3(0, -0.9, 0),
    new THREE.Vector3(3, 1.1, -0.5),
    new THREE.Vector3(6.5, -1.4, -1),
  ];
  const routeCurve = new THREE.CatmullRomCurve3(routePoints);
  const routeGeo = new THREE.BufferGeometry().setFromPoints(routeCurve.getPoints(80));
  const route = new THREE.Line(
    routeGeo,
    new THREE.LineBasicMaterial({ color: 0x54de96, transparent: true, opacity: 0.75 })
  );
  scene.add(route);
  const courier = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xede49d })
  );
  scene.add(courier);

  /* ذرات غبار: یک Points — یک draw call */
  const particleCount = 180;
  const particleGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 16;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 7;
    positions[i * 3 + 2] = -Math.random() * 4;
  }
  particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({ color: 0xa78bff, size: 0.05, transparent: true, opacity: 0.7 })
  );
  scene.add(particles);

  let running = true;
  let rafId = 0;
  let pointerX = 0;
  let pointerY = 0;

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  function onPointerMove(e) {
    pointerX = (e.clientX / window.innerWidth - 0.5) * 0.6;
    pointerY = (e.clientY / window.innerHeight - 0.5) * 0.4;
  }
  window.addEventListener("pointermove", onPointerMove, { passive: true });

  function setRunning(next) {
    if (next === running) return;
    running = next;
    if (running) {
      last = performance.now();
      rafId = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(rafId);
    }
  }

  const visibilityObserver = new IntersectionObserver(
    (entries) => setRunning(entries[0].isIntersecting && !document.hidden),
    { threshold: 0 }
  );
  visibilityObserver.observe(canvas);
  document.addEventListener("visibilitychange", () =>
    setRunning(!document.hidden && canvas.getBoundingClientRect().top < window.innerHeight)
  );

  let last = performance.now();
  let t = 0;
  function tick(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;

    for (let i = 0; i < COUNT; i++) {
      const s = parcelSeeds[i];
      dummy.position.set(s.x, s.y + Math.sin(t * s.speed + s.phase) * 0.35, s.z);
      dummy.rotation.set(t * s.spin, t * s.spin * 0.7, 0);
      dummy.updateMatrix();
      parcels.setMatrixAt(i, dummy.matrix);
    }
    parcels.instanceMatrix.needsUpdate = true;

    const u = (t * 0.08) % 1;
    routeCurve.getPointAt(u, courier.position);
    particles.rotation.y = t * 0.02;

    camera.position.x += (pointerX - camera.position.x) * 0.03;
    camera.position.y += (1.2 - pointerY - camera.position.y) * 0.03;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }

  canvas.classList.add("is-on");
  rafId = requestAnimationFrame(tick);

  return function dispose() {
    cancelAnimationFrame(rafId);
    visibilityObserver.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onPointerMove);
    boxGeo.dispose();
    boxMat.dispose();
    routeGeo.dispose();
    particleGeo.dispose();
    renderer.dispose();
  };
}
