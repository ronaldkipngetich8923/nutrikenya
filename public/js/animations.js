// Small, cheap-by-design UI polish: a scrolled/elevated header, and smooth
// scrolling for normal in-page scrolling. No page-load/page-switch
// animation of any kind -- content is simply there as soon as it renders.
(function () {
  try {
    var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Header elevation on scroll
    var header = document.querySelector(".site-header");
    if (header) {
      var onScroll = function () {
        header.classList.toggle("is-scrolled", window.scrollY > 8);
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }

    // Mobile nav: hamburger toggle reveals/hides the nav panel.
    var navToggle = document.querySelector(".nav-toggle");
    var nav = document.getElementById("site-nav");
    if (navToggle && nav) {
      var setOpen = function (open) {
        nav.classList.toggle("is-open", open);
        navToggle.setAttribute("aria-expanded", open ? "true" : "false");
      };
      navToggle.addEventListener("click", function () {
        setOpen(!nav.classList.contains("is-open"));
      });
      // Tapping a link in the menu closes it, so the next page doesn't load
      // behind an already-open panel.
      nav.addEventListener("click", function (e) {
        if (e.target.closest("a")) setOpen(false);
      });
      // Tapping outside the open menu closes it too.
      document.addEventListener("click", function (e) {
        if (!nav.classList.contains("is-open")) return;
        if (nav.contains(e.target) || navToggle.contains(e.target)) return;
        setOpen(false);
      });
    }

    // Hero carousel: swaps between the 90-day-reset, bundle, and payment-
    // trust slides. Auto-advances unless the visitor prefers reduced motion;
    // any manual interaction (arrow, dot) resets the auto-advance timer so
    // it doesn't jump away right after someone picks a slide on purpose.
    var carousel = document.getElementById("hero-carousel");
    if (carousel) {
      var slides = Array.prototype.slice.call(carousel.querySelectorAll(".hero-slide"));
      var dots = Array.prototype.slice.call(carousel.querySelectorAll(".hero-dot"));
      var prevBtn = carousel.querySelector(".hero-arrow-prev");
      var nextBtn = carousel.querySelector(".hero-arrow-next");
      var current = 0;
      var timer = null;

      var show = function (index) {
        current = (index + slides.length) % slides.length;
        slides.forEach(function (s, i) { s.classList.toggle("is-active", i === current); });
        dots.forEach(function (d, i) {
          d.classList.toggle("is-active", i === current);
          d.setAttribute("aria-selected", i === current ? "true" : "false");
        });
      };

      var restartTimer = function () {
        if (timer) clearInterval(timer);
        if (prefersReduced || slides.length < 2) return;
        timer = setInterval(function () { show(current + 1); }, 6500);
      };

      if (prevBtn) prevBtn.addEventListener("click", function () { show(current - 1); restartTimer(); });
      if (nextBtn) nextBtn.addEventListener("click", function () { show(current + 1); restartTimer(); });
      dots.forEach(function (dot, i) {
        dot.addEventListener("click", function () { show(i); restartTimer(); });
      });
      // Pause while the pointer is over the carousel, resume on leave.
      carousel.addEventListener("mouseenter", function () { if (timer) clearInterval(timer); });
      carousel.addEventListener("mouseleave", restartTimer);

      restartTimer();
    }

    // Smooth scrolling, enabled only after the page has finished loading
    // and settled wherever it's going to land (the top, or a #catalogue
    // anchor from a filter click). Turning it on up front made the browser
    // animate that initial landing too -- glide down from the hero instead
    // of just being there -- so it's switched on a beat after load instead,
    // once there's nothing left to land on. Everything scrolled after that
    // (keyboard, in-page links, programmatic scrolls) is smooth.
    if (!prefersReduced) {
      var enableSmooth = function () {
        requestAnimationFrame(function () {
          document.documentElement.style.scrollBehavior = "smooth";
        });
      };
      if (document.readyState === "complete") enableSmooth();
      else window.addEventListener("load", enableSmooth);
    }
  } catch (err) {
    // No-op: header elevation and smooth scroll are cosmetic only, never
    // worth letting an error here affect anything else on the page.
  }
})();
