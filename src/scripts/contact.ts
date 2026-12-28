// The Contact screen's message window. Messages go to the Worker in
// workers/contact, which holds the destination address; nothing here knows it.

import { isEmail, suggestDomain } from './email';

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
const LOAD_TIMEOUT_MS = 15_000;
const CHECK_TIMEOUT_MS = 30_000;
const CLICK_TIMEOUT_MS = 180_000; // Cloudflare is waiting for the visitor
const SEND_TIMEOUT_MS = 20_000;

const ERRORS: Record<string, string> = {
  rate_limited: "That's a few messages in a row. Wait a minute, then try again.",
  not_verified: "The spam check didn't pass. Your message is still here, so please try again.",
};
// Short enough for one line on a small phone. A second line would move the
// buttons just as someone presses one, since pressing is what shows it.
const EMAIL_ERROR = 'Enter a valid email, or remove it.';
const DOMAIN_ERROR = "That address can't receive email.";
const DEFAULT_ERROR = "That didn't send. Your message is still here, so please try again.";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const dialog = $<HTMLDialogElement>('contact-dialog');
const form = $<HTMLFormElement>('contact-form');
const message = $<HTMLTextAreaElement>('contact-message');
const email = $<HTMLInputElement>('contact-email');
const emailField = $('contact-email-field');
const emailHint = $('contact-email-hint');
const emailNote = $('contact-email-note');
const emailSuggest = $<HTMLButtonElement>('contact-email-suggest');
const emailError = $('contact-email-error');
const emailAdd = $<HTMLButtonElement>('contact-email-add');
const emailRemove = $<HTMLButtonElement>('contact-email-remove');
const errorEl = $('contact-error');
const count = $('contact-count');
const sendButton = $<HTMLButtonElement>('contact-send');
const sent = $('contact-sent');
const check = $('contact-check');
const closeButtons = dialog.querySelectorAll<HTMLButtonElement>('[data-contact-close]');

let turnstileLoading: Promise<Turnstile> | undefined;
// 'checking' can still be cancelled; once 'posting', the message is on its way.
let phase: 'idle' | 'checking' | 'posting' = 'idle';
let checkAbort: AbortController | undefined;
// Domains the Worker looked up and found can't receive email.
const deadDomains = new Set<string>();

// Loaded only once someone opens the window, so other visitors never fetch it.
function loadTurnstile() {
  turnstileLoading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      turnstileLoading = undefined; // let the next attempt retry
      reject(new Error('turnstile'));
    };
    const timer = setTimeout(fail, LOAD_TIMEOUT_MS);
    script.src = TURNSTILE_SRC;
    script.onload = () => {
      if (!window.turnstile) return fail(); // some blockers serve an empty stub
      clearTimeout(timer);
      resolve(window.turnstile);
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return turnstileLoading;
}

/** Runs the spam check. It stays invisible unless Cloudflare wants a click. */
async function getToken(signal: AbortSignal) {
  const turnstile = await loadTurnstile();
  signal.throwIfAborted();
  const holder = document.createElement('div');
  check.replaceChildren(holder);
  let id = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error('turnstile'));
      const failAfter = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(fail, ms);
      };
      signal.addEventListener('abort', fail);
      failAfter(CHECK_TIMEOUT_MS);
      id = turnstile.render(holder, {
        sitekey: dialog.dataset.sitekey,
        action: 'contact',
        theme: 'dark',
        size: 'flexible',
        appearance: 'interaction-only',
        execution: 'execute',
        callback: resolve,
        'before-interactive-callback': () => failAfter(CLICK_TIMEOUT_MS),
        'after-interactive-callback': () => failAfter(CHECK_TIMEOUT_MS),
        'error-callback': fail,
        'timeout-callback': fail,
        'unsupported-callback': fail,
      });
      turnstile.execute(id);
    });
  } finally {
    clearTimeout(timer);
    if (id) turnstile.remove(id);
    check.replaceChildren();
  }
}

function showError(text: string, field?: HTMLElement) {
  errorEl.textContent = text;
  errorEl.hidden = !text;
  message.setAttribute('aria-invalid', String(field === message));
  if (field === message) message.setAttribute('aria-describedby', 'contact-error');
  else message.removeAttribute('aria-describedby');
  field?.focus();
}

function updateSend() {
  sendButton.disabled = phase !== 'idle' || !emailError.hidden;
}

const domainOf = (address: string) => address.split('@').at(-1)!.toLowerCase();

function emailProblem() {
  const address = email.value.trim();
  // A half-typed address can read as empty, so ask the browser about that too.
  if (address ? !isEmail(address) : email.validity.badInput) return EMAIL_ERROR;
  return deadDomains.has(domainOf(address)) ? DOMAIN_ERROR : '';
}

/** Marks the email field as wrong, which also blocks sending until it's fixed or removed. */
function flagEmail(problem: string) {
  emailError.textContent = problem;
  emailError.hidden = !problem;
  email.setAttribute('aria-invalid', String(!!problem));
  email.setAttribute('aria-describedby', problem ? 'contact-email-error' : 'contact-email-hint');
  updateSend();
}

