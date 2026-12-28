// Small, cheap-by-design UI polish: scroll-reveal for sections, and a
// scrolled/elevated header. Everything else (hover lift, floating hero
// mockup, button transitions, WhatsApp pulse) is pure CSS -- this file only
// handles the two things that genuinely need JS. No-ops entirely for
// people with prefers-reduced-motion set.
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

    var revealEls = document.querySelectorAll(".reveal");
    if (!revealEls.length) return;

    // Reduced motion, or no IntersectionObserver support: just show
    // everything immediately rather than leaving it permanently hidden.
    if (prefersReduced || !("IntersectionObserver" in window)) {
      revealEls.forEach(function (el) { el.classList.add("revealed"); });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    revealEls.forEach(function (el) {
      observer.observe(el);
    });

    // Safety net: whatever happens with the observer, never leave a
    // section invisible for more than a couple of seconds.
    setTimeout(function () {
      revealEls.forEach(function (el) { el.classList.add("revealed"); });
    }, 2500);
  } catch (err) {
    // If anything above throws, fall back to showing every .reveal
    // section rather than risk hiding real content behind a JS bug.
    document.querySelectorAll(".reveal").forEach(function (el) {
      el.style.opacity = "1";
      el.style.transform = "none";
    });
  }
})();
