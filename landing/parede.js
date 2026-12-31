/*
 * A parede da etapa se monta quando aparece: primeiro o serviço, depois o custo que passou à frente.
 * O 3D só é baixado perto da hora, desenha só enquanto a montagem acontece e, se algo faltar
 * (movimento reduzido, sem WebGL, sem rede), a imagem parada continua valendo.
 */
const view = document.querySelector(".wall-view");
const still = window.matchMedia("(prefers-reduced-motion: reduce)");

// sem WebGL, nada é baixado e a imagem parada continua
const canDraw = () => !!document.createElement("canvas").getContext("webgl2");

if (view && !still.matches && "IntersectionObserver" in window && canDraw()) {
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      start().catch(() => view.classList.remove("is-live"));
    },
    { rootMargin: "1200px" },
  );
  near.observe(view);
}

async function start() {
  const [THREE, parts, obra] = await Promise.all([
    import("./vendor/three.min.js"),
    import("./maquete.js"),
    import("./parede-obra.js"),
  ]);
  const canvas = view.querySelector("canvas");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  const touch = window.matchMedia("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, touch ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const wall = obra.buildWall();
  scene.add(wall.group);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ opacity: 0.16, color: "#070d33" }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.21;
  floor.receiveShadow = true;

  scene.add(floor, new THREE.HemisphereLight("#ffffff", "#a9b2dc", 1.75));
  const sun = new THREE.DirectionalLight("#fff6e8", 1.9);
  sun.position.set(-4, 14, 12);
  sun.target.position.set(5, 2, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, {
    left: -10,
    right: 10,
    top: 10,
    bottom: -10,
    near: 1,
    far: 50,
  });
  scene.add(sun, sun.target);

  const { box, azimuth, elevation } = wall.view;
  const camera = parts.isoCamera(azimuth, elevation);
  let time = 0;
  const draw = () => {
    wall.seek(time);
    renderer.render(scene, camera);
  };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = view;
    renderer.setSize(width, height, false);
    parts.frame(camera, box[0], box[1], width / height, 1.1);
    draw();
  };
  // os programas da placa de vídeo compilam antes, sem travar a rolagem
  await renderer.compileAsync(scene, camera);
  // quem já está olhando a parede pronta não a vê sumir para se montar de novo
  const { top, bottom } = view.getBoundingClientRect();
  if (top < window.innerHeight && bottom > 0) return renderer.dispose();

  new ResizeObserver(resize).observe(view);
  resize();
  view.classList.add("is-live");

  canvas.addEventListener("webglcontextlost", () =>
    view.classList.remove("is-live"),
  );

  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      view.dispatchEvent(new CustomEvent("wall:build", { detail: wall.times }));
      let from;
      let last;
      let slow = 0;
      const step = (now) => {
        from ??= now;
        // aparelho que não acompanha fica com a imagem parada, em vez de uma montagem aos trancos
        if (now - (last ?? now) > 80) slow++;
        last = now;
        if (slow > 4) return view.classList.remove("is-live");
        time = Math.min(wall.duration, (now - from) / 1000);
        draw();
        if (time < wall.duration) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    { threshold: 0.5 },
  );
  seen.observe(view);
}
