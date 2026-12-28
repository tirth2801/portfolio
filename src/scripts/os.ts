import { typedRoles, bootLines, companionMessages, companionQuips, KONAMI_CODE } from '../data/os';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Screen switching -------------------------------------------------

const screens = document.querySelectorAll<HTMLElement>('[data-screen]');
const dockButtons = document.querySelectorAll<HTMLAnchorElement>('.os-dock-btn');
const companionBubble = document.getElementById('companion-bubble');
const companionBubbleText = document.getElementById('companion-bubble-text');
const siteTitle = document.title;
let activeScreen = 'home';
let quipIndex = -1;

const COMPANION_PEEK_MS = 2600; // brief toast when the companion pipes up on its own (screen change)
const COMPANION_INTERACT_MS = 4500; // longer when the user deliberately hovers/clicks the avatar
let companionHideTimer: ReturnType<typeof setTimeout> | undefined;

function showCompanionBubble(durationMs = COMPANION_INTERACT_MS) {
  if (!companionBubble) return;
  companionBubble.classList.add('is-visible');
  clearTimeout(companionHideTimer);
  companionHideTimer = setTimeout(hideCompanionBubble, durationMs);
}

function hideCompanionBubble() {
  clearTimeout(companionHideTimer);
  companionBubble?.classList.remove('is-visible');
}

// In the compact layout the bubble would drop over the page content, so there it
// only opens when the visitor taps the avatar. Same query as in global.css.
const isCompact = matchMedia('(max-width: 899px), (max-width: 1100px) and (max-height: 700px)');

function setCompanionMessage(durationMs = COMPANION_INTERACT_MS) {
  if (!companionBubbleText) return;
  companionBubbleText.textContent =
    quipIndex >= 0 ? companionQuips[quipIndex % companionQuips.length] : (companionMessages[activeScreen] ?? '');
  if (durationMs === COMPANION_PEEK_MS && isCompact.matches) hideCompanionBubble();
  else showCompanionBubble(durationMs);
}

const SCREEN_TITLES: Record<string, string> = {
  home: 'Home',
  about: 'About',
  skills: 'Skills',
  projects: 'Projects',
  work: 'Work',
  education: 'School',
  contact: 'Contact',
};

function goToScreen(id: string) {
  if (id === activeScreen) return;
  activeScreen = id;
  quipIndex = -1;

  screens.forEach((screen) => {
    screen.hidden = screen.dataset.screen !== id;
  });
  dockButtons.forEach((btn) => {
    btn.setAttribute('aria-current', String(btn.dataset.screenTarget === id));
  });
  document.title = id === 'home' ? siteTitle : `${SCREEN_TITLES[id]} · ${siteTitle}`;
  document.querySelector('.os-viewport')?.scrollTo(0, 0);
  setMenuOpen(false); // Back/Forward can change the screen while the menu is open
  setCompanionMessage(COMPANION_PEEK_MS);
}

// The URL hash is the source of truth for the active screen: navigation is plain
// `<a href="#work">` links, so Back, refresh and shared links work natively.
function syncScreenToHash() {
  const id = location.hash.slice(1);
  goToScreen(Object.hasOwn(SCREEN_TITLES, id) ? id : 'home');
}

window.addEventListener('hashchange', syncScreenToHash);

// --- Mobile dock toggle -------------------------------------------------

const menuToggle = document.getElementById('os-menu-toggle');
const dock = document.getElementById('os-dock');

function setMenuOpen(open: boolean) {
  dock?.classList.toggle('is-open', open);
  menuToggle?.setAttribute('aria-expanded', String(open));
}

menuToggle?.addEventListener('click', () => setMenuOpen(!dock?.classList.contains('is-open')));
document.getElementById('os-dock-backdrop')?.addEventListener('click', () => setMenuOpen(false));
// Close on the link itself, not on screen change: tapping the current screen fires no hashchange.
dockButtons.forEach((btn) => btn.addEventListener('click', () => setMenuOpen(false)));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && dock?.classList.contains('is-open')) {
    setMenuOpen(false);
    menuToggle?.focus();
  }
});