/** Offers a fix for a likely typo. It takes the hint's line, so nothing moves, and never blocks sending. */
function updateSuggestion(typing = false) {
  const domain = suggestDomain(email.value.trim(), typing);
  // Tapping it blurs the field, which lands here mid-tap. Safari drops the tap
  // if the button's text is replaced, so leave it alone unless it changed.
  if (emailSuggest.dataset.domain !== domain) {
    emailSuggest.textContent = domain && `Did you mean ${domain}?`;
    emailSuggest.dataset.domain = domain;
  }
  emailSuggest.hidden = !domain;
  emailHint.hidden = !!domain || !emailError.hidden;
  emailNote.hidden = emailHint.hidden && !domain;
}

function checkEmail(problem = emailProblem()) {
  flagEmail(problem);
  updateSuggestion();
}

function setEmailOpen(open: boolean) {
  emailField.hidden = !open;
  emailAdd.hidden = open;
  emailAdd.setAttribute('aria-expanded', String(open));
  if (!open) {
    email.value = '';
    checkEmail();
  }
}

function updateCount() {
  count.textContent = `${message.value.length} / ${message.maxLength}`;
}

function setPhase(value: typeof phase) {
  phase = value;
  const busy = value !== 'idle';
  updateSend();
  sendButton.textContent = busy ? 'SENDING…' : 'SEND MESSAGE';
  message.readOnly = email.readOnly = busy;
  emailAdd.disabled = emailRemove.disabled = emailSuggest.disabled = busy;
  closeButtons.forEach((el) => (el.disabled = value === 'posting'));
}

function open() {
  dialog.showModal();
  if (sent.hidden) message.focus();
  loadTurnstile().catch(() => {}); // reported on send, if it still fails then
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (phase !== 'idle') return;
  const text = message.value.trim();
  const from = email.value.trim();
  if (!text) return showError('Write a message first.', message);
  const problem = emailProblem();
  if (problem) {
    showError('');
    checkEmail(problem);
    email.focus();
    return;
  }

  showError('');
  const abort = (checkAbort = new AbortController());
  setPhase('checking');
  try {
    const token = await getToken(abort.signal);
    abort.signal.throwIfAborted();
    setPhase('posting');
    const res = await fetch(dialog.dataset.endpoint!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, email: from, token }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: '' }));
      if (error === 'invalid_email' || error === 'invalid_domain') {
        if (error === 'invalid_domain') deadDomains.add(domainOf(from));
        checkEmail(error === 'invalid_domain' ? DOMAIN_ERROR : EMAIL_ERROR);
        email.focus();
      } else {
        showError(ERRORS[error] ?? DEFAULT_ERROR);
      }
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
    if (!abort.signal.aborted) showError(DEFAULT_ERROR);
  } finally {
    // A cancelled attempt may settle after a newer one has started.
    if (checkAbort === abort) {
      setPhase('idle');
      // Disabling the button dropped its focus. Give it back after a failure.
      if (dialog.open && !errorEl.hidden) sendButton.focus();
    }
  }
});

// Called directly as well as from the close event, which fires late enough for
// a spam check to finish, and the message to go out, after someone cancels.
function cancelCheck() {
  if (phase !== 'checking') return;
  checkAbort?.abort();
  checkAbort = undefined;
  setPhase('idle');
}

// A draft survives closing the window; only a sent message clears it.
function onClosed() {
  cancelCheck();
  showError('');
  form.hidden = false;
  sent.hidden = true;
}

let closeHandled = false;
function closeDialog() {
  closeHandled = true;
  dialog.close();
  onClosed();
}

// Only Escape still needs this. After closeDialog the event can arrive late
// enough to wipe the result of a message that finished sending in between.
dialog.addEventListener('close', () => {
  if (!closeHandled) onClosed();
  closeHandled = false;
});
dialog.addEventListener('cancel', (e) => {
  // Escape can't take back a message that is already on its way.
  if (phase === 'posting') e.preventDefault();
  else cancelCheck();
});

message.addEventListener('input', updateCount);
// Judge the address once they leave the field, not while they type it. After
// that, clear the warning as soon as it's right.
email.addEventListener('blur', () => checkEmail());
email.addEventListener('input', () => {
  if (!emailError.hidden) flagEmail(emailProblem());
  updateSuggestion(true);
});
emailSuggest.addEventListener('click', () => {
  const address = email.value.trim();
  email.value = address.slice(0, address.indexOf('@') + 1) + emailSuggest.dataset.domain;
  checkEmail();
  email.focus();
});
emailAdd.addEventListener('click', () => {
  setEmailOpen(true);
  email.focus();
});
emailRemove.addEventListener('click', () => {
  setEmailOpen(false);
  emailAdd.focus();
});
$('contact-open').addEventListener('click', open);
closeButtons.forEach((el) => el.addEventListener('click', closeDialog));
// Back can change the screen underneath the window.
// Skip it when already closed, or a result that arrived meanwhile would be lost.
window.addEventListener('hashchange', () => {
  if (dialog.open) closeDialog();
});

export {};
