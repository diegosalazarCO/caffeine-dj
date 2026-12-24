/** What opens the sheet. Each DJ has another button for it. */
export const OPENER = '[aria-haspopup=dialog]';

/** The focus goes to the first of these that can have it. What is hidden or inert cannot. */
export function focusOn(...selectors: readonly string[]) {
  const all = selectors.flatMap((one) => [...document.querySelectorAll<HTMLElement>(one)]);
  all.find((one) => {
    one.focus();
    return one === document.activeElement;
  });
}
