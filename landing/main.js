/*
 * Movimento em três níveis, pela importância do que aparece:
 *   forte: a margem, a trena e a peça da obra (a abertura é CSS, em style.css);
 *   médio: títulos de seção, telas do produto e o convite final;
 *   leve: textos de apoio, cabeçalho e rodapé.
 * Sem script ou com movimento reduzido, tudo já está no lugar. Nenhum número faz contagem.
 */
gsap.registerPlugin(ScrollTrigger);

// as durações e a curva são as dos tokens; "power4.out" é a mesma curva de --ease-out
const seconds = (token) =>
  parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(token),
  ) / 1000;
const STRONG = { duration: seconds("--dur-tape"), ease: "power4.out" };
const MEDIUM = { duration: seconds("--dur-rare"), ease: "power4.out" };
const LIGHT = { duration: seconds("--dur-panel"), ease: "power4.out" };

const media = gsap.matchMedia();

// A abertura não está aqui: ela é CSS (style.css), começa no primeiro desenho e não espera script.
media.add("(prefers-reduced-motion: no-preference)", () => {
  // Cada entrada acontece uma vez e devolve o elemento sem estilo sobrando.
  const enter = (targets, from, level, trigger) =>
    gsap.from(targets, {
      opacity: 0,
      clearProps: "all",
      ...level,
      ...from,
      scrollTrigger: trigger && { trigger, start: "top 85%", once: true },
    });

  for (const heading of gsap.utils.toArray("main section:not(.hero) h2")) {
    enter(heading, { y: 32 }, MEDIUM, heading);
  }

  for (const step of gsap.utils.toArray(".steps li")) {
    enter(
      step.querySelectorAll("h3, p"),
      { y: 12, stagger: 0.08 },
      LIGHT,
      step,
    );
    const scene = step.querySelector(".scene");
    enter(
      step.querySelector(".phone"),
      { y: 56, scale: 0.95 },
      { ...MEDIUM, duration: 0.8 },
      scene,
    );
    // a peça da obra é colocada no chão, depois da tela
    enter(step.querySelector(".prop"), { y: -40, delay: 0.25 }, STRONG, scene);
  }

  enter(".band > p", { y: 12 }, LIGHT, ".band > p");

  // A trena mede o serviço, o custo passa na frente, e só então vem o aviso.
  // Os tempos são os da parede (parede-obra.js): a fita anda junto com os blocos.
  const pulled = { clipPath: "inset(0% 100% 0% 0%)", ease: "power4.out" };
  const tape = (times = { done: [0.1, 1.3], cost: [1.3, 2.3] }) =>
    gsap
      .timeline({ defaults: { clearProps: "all" } })
      .from(
        ".track-done",
        { ...pulled, duration: times.done[1] - times.done[0], ease: "none" },
        times.done[0],
      )
      .from(
        ".track-cost",
        { ...pulled, duration: times.cost[1] - times.cost[0], ease: "none" },
        times.cost[0],
      )
      .from(".spent", { opacity: 0, y: 8, ...LIGHT }, times.cost[0] + 0.4)
      .from(".warning", { opacity: 0, scale: 0.96, ...MEDIUM }, times.cost[1]);
  // parada no começo até alguém puxar; os tempos certos chegam com a parede
  const waiting = tape().pause(0);

  enter(".stage-tape", { y: 32 }, MEDIUM, ".proof");

  // Lado a lado, quem puxa a fita é a parede. Sem 3D, ou no celular, a própria rolagem.
  const wall = document.querySelector(".wall-view");
  const beside = window.matchMedia("(min-width: 1024px)").matches;
  let pulledOnce = false;
  const pull = (times) => {
    if (pulledOnce) return;
    pulledOnce = true;
    if (!times) return waiting.play();
    waiting.progress(1).kill();
    tape(times);
  };
  wall.addEventListener("wall:build", ({ detail }) => beside && pull(detail), {
    once: true,
  });
  ScrollTrigger.create({
    trigger: ".stage-tape",
    start: "top 75%",
    once: true,
    onEnter: () => (beside && wall.classList.contains("is-live")) || pull(),
  });
  // se a parede não chegar a montar, a trena não fica escondida
  ScrollTrigger.create({
    trigger: ".stage-tape",
    start: "top 30%",
    once: true,
    onEnter: () => pull(),
  });

  // A conta se monta linha a linha; a margem chega mais forte.
  enter(".sum > div:not(.result)", { x: -16, stagger: 0.12 }, LIGHT, ".sum");
  enter(".sum .result", { y: 24, scale: 0.94 }, STRONG, ".sum .result");
  enter(".note, .decide", {}, LIGHT, ".note");

  enter(".close p, .close .trust", { y: 24, scale: 0.94 }, MEDIUM, ".close");
  enter(".next", { y: 40, scale: 0.96 }, STRONG, ".close");
  gsap.from(".foot p", {
    opacity: 0,
    ...LIGHT,
    scrollTrigger: { trigger: ".foot", start: "top bottom", once: true },
  });
});

/*
 * Profundidade ligada à rolagem, só na abertura e nos três passos.
 * Cada número é quanto a camada se desloca; no celular, a metade.
 */
media.add(
  {
    wide: "(min-width: 1024px)",
    narrow: "(max-width: 1023.98px)",
    motion: "(prefers-reduced-motion: no-preference)",
  },
  ({ conditions }) => {
    if (!conditions.motion) return;
    const scale = conditions.wide ? 1 : 0.5;

    // a abertura já está na tela: parte do lugar desenhado e se afasta com a rolagem
    const hero = [
      [".layer-back", 64],
      [".layer-scale", 32],
      [".layer-front", 12],
    ];
    for (const [layer, depth] of hero) {
      gsap.fromTo(
        layer,
        { y: 0 },
        {
          y: depth * scale,
          ease: "none",
          scrollTrigger: {
            trigger: ".hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
        },
      );
    }

    // em cada passo, a peça da obra passa na frente da tela
    for (const step of gsap.utils.toArray(".scene")) {
      for (const [layer, depth] of [
        [".drift-phone", 32],
        [".drift-prop", -56],
      ]) {
        gsap.fromTo(
          step.querySelector(layer),
          { y: depth * scale },
          {
            y: -depth * scale,
            ease: "none",
            scrollTrigger: { trigger: step, scrub: 0.6 },
          },
        );
      }
    }
  },
);
