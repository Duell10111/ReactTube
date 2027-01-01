/**
 * Tells the navigation that the session now belongs to somebody else. The
 * account state lives above the navigation and cannot reach it through hooks.
 */
export interface AccountSwitch {
  /** Open screens show another account's data and have to go. */
  resetScreens: boolean;
  /** Continue on the account list instead of the start screen. */
  showAccounts?: boolean;
}

type Listener = (event: AccountSwitch) => void;

const listeners = new Set<Listener>();

export function notifyAccountSwitch(event: AccountSwitch) {
  listeners.forEach(listener => listener(event));
}

export function addAccountSwitchListener(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
