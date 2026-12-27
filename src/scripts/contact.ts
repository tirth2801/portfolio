// The Contact screen's message window. Messages go to the Worker in
// workers/contact, which holds the destination address; nothing here knows it.

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  execute(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SEND_TIMEOUT_MS = 20_000;

const ERRORS: Record<string, string> = {
  rate_limited: "That's a few messages in a row. Wait a minute, then try again.",
  invalid_email: "That email address doesn't look right.",
  not_verified: "The spam check didn't pass. Your message is still here, so please try again.",
};
const DEFAULT_ERROR = "That didn't send. Your message is still here, so please try again.";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const dialog = $<HTMLDialogElement>('contact-dialog');
const form = $<HTMLFormElement>('contact-form');
const message = $<HTMLTextAreaElement>('contact-message');
const email = $<HTMLInputElement>('contact-email');
const emailField = $('contact-email-field');
const emailAdd = $<HTMLButtonElement>('contact-email-add');
const errorEl = $('contact-error');
const count = $('contact-count');
const sendButton = $<HTMLButtonElement>('contact-send');
const sent = $('contact-sent');
const check = $('contact-check');

let turnstileLoading: Promise<Turnstile> | undefined;
let sending = false;

// Loaded only once someone opens the window, so other visitors never fetch it.
function loadTurnstile() {
  turnstileLoading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
    script.onerror = () => {
      script.remove();
      turnstileLoading = undefined; // let the next attempt retry
      reject(new Error('turnstile'));
    };
    document.head.append(script);
  });
  return turnstileLoading;
}

/** Runs the spam check. It stays invisible unless Cloudflare wants a click. */
async function getToken() {
  const turnstile = await loadTurnstile();
  const holder = document.createElement('div');
  check.replaceChildren(holder);
  let id = '';
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error('turnstile'));
      id = turnstile.render(holder, {
        sitekey: dialog.dataset.sitekey,
        action: 'contact',
        theme: 'dark',
        size: 'flexible',
        appearance: 'interaction-only',
        execution: 'execute',
        callback: resolve,
        'error-callback': fail,
        'timeout-callback': fail,
        'unsupported-callback': fail,
      });
      turnstile.execute(id);
    });
  } finally {
    if (id) turnstile.remove(id);
    check.replaceChildren();
  }
}

function showError(text: string) {
  errorEl.textContent = text;
  errorEl.hidden = !text;
}

function setEmailOpen(open: boolean) {
  emailField.hidden = !open;
  emailAdd.hidden = open;
  emailAdd.setAttribute('aria-expanded', String(open));
  if (!open) email.value = '';
}

function updateCount() {
  count.textContent = `${message.value.length} / ${message.maxLength}`;
}

function setSending(value: boolean) {
  sending = value;
  sendButton.disabled = value;
  sendButton.textContent = value ? 'SENDING…' : 'SEND MESSAGE';
}

function open() {
  // A draft survives closing the window; only a sent message clears it.
  form.hidden = false;
  sent.hidden = true;
  if (!sending) showError('');
  dialog.showModal();
  message.focus();
  loadTurnstile().catch(() => {}); // reported on send, if it still fails then
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  const text = message.value.trim();
  const from = email.value.trim();
  if (!text) {
    showError('Write a message first.');
    message.focus();
    return;
  }
  if (from && !EMAIL_PATTERN.test(from)) {
    showError(ERRORS.invalid_email);
    email.focus();
    return;
  }

  showError('');
  setSending(true);
  try {
    const token = await getToken();
    const res = await fetch(dialog.dataset.endpoint!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, email: from, token }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: '' }));
      showError(ERRORS[error] ?? DEFAULT_ERROR);
      return;
    }
    $('contact-sent-note').textContent = from
      ? `Thanks for writing. If I reply, it'll be to ${from}.`
      : 'Thanks for writing. I read every message.';
    form.reset();
    setEmailOpen(false);
    updateCount();
    form.hidden = true;
    sent.hidden = false;
    if (dialog.open) sent.focus();
  } catch {
    showError(DEFAULT_ERROR);
  } finally {
    setSending(false);
  }
});

message.addEventListener('input', updateCount);
emailAdd.addEventListener('click', () => {
  setEmailOpen(true);
  email.focus();
});
$('contact-email-remove').addEventListener('click', () => {
  setEmailOpen(false);
  emailAdd.focus();
});
$('contact-open').addEventListener('click', open);
dialog.querySelectorAll('[data-contact-close]').forEach((el) => el.addEventListener('click', () => dialog.close()));
// Back can change the screen underneath the window.
window.addEventListener('hashchange', () => dialog.close());

export {};
