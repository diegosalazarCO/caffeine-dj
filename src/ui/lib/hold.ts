/**
 * Reports pressing and letting go, also while another finger is on the pad. Everything that takes the
 * finger away counts as letting go, or a phone call would leave the button stuck.
 */
export function hold(onChange: (held: boolean) => void) {
  return (button: HTMLElement) => {
    let finger: number | null = null;
    const press = (event: PointerEvent) => {
      if (finger !== null || event.button !== 0) return;
      finger = event.pointerId;
      button.setPointerCapture(finger);
      onChange(true);
    };
    const release = (event: PointerEvent) => {
      if (event.pointerId !== finger) return;
      finger = null;
      onChange(false);
    };
    const key = (event: KeyboardEvent) => {
      if (!['Enter', ' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
      onChange(event.type === 'keydown');
    };
    // The long press menu of Android and desktop.
    const refuse = (event: Event) => event.preventDefault();
    button.addEventListener('contextmenu', refuse);
    button.addEventListener('pointerdown', press);
    button.addEventListener('keydown', key);
    button.addEventListener('keyup', key);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      button.addEventListener(type, release);
  };
}
