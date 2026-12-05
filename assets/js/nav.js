/**
 * Mobile navigation disclosure.
 *
 * The desktop header keeps its inline links. Below the mobile breakpoint the
 * links, theme control, GitHub link, and local-data action move into a single
 * menu opened by the header button.
 */

export function initMobileMenu() {
  const toggle = document.getElementById("menu-toggle");
  const menu = document.getElementById("mobile-menu");
  if (!toggle || !menu) return;

  function setOpen(open, { focusToggle = false } = {}) {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menu.hidden = !open;
    document.body.classList.toggle("menu-open", open);
    if (!open && focusToggle) toggle.focus();
  }

  toggle.addEventListener("click", () => {
    setOpen(menu.hidden);
  });

  menu.addEventListener("click", (event) => {
    if (event.target.closest?.("a, button, .mobile-nav-current")) {
      setOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      setOpen(false, { focusToggle: true });
    }
  });

  document.addEventListener("click", (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target) || toggle.contains(event.target)) return;
    setOpen(false);
  });

  const desktop = globalThis.matchMedia?.("(min-width: 761px)");
  if (!desktop) return;
  const closeOnDesktop = () => {
    if (desktop.matches) setOpen(false);
  };
  if (typeof desktop.addEventListener === "function") {
    desktop.addEventListener("change", closeOnDesktop);
  } else if (typeof desktop.addListener === "function") {
    desktop.addListener(closeOnDesktop);
  }
}