// --- Boot sequence -------------------------------------------------

const bootOverlay = document.getElementById('boot-overlay');
const bootLineEls = document.querySelectorAll<HTMLElement>('[data-boot-line]');

function hideBoot() {
  bootOverlay?.remove();
}

if (reduceMotion || !bootOverlay) {
  hideBoot();
} else {
  bootLineEls.forEach((el, i) => {
    setTimeout(() => el.classList.add('is-shown'), 300 + i * 420);
  });
  const totalMs = 300 + bootLines.length * 420 + 600;
  const bootTimer = setTimeout(hideBoot, totalMs);
  bootOverlay.addEventListener('click', () => {
    clearTimeout(bootTimer);
    hideBoot();
  });
}

// --- Typewriter -------------------------------------------------

const typedEl = document.querySelector<HTMLElement>('[data-typed-role]');

if (typedEl) {
  if (reduceMotion) {
    typedEl.textContent = typedRoles[0];
  } else {
    let roleIndex = 0;
    let pos = 0;
    let dir = 1;
    let pause = 0;

    setInterval(() => {
      const role = typedRoles[roleIndex];
      if (pause > 0) {
        pause--;
        return;
      }
      pos += dir;
      if (pos >= role.length) {
        pos = role.length;
        dir = -1;
        pause = 34;
      }
      if (pos <= 0 && dir === -1) {
        pos = 0;
        dir = 1;
        roleIndex = (roleIndex + 1) % typedRoles.length;
        pause = 8;
      }
      typedEl.textContent = role.slice(0, pos);
    }, 55);
  }
}

// --- Live clock -------------------------------------------------

const clockEl = document.querySelector<HTMLElement>('[data-clock]');
if (clockEl) {
  const tick = () => {
    clockEl.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };
  tick();
  setInterval(tick, 1000);
}

// --- Cursor glow -------------------------------------------------

const glowEl = document.querySelector<HTMLElement>('.os-glow');
if (glowEl && !reduceMotion) {
  window.addEventListener('mousemove', (e) => {
    glowEl.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  });
}

// --- Konami code -------------------------------------------------

const glitchOverlay = document.getElementById('glitch-overlay');
let keySeq: string[] = [];
let glitchTimer: ReturnType<typeof setTimeout> | undefined;

window.addEventListener('keydown', (e) => {
  keySeq.push(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  keySeq = keySeq.slice(-KONAMI_CODE.length);
  if (KONAMI_CODE.every((k, i) => keySeq[i] === k)) {
    keySeq = [];
    if (glitchOverlay) {
      glitchOverlay.hidden = false;
      clearTimeout(glitchTimer);
      glitchTimer = setTimeout(() => {
        glitchOverlay.hidden = true;
      }, 3200);
    }
  }
});

// --- Companion -------------------------------------------------

const companionAvatar = document.getElementById('companion-avatar');
const companionBubbleClose = document.getElementById('companion-bubble-close');

companionAvatar?.addEventListener('click', () => {
  quipIndex++;
  setCompanionMessage();
});
companionAvatar?.addEventListener('mouseenter', () => showCompanionBubble());
companionAvatar?.addEventListener('focus', () => showCompanionBubble());
companionAvatar?.addEventListener('mouseleave', () => {
  clearTimeout(companionHideTimer);
  companionHideTimer = setTimeout(hideCompanionBubble, 1200);
});
companionAvatar?.addEventListener('blur', () => {
  clearTimeout(companionHideTimer);
  companionHideTimer = setTimeout(hideCompanionBubble, 1200);
});
companionBubbleClose?.addEventListener('click', hideCompanionBubble);

syncScreenToHash();
setCompanionMessage(COMPANION_PEEK_MS);
