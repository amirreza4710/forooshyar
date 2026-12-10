/* فروشیار پلاس — لندینگ: تعامل‌های اسکرول‌محور
   مرجع: UI/UX Atlas «Scroll-Driven & Viewport-Triggered Animations»،
   SkillMD «Scroll animation»، Effect.Labs «Scroll-driven Animations:
   The Complete Guide» — نشانگر پیشرفت اسکرول (rAF)، reveal با IO و کلاس
   in-view، animation-timeline: view() هرجا پشتیبانی شد (وگرنه fallback
   با IO)، parallax و fade هیرو، و کامیون صحنه موضوعی که با اسکرول از
   انبار تا فروشگاه می‌رود. همه‌چیز به prefers-reduced-motion احترام
   می‌گذارد؛ بدون هیچ کتابخانه خارجی — لود فوری. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var supportsViewTimeline =
    typeof CSS !== "undefined" &&
    CSS.supports &&
    CSS.supports("animation-timeline: view()");

  /* ---------- ظهور تدریجی سکشن‌ها ---------- */
  var revealEls = document.querySelectorAll(".reveal");
  if (supportsViewTimeline && !reduceMotion) {
    // تایم‌لاین اسکرول CSS کار را می‌کند؛ IO لازم نیست.
    document.documentElement.classList.add("scroll-timeline");
  } else if (reduceMotion || !("IntersectionObserver" in window)) {
    revealEls.forEach(function (el) { el.classList.add("in-view"); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
  }

  /* ---------- CTA چسبان موبایل: فقط بعد از رد هیرو ---------- */
  var mobileCta = document.getElementById("mobile-cta");
  var hero = document.querySelector(".hero");
  if (mobileCta && hero && "IntersectionObserver" in window) {
    var ctaObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        mobileCta.hidden = entry.isIntersecting;
      });
    }, { threshold: 0.05 });
    ctaObserver.observe(hero);
  }

  /* ---------- حلقه اسکرول (یک rAF برای همه): پیشرفت، parallax هیرو، کامیون ---------- */
  var progressBar = document.querySelector(".scroll-progress span");
  var heroInner = document.querySelector(".hero-inner");
  var heroSvg = document.querySelector(".hero-svg");
  var ticking = false;

  if (heroSvg && !reduceMotion) {
    // کامیون با اسکرول حرکت می‌کند؛ بدون JS انیمیشن CSS جایگزین است.
    heroSvg.classList.add("js-scroll");
  }

  function onScrollFrame() {
    ticking = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var y = window.scrollY || 0;

    if (progressBar && max > 0) {
      progressBar.style.transform = "scaleX(" + Math.min(1, Math.max(0, y / max)) + ")";
    }

    if (reduceMotion || !hero) return;
    var rect = hero.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    // پیشرفت عبور از هیرو: ۰ در بالای صفحه، ۱ وقتی هیرو کامل رد شد.
    var progress = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
    if (heroInner) {
      heroInner.style.transform = "translateY(" + (progress * -48) + "px)";
      heroInner.style.opacity = String(1 - progress * 0.55);
    }
    if (heroSvg) {
      heroSvg.style.setProperty("--truck-x", progress.toFixed(3));
    }
  }

  function onScroll() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(onScrollFrame);
    }
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  onScrollFrame();
})();
