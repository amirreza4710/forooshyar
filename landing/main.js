/* فروشیار پلاس — لندینگ: تعامل‌ها + بارگذاری تنبل صحنه سه‌بعدی
   مرجع عملکرد: TOSS «Lazy-Load a Three.js Scene Without Hurting LCP» و
   GoodHandover «Lightweight Three.js & WebGL guide» — پوستر اول، import پویا،
   توقف رندر بیرون دید و احترام به prefers-reduced-motion و save-data. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- ظهور تدریجی سکشن‌ها ---------- */
  var revealEls = document.querySelectorAll(".reveal");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealEls.forEach(function (el) { el.classList.add("is-visible"); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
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

  /* ---------- صحنه سه‌بعدی: تنبل، بدون بلاک لود ---------- */
  var canvas = document.getElementById("hero-canvas");
  if (!canvas) return;

  function shouldSkip3D() {
    if (reduceMotion) return true;
    try {
      if (navigator.connection && navigator.connection.saveData) return true;
    } catch (e) { /* اتصال در دسترس نیست؛ ادامه بده */ }
    return !webglAvailable();
  }

  function webglAvailable() {
    try {
      var test = document.createElement("canvas");
      return !!(
        test.getContext("webgl2") ||
        test.getContext("webgl") ||
        test.getContext("experimental-webgl")
      );
    } catch (e) {
      return false;
    }
  }

  function whenIdle(fn) {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(fn, { timeout: 2000 });
    } else {
      window.setTimeout(fn, 200);
    }
  }

  if (shouldSkip3D()) return; /* پوستر CSS می‌ماند؛ صفحه بدون 3D کامل است */

  var started = false;
  function startScene() {
    if (started) return;
    started = true;
    whenIdle(function () {
      import("./hero-scene.js")
        .then(function (mod) { mod.mountScene(canvas); })
        .catch(function () { /* خطای CDN یا WebGL — پوستر CSS می‌ماند */ });
    });
  }

  if ("IntersectionObserver" in window) {
    var heroObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          startScene();
          heroObserver.disconnect();
        }
      });
    }, { rootMargin: "200px" });
    heroObserver.observe(hero);
  } else {
    startScene();
  }
})();
