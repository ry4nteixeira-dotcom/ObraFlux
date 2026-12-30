/*
 * Movimento em três níveis, pela importância do que aparece:
 *   forte: a promessa, a margem, a trena e o aviso;
 *   médio: títulos de seção, telas do produto e o convite final;
 *   leve: textos de apoio, cabeçalho e rodapé.
 * Sem script ou com movimento reduzido, tudo já está no lugar. Nenhum número faz contagem.
 */
gsap.registerPlugin(ScrollTrigger, SplitText);

const STRONG = { duration: 0.9, ease: "expo.out" };
const MEDIUM = { duration: 0.6, ease: "power3.out" };
const LIGHT = { duration: 0.4, ease: "power2.out" };

const media = gsap.matchMedia();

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

  // Abertura: só se o script chegou cedo, para não esconder o que já foi lido.
  if (performance.now() < 2000) {
    const title = SplitText.create("#titulo", { type: "lines", mask: "lines" });

    gsap
      .timeline({ defaults: { opacity: 0, clearProps: "all" } })
      .from(".top > *", { y: -8, ...LIGHT })
      .from(
        title.lines,
        { yPercent: 110, stagger: 0.1, ...STRONG, onComplete: () => title.revert() },
        0.05,
      )
      .from(".hero .lead", { y: 12, ...LIGHT }, 0.35)
      .from(".hero .actions", { y: 12, ...LIGHT }, 0.45)
      .from(".layer-back, .layer-scale", { ...MEDIUM }, 0.2)
      .from(".margin", { y: 48, scale: 0.94, ...STRONG }, 0.3)
      .from(".margin-value", { y: 24, ...STRONG }, 0.45)
      .from(
        ".frame-shot",
        { opacity: 1, clipPath: "inset(0% 100% 0% 0%)", ...STRONG },
        0.55,
      );
  }

  for (const heading of gsap.utils.toArray("main section:not(.hero) h2")) {
    enter(heading, { y: 32 }, MEDIUM, heading);
  }

  for (const step of gsap.utils.toArray(".steps li")) {
    enter(step.querySelectorAll("h3, p"), { y: 12, stagger: 0.08 }, LIGHT, step);
    const phone = step.querySelector(".phone");
    enter(phone, { y: 56, scale: 0.95 }, { ...MEDIUM, duration: 0.8 }, phone);
  }

  enter(".band > p", { y: 12 }, LIGHT, ".band > p");

  // A trena mede o serviço, o custo passa na frente, e só então vem o aviso.
  gsap
    .timeline({
      defaults: { clearProps: "all" },
      scrollTrigger: { trigger: ".proof", start: "top 75%", once: true },
    })
    .from(".stage-tape", { opacity: 0, y: 40, ...MEDIUM })
    .from(".track-done", { clipPath: "inset(0% 100% 0% 0%)", ...STRONG }, "-=0.2")
    .from(".track-cost", { clipPath: "inset(0% 100% 0% 0%)", ...STRONG }, "-=0.4")
    .from(".spent", { opacity: 0, y: 8, ...LIGHT }, "-=0.5")
    .from(".warning", { opacity: 0, scale: 0.9, ...MEDIUM, ease: "back.out(2)" });

  // A conta se monta linha a linha; a margem chega mais forte.
  enter(".sum > div:not(.result)", { x: -16, stagger: 0.12 }, LIGHT, ".sum");
  enter(".sum .result", { y: 24, scale: 0.94 }, STRONG, ".sum .result");
  enter(".note", {}, LIGHT, ".note");

  enter(".close p", { y: 24, scale: 0.94 }, MEDIUM, ".close");
  gsap.from(".foot p", {
    opacity: 0,
    ...LIGHT,
    scrollTrigger: { trigger: ".foot", start: "top bottom", once: true },
  });
});

// Profundidade: só no computador, com mouse.
media.add(
  "(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  () => {
    const depths = [
      [".layer-back", 32],
      [".layer-scale", 16],
      [".layer-front", 6],
    ];
    for (const [layer, depth] of depths) {
      gsap.fromTo(
        layer,
        { y: depth },
        {
          y: -depth,
          ease: "none",
          scrollTrigger: { trigger: ".stage", scrub: true },
        },
      );
    }
  },
);
