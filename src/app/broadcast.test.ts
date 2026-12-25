import { expect, it, vi } from 'vitest';
import { SourceUnreachable } from '../core/ports.ts';
import { Broadcast, type BroadcastView } from './broadcast.ts';

function setUp() {
  let play: (piece: ArrayBuffer) => void = () => {};
  const stopRecording = vi.fn();
  const recorder = { record: (onPiece: typeof play) => ((play = onPiece), stopRecording) };
  const arrived: number[] = [];
  const numbers: number[] = [];
  const antenna = {
    open: vi.fn(async () => ({ code: 'abc', link: 'http://192.168.0.2:8766/abc' })),
    send: vi.fn(async (_code: string, number: number, piece: ArrayBuffer) => {
      arrived.push(piece.byteLength);
      numbers.push(number);
    }),
  };
  const broadcast = new Broadcast(recorder, antenna);
  let view!: BroadcastView;
  broadcast.subscribe((now) => (view = now));
  const piece = async (bytes: number) => {
    play(new ArrayBuffer(bytes));
    await vi.waitFor(() => {});
  };
  return { broadcast, antenna, arrived, numbers, piece, stopRecording, view: () => view };
}

it('sends every piece in order, also after a gap in the line, and says goodbye', async () => {
  const { broadcast, antenna, arrived, numbers, piece, stopRecording, view } = setUp();
  await broadcast.start();
  expect(view()).toEqual({ state: 'on', link: 'http://192.168.0.2:8766/abc', problem: null });
  await piece(1);
  antenna.send.mockRejectedValueOnce(new SourceUnreachable('No network'));
  await piece(2);
  expect(arrived).toEqual([1]);
  await piece(3);
  expect(arrived).toEqual([1, 2, 3]);
  expect(numbers).toEqual([0, 1, 2]);
  broadcast.stop();
  expect(arrived).toEqual([1, 2, 3, 0]);
  expect(stopRecording).toHaveBeenCalledOnce();
  expect(view().state).toBe('off');
});

it('says why when it cannot begin, when the Mac ends it and when the Mac stays away', async () => {
  const { broadcast, antenna, piece, view } = setUp();
  antenna.open.mockRejectedValueOnce(new Error('Connect your Mac to your Wi-Fi first.'));
  await broadcast.start();
  expect(view()).toMatchObject({ state: 'off', problem: 'Connect your Mac to your Wi-Fi first.' });

  await broadcast.start();
  antenna.send.mockRejectedValueOnce(new Error('The broadcast is over.'));
  await piece(1);
  expect(view()).toMatchObject({ state: 'off', problem: 'The broadcast is over.' });

  await broadcast.start();
  antenna.send.mockRejectedValue(new SourceUnreachable('No network'));
  for (let i = 0; i < 60; i++) await piece(1);
  expect(view().state).toBe('on');
  await piece(1);
  expect(view()).toMatchObject({ state: 'off', problem: expect.stringContaining('Mac') });
});
