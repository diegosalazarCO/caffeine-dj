import { expect, it } from 'vitest';
import { press } from './press.ts';

/** A button and how often it was pressed. */
function pressed(strikes?: () => boolean) {
  const button = new EventTarget() as HTMLElement;
  let count = 0;
  press(() => count++, strikes)(button);
  const send = (type: string, what: object) =>
    void button.dispatchEvent(Object.assign(new Event(type), what));
  return {
    down: (which = 0) => send('pointerdown', { button: which }),
    /** A browser counts the clicks of a pointer from 1. Those of a key or a screen reader have 0. */
    click: (detail: number) => send('click', { detail }),
    count: () => count,
  };
}

it('acts when the finger comes down, and not again for the click after it', () => {
  const { down, click, count } = pressed();
  down();
  expect(count()).toBe(1);
  click(1);
  expect(count()).toBe(1);
  down();
  click(2);
  expect(count()).toBe(2);
});

it('acts for each finger, also when the browser makes no click of it', () => {
  const { down, count } = pressed();
  down();
  down();
  expect(count()).toBe(2);
});

it('acts once for a key or a screen reader, also after a finger without a click', () => {
  const { down, click, count } = pressed();
  click(0);
  expect(count()).toBe(1);
  down();
  click(0);
  expect(count()).toBe(3);
});

it('does nothing for the other buttons of a mouse', () => {
  const { down, count } = pressed();
  down(2);
  expect(count()).toBe(0);
});

it('waits for the click where a finger may want to scroll', () => {
  const { down, click, count } = pressed(() => false);
  down();
  expect(count()).toBe(0);
  click(1);
  expect(count()).toBe(1);
});
