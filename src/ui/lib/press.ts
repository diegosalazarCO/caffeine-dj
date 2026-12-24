/**
 * What a press on a button does. One that strikes acts as soon as a finger comes down, as a drum does: of several fingers, a
 * browser makes a click only of the first. The click that follows is then not another press. A key or a screen reader
 * makes nothing but a click. Not for buttons that a finger may want to scroll from.
 */
export function press(onpress: () => unknown, strikes: () => boolean = () => true) {
  return (button: HTMLElement) => {
    let struck = false;
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      struck = strikes();
      if (struck) onpress();
    };
    const click = ({ detail }: MouseEvent) => {
      const isSecond = struck && detail > 0;
      struck = false;
      if (!isSecond) onpress();
    };
    button.addEventListener('pointerdown', down);
    button.addEventListener('click', click);
    return () => {
      button.removeEventListener('pointerdown', down);
      button.removeEventListener('click', click);
    };
  };
}
