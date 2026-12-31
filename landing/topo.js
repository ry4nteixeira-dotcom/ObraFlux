/*
 * A maquete do topo se levanta, fiada por fiada, e termina na imagem pronta (sombra mais macia),
 * quando o 3D é desligado. A imagem só espera por isso um instante (style.css): sem WebGL, com
 * movimento reduzido ou se o 3D demorar, ela aparece como sempre.
 */
const layer = document.querySelector(".layer-back");
const image = layer?.querySelector("img");
const hold = image?.getAnimations?.()[0];
const canDraw = () => !!document.createElement("canvas").getContext("webgl2");

// passou disto, a imagem já está para aparecer: não se esconde o que a pessoa viu
const late = () => !hold || (hold.currentTime ?? Infinity) > 1900;
const giveUp = () => layer.classList.add("is-still");

if (hold) {
  if (canDraw()) build().catch(giveUp);
  else giveUp();
}

async function build() {
  const [THREE, parts, obra] = await Promise.all([
    import("./vendor/three.min.js"),
    import("./maquete.js"),
    import("./apartamento.js"),
  ]);
  if (late()) return;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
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
  const model = obra.apartment();
  scene.add(model);

  // uma fiada de cada vez, em todas as paredes; dentro da fiada, um bloco depois do outro
  const bricks = model.userData.bricks;
  const rows = bricks.map((brick) =>
    Math.round(brick.at[1] / parts.BLOCK.h - 0.5),
  );
  const paint = parts.material("#ffffff", {
    map: parts.grain(3),
    bumpMap: parts.grain(5),
    bumpScale: 1.5,
  });
  const groups = [];
  for (const width of new Set(bricks.map((brick) => brick.width))) {
    const items = [];
    bricks.forEach((brick, i) => {
      if (brick.width !== width) return;
      const row = rows[i];
      const along = (brick.at[0] + brick.at[2]) / 22;
      items.push({
        ...brick,
        start: 0.1 + row * 0.36 + Math.max(0, along) * 0.75,
      });
    });
    const mesh = new THREE.InstancedMesh(
      parts.blockGeometry(width),
      paint,
      items.length,
    );
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    items.forEach((item, i) => mesh.setColorAt(i, item.tint));
    scene.add(mesh);
    groups.push({ mesh, items });
  }
  const duration =
    Math.max(
      ...groups.flatMap((group) => group.items.map((item) => item.start)),
    ) + parts.LAY_TIME;

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.ShadowMaterial({ opacity: 0.3, color: "#070d33" }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.46;
  floor.receiveShadow = true;
  const sun = new THREE.DirectionalLight("#fff6e8", 1.9);
  sun.position.set(-3, 18, 16);
  sun.target.position.set(6, 0, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, {
    left: -14,
    right: 14,
    top: 14,
    bottom: -14,
    near: 1,
    far: 80,
  });
  scene.add(
    floor,
    new THREE.HemisphereLight("#ffffff", "#a9b2dc", 1.75),
    sun,
    sun.target,
  );

  // o mesmo enquadramento da imagem pronta (docs/landing/cenas.js)
  const camera = parts.isoCamera(34, 34);
  const draw = (t) => {
    for (const { mesh, items } of groups) parts.lay(mesh, items, t);
    renderer.render(scene, camera);
  };
  const size = () => {
    const { offsetWidth: width, offsetHeight: height } = image;
    renderer.setSize(width, height, false);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.style.left = `${image.offsetLeft}px`;
    canvas.style.top = `${image.offsetTop}px`;
    parts.frame(camera, [0, -0.45, 0], [12, 3.6, 10.1], width / height, 1.1);
  };
  await renderer.compileAsync(scene, camera);
  if (late()) return renderer.dispose();

  size();
  draw(0);
  layer.append(canvas);
  layer.classList.add("is-building");

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    layer.classList.replace("is-building", "is-built");
    setTimeout(() => {
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    }, 600);
  };
  canvas.addEventListener("webglcontextlost", finish);
  // girar o aparelho no meio da montagem: vai direto para a imagem pronta
  window.addEventListener("resize", finish, { once: true });

  let from;
  let last;
  let slow = 0;
  const step = (now) => {
    if (done) return;
    from ??= now;
    if (now - (last ?? now) > 80) slow++;
    last = now;
    const t = (now - from) / 1000;
    if (slow > 4 || t >= duration) {
      draw(duration);
      return finish();
    }
    draw(t);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
