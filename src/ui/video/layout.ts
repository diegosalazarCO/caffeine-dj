// Where a figure stands in the picture of a video.
import type { Size } from '../lib/pad.ts';
import type { Room } from '../leg/room.ts';

/**
 * The whole picture is the room of the figure. In the player a figure makes room for what lies on it: the one leg for
 * the words below the handle of the pad, the hand for the names of the songs above it. A film has no pad, so its
 * handle is out of the picture, above it, and every figure is as large as the picture allows, and in the middle of it.
 */
export const roomOf = ({ width, height }: Size): Room => ({ width, height, handle: -height });
