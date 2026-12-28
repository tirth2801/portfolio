// Catches malformed addresses only: nothing here can tell whether a mailbox
// exists. Keep this at least as strict as the Worker's own check
// (workers/contact), so an address accepted here is never refused there.
// tests/worker.spec.ts compares the two.
const LOCAL = /^[^\s\p{C}@<>",;:()[\]\\]{1,64}$/u;
const LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?$/u;

export function isEmail(address: string) {
  const parts = address.split('@');
  if (parts.length !== 2 || address.length > 254) return false;
  const [local, domain] = parts;
  const labels = domain.split('.');
  const ending = labels.at(-1)!;
  return (
    LOCAL.test(local) &&
    !/^\.|\.\.|\.$/.test(local) &&
    labels.length > 1 &&
    labels.every((label) => LABEL.test(label)) &&
    ending.length > 1 &&
    !/^\d+$/.test(ending)
  );
}

const POPULAR = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'protonmail.com'];
const REAL_LOOKALIKES = ['mail.com', 'email.com', 'ymail.com'];
const COM_TYPO = /\.(?:con|cmo|ocm|vom|xom|cpm|comm|coom)$/; // none of these endings exist

/** True when one wrong, missing, extra or swapped character separates the two. */
function oneSlipApart(a: string, b: string) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a === b) return false;
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

/**
 * The domain someone probably meant, such as gmail.com for gmial.com, or ''.
 * While they are still `typing`, stay quiet about anything that may just be unfinished.
 */
export function suggestDomain(address: string, typing = false) {
  if (!isEmail(address)) return '';
  const typed = address.split('@')[1].toLowerCase();
  const domain = typing ? typed : typed.replace(COM_TYPO, '.com');
  const match = REAL_LOOKALIKES.includes(domain) ? undefined : POPULAR.find((p) => oneSlipApart(domain, p));
  if (typing && match?.startsWith(typed)) return '';
  return match ?? (domain === typed ? '' : domain);
}
