import { expect, test } from 'vitest';
import { kickAndOrgan } from './fake-sound.ts';
import { BANDS, FRAMES, PICTURE_SAMPLES, pictureMaker } from './picture.ts';

test('draws the picture that librosa draws', () => {
  expect(PICTURE_SAMPLES).toBe(48_128);
  const picture = pictureMaker()(kickAndOrgan(3.008, 16_000));
  expect(picture.length).toBe(FRAMES * BANDS);

  // Frame, band and value, from librosa 1.1.
  const original: [number, number, number][] = [
    [0, 0, 3.4865],
    [0, 13, 3.6562],
    [20, 24, 3.275],
    [31, 7, 2.2212],
    [93, 40, 1.4507],
    [125, 2, 5.9909],
    [125, 60, 0],
    [186, 0, 4.233],
    [186, 95, 0.1499],
  ];
  for (const [frame, band, value] of original)
    expect(picture[frame * BANDS + band], `frame ${frame}, band ${band}`).toBeCloseTo(value, 3);
  const mean = picture.reduce((sum, value) => sum + value, 0) / picture.length;
  expect(mean).toBeCloseTo(0.785, 3);
});
