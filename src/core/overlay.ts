/** The lock screen: nothing behind it may react to keys or pastes. */
export const WELCOME_SELECTOR = '[data-welcome]';

/** `true` while a dialog, the home screen or the lock screen is over the editor. */
export function editorCovered(): boolean {
  return !!document.querySelector(`.dialog-backdrop, [data-home-screen], ${WELCOME_SELECTOR}`);
}
