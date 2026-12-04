import { useEffect, useSyncExternalStore } from 'react';

// THE CONSOLE SHELL'S OWN BOXES: the plan prompt, the size question and KWAZO's Business Terms each open by themselves
// when the console opens. One at a time: the Business Terms' box waits while either of the others is open, so an owner
// never sees two boxes stacked (15c, round one).

const openBoxes = new Set();
const listeners = new Set();
const tell = () => {
  for (const listener of listeners) listener();
};

/** Marks the shell box `name` open while `isOpen`. */
export function useShellBoxOpen(name, isOpen) {
  useEffect(() => {
    if (!isOpen) return undefined;
    openBoxes.add(name);
    tell();
    return () => {
      openBoxes.delete(name);
      tell();
    };
  }, [name, isOpen]);
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const anyOpen = () => openBoxes.size > 0;

/** Whether the plan prompt or the size question is open now. */
export function useShellBoxWaiting() {
  return useSyncExternalStore(subscribe, anyOpen, anyOpen);
}
