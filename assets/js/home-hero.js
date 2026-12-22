/* Grains Hub homepage hero v8.7 — no external dependencies. */
(function () {
  "use strict";

  function initHero() {
    const hero = document.getElementById("gh-home-hero");
    if (!hero || hero.dataset.carouselReady) return;

    const slides = Array.from(hero.querySelectorAll(".gh-hero-slide"));
    const dots = Array.from(hero.querySelectorAll(".gh-hero-dot"));
    const controls = hero.querySelector(".gh-hero-controls");
    const caption = hero.querySelector(".gh-hero-caption");
    const pause = hero.querySelector(".gh-hero-pause");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    if (slides.length < 2 || !controls || !pause) return;
    hero.dataset.carouselReady = "true";

    let current = 0;
    let timer = null;
    let pausedByUser = motion.matches;
    let hovered = false;
    let focused = false;
    const broken = new Set();
    const delay = 8000;

    function isUsable(index) {
      const img = slides[index].querySelector("img");
      return img && img.complete && img.naturalWidth > 0 && !broken.has(index);
    }

    function show(index) {
      if (!isUsable(index)) return false;
      current = index;

      slides.forEach((slide, i) => {
        slide.classList.toggle("is-active", i === current);
      });

      dots.forEach((dot, i) => {
        dot.classList.toggle("is-active", i === current);
        dot.setAttribute("aria-pressed", String(i === current));
      });

      if (caption) caption.textContent = slides[current].dataset.caption || "";
      return true;
    }

    function changeSlide() {
      for (let offset = 1; offset < slides.length; offset++) {
        if (show((current + offset) % slides.length)) break;
      }
    }

    function stop() {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
    }

    function restart() {
      stop();
      if (!pausedByUser && !hovered && !focused && !document.hidden &&
          slides.length - broken.size > 1) {
        timer = window.setInterval(changeSlide, delay);
      }
    }

    function updatePause() {
      pause.setAttribute("aria-label", pausedByUser ? "Play slideshow" : "Pause slideshow");
      pause.querySelector("span").textContent = pausedByUser ? "▶" : "Ⅱ";
    }

    function markFailed(index) {
      if (broken.has(index)) return;
      broken.add(index);

      if (dots[index]) {
        dots[index].disabled = true;
        dots[index].hidden = true;
      }

      if (current === index) {
        const good = slides.findIndex((_, i) => isUsable(i));
        if (good >= 0) show(good);
      }

      if (broken.size === slides.length) {
        hero.classList.add("gh-hero-no-photos");
        hero.querySelector(".gh-hero-photos").style.visibility = "hidden";
        hero.querySelector(".gh-hero-credit").hidden = true;
        controls.hidden = true;
      } else if (slides.length - broken.size < 2) {
        controls.hidden = true;
      }

      restart();
    }

    slides.forEach((slide, i) => {
      const img = slide.querySelector("img");
      img.addEventListener("error", () => markFailed(i), { once: true });
      img.addEventListener("load", () => {
        if (broken.has(current)) show(i);
      }, { once: true });

      if (img.complete && !img.naturalWidth) markFailed(i);
    });

    dots.forEach((dot, index) => {
      dot.addEventListener("click", () => {
        show(index);
        restart();
      });
    });

    pause.addEventListener("click", () => {
      pausedByUser = !pausedByUser;
      updatePause();
      restart();
    });

    // Pause while visitors inspect the images or use keyboard navigation.
    hero.addEventListener("mouseenter", () => { hovered = true; stop(); });
    hero.addEventListener("mouseleave", () => { hovered = false; restart(); });
    hero.addEventListener("focusin", () => { focused = true; stop(); });
    hero.addEventListener("focusout", event => {
      if (!hero.contains(event.relatedTarget)) {
        focused = false;
        restart();
      }
    });

    document.addEventListener("visibilitychange", restart);

    function syncMotion(event) {
      if (event.matches) pausedByUser = true;
      updatePause();
      restart();
    }

    if (motion.addEventListener) motion.addEventListener("change", syncMotion);
    else if (motion.addListener) motion.addListener(syncMotion);

    controls.hidden = slides.length - broken.size < 2;
    updatePause();
    restart();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHero, { once: true });
  } else {
    initHero();
  }
})();
