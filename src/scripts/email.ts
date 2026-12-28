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
