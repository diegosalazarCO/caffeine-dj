// What the figure hands to the painter: plain numbers, so that a test can look at every point without a screen.

/** How a cable is drawn. Where the sound makes it wider than at rest it opens, and never becomes a thick bar. */
export const CABLES = {
  /** One smooth line. */
  plain: 0,
  /** Opens into two walls with a wire between them. */
  strong: 1,
  /** Two strands around each other, which come apart. */
  rope: 2,
  /** A sleeve of fine wires that cross. */
  braid: 3,
} as const;

/** What sits on a cable. */
export const PARTS = {
  jack: 10,
  usb: 11,
  pins: 12,
  bead: 13,
  /** A clip around the end of a rope or a sleeve, as high as the part says. */
  ring: 14,
  /** The grip of a toe, and its metal, which begins inside the grip, so that it can slide out of it. */
  grip: 15,
  metal: 16,
  /** The end of an old cable in a mix. The point is its mouth, and the cable comes out at its other end. */
  socket: 17,
  /** A long nail at the end of a finger. */
  nail: 18,
  /** The wires at the end of a cable without a plug. */
  fray: 19,
  /** The stone of a ring: a knob to turn. */
  knob: 20,
  /** A short sleeve around a cable, where others come out of it. */
  cuff: 21,
} as const;

/** The skin of a limb: the page between its two edges, which hides what is behind it. */
export const SKIN = 30;

/**
 * How far each part reaches beyond its point, in heights. The cable comes in at the point, from behind, except for
 * a bead, a ring, a knob and a cuff, which sit around it and reach as far to both sides.
 */
export const REACHES = {
  jack: 3.5,
  usb: 2.25,
  pins: 1.85,
  bead: 1.3,
  ring: 0.35,
  grip: 1.6,
  metal: 3.2,
  socket: 1.6,
  nail: 3.2,
  fray: 1.9,
  knob: 0.35,
  cuff: 0.65,
} as const satisfies Record<keyof typeof PARTS, number>;

/** Numbers for each point, each style and each piece. */
export const [POINT, STYLE, PIECE] = [4, 8, 2];

export interface Scene {
  /** The part of the room that the leg can ever reach, in CSS pixels. All points count from its corner. */
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /**
   * Of a cable: x, y, half its width now, and how far along the resting cable, in pixels. The line is a cubic
   * B-spline, so it starts at the second of its points, or at the first if that stands there three times.
   *
   * A part has two: x, y and the direction it points in (a unit vector), then half its height, how long
   * it looks from here (1 is its full length), 0 and 0.
   *
   * The skin has one for each row: x and y of the one edge, and then of the other.
   *
   * Where the half width or height is 0 or less, nothing shows, not even a gap.
   */
  readonly points: Float32Array;
  /**
   * Its kind; half its width at rest; how wide the page shows on each side of it, in pixels; how far a rope or
   * a braid has turned, in turns; turns for each pixel along it.
   *
   * Then the break that runs down a cable when it goes over to the next song: where along the cable it begins and
   * where it ends, in pixels. Equal is no break. In it nothing shows, not even a gap. At its beginning, at its end
   * and on both sides of the break a cable has a round end, as a pen with a round tip would leave it.
   *
   * Last, its ink: 0 is the figure's own, and the player has no other. From 1 on it is one of the inks that a page
   * gives its painter besides (`Colours.inks`).
   */
  readonly styles: Float32Array;
  /**
   * From back to front: the first point and the style of each. A piece of a cable takes four points in a row,
   * a part or a piece of skin two.
   */
  readonly pieces: Uint16Array;
}
