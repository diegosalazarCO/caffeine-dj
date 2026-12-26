// One limb of the figure: its body, the cables on it, and everything that sits on them, hangs from them or flies off them.
import { partWay } from '../../core/lib/share.ts';
import { Aside } from './aside.ts';
import { bowsOf, gapsOf } from './bows.ts';
import type { Kind, Spec } from './cables.ts';
import type { Movement } from './dance.ts';
import type { LimbDesign } from './design.ts';
import type { Handover } from './handover.ts';
import { Hanging, roomFor } from './hang.ts';
import { chance, layCables, type Cable } from './lay.ts';
import { Placer } from './place.ts';
import { partsOf, Plugs, type Part } from './plugs.ts';
import { Rings } from './rings.ts';
import type { Room, Walls } from './room.ts';
import { CABLES, POINT, STYLE } from './scene.ts';
import { ROWS } from './shape.ts';
import { skinAt, type Bend, type Skin } from './skin.ts';
import { RUN_S, slowerOf, type Ears, type Sounds } from './sounds.ts';
import { Spring, stepsIn } from './swing.ts';
import { Ties } from './ties.ts';

/** The toes are keys, each with a voice of its own. They answer one after the other. */
const KEYS = {
  laterS: 0.03,
  /** The one with the loudest voice goes down the furthest, or they would look like one foot that taps. */
  apart: 1.3,
  /** A sound as loud as this presses a toe all the way down. */
  full: 0.77,
};
/** The voices of the kick and of the bass. */
const [KICK, BASS] = [0, 1];
/** In a mix a plug that arrives in its toe gives that a blow of this speed, and the toe answers with all it has. */
const LANDS = 58;
/** How the painter draws each kind, and how wide the page shows beside it, in pixels. */
const LOOKS: Record<Kind, { readonly kind: number; readonly gap: number }> = {
  strong: { kind: CABLES.strong, gap: 1.15 },
  middle: { kind: CABLES.plain, gap: 0.75 },
  hair: { kind: CABLES.plain, gap: 0.6 },
  rope: { kind: CABLES.rope, gap: 1.25 },
  braid: { kind: CABLES.braid, gap: 1.25 },
  thrown: { kind: CABLES.plain, gap: 0.6 },
};
/** The turns of a coil lie so close together that a wider gap would hide each behind the next. */
const COILED = { kind: CABLES.plain, gap: 0.3 };
/** A whole turn of a rope and of a sleeve is so long, in halves of its width. */
const PITCH: Partial<Record<Kind, number>> = { rope: 6.6, braid: 8.1 };
/** How fast a rope turns, in turns a second: a little always, and more in its voice. A sleeve has many wires. */
const TWIST = { always: 0.1, more: 1.1, sleeve: 0.25 };

/** A limb that has been laid, before the figure knows how many numbers it needs. */
export interface Laid {
  readonly design: LimbDesign;
  readonly body: Skin;
  readonly cables: readonly Cable[];
  readonly parts: readonly Part[];
  /** How long each loose cable hangs. */
  readonly lengths: ReadonlyMap<Spec, number>;
  readonly bend: Bend;
}

/**
 * Lays the cables of a limb that stands still. Its `body` counts from the corner of the picture, and `inRoom` is the same
 * one, counted from the corner of the room. `after` is how many cables and points the limbs before it have.
 */
export function layLimb(
  design: LimbDesign,
  body: Skin,
  inRoom: Skin,
  room: Room,
  after: { readonly cables: number; readonly points: number },
  sparesWords: boolean,
): Laid {
  const { steps } = design;
  const { scale } = body.stand;
  const { tips } = body.shape;
  const specs = design.cables.filter(({ least = 0 }) => scale >= least);
  const lengths = new Map(
    specs
      .filter(({ hangs }) => hangs)
      .map((spec) => [spec, roomFor(spec, inRoom, steps.furthest, room, sparesWords)]),
  );
  const bend = { turn: 0, lift: 0, give: 0, keys: new Float64Array(tips.length) };
  body.bend(bend);
  const cables = layCables(
    body,
    specs.filter((spec) => lengths.get(spec) !== 0),
    (spec) => {
      const long = lengths.get(spec);
      return long ? gapsOf(bowsOf(spec, long, scale), long) : [];
    },
    after,
  );
  return { design, body, cables, parts: partsOf(cables, tips, scale), lengths, bend };
}

/** What all limbs of a figure share. */
export interface Shared {
  readonly points: Float32Array;
  readonly styles: Float32Array;
  readonly sounds: Sounds;
  readonly handover: Handover;
  readonly walls: Walls;
}

export class Limb {
  readonly cables: readonly Cable[];
  readonly plugs: Plugs;
  private readonly body: Skin;
  private readonly bend: Bend;
  private readonly steps: LimbDesign['steps'];
  private readonly shared: Shared;
  private readonly hanging: readonly Hanging[];
  private readonly placer: Placer;
  readonly outline: readonly [front: Cable, back: Cable];
  private readonly aside: Aside;
  private readonly ties: Ties;
  private readonly rings: readonly Rings[];
  private readonly kicked: Spring;
  /** How strong the kick was a moment ago. */
  private kick = 0;
  private readonly keys: readonly Spring[];
  /**
   * For each toe the strong cable that goes into it, or else an edge of the limb. With that one the toe goes over to the
   * next song.
   */
  readonly toeCables: readonly Cable[];
  /** How far it is behind the first limbs while the figure comes or goes, in pixels. */
  readonly after: number;
  /** How strong the voice of each toe is, and how far that has pressed it down. */
  private readonly heard: Float64Array;
  private readonly played: Float64Array;

  /** Its parts have their points and styles from `firstPart` and `firstStyle` on. */
  constructor(laid: Laid, shared: Shared, firstPart: number, firstStyle: number) {
    const { design, body, cables, parts, lengths, bend } = laid;
    const { points, styles, handover, sounds, walls } = shared;
    const { scale } = body.stand;
    const { tips } = body.shape;
    this.cables = cables;
    this.body = body;
    this.bend = bend;
    this.shared = shared;
    this.steps = design.steps;
    this.after = (design.after ?? 0) * scale;
    const { kick, keys } = design.steps;
    this.kicked = new Spring(kick.hz, kick.damping);
    this.heard = new Float64Array(tips.length);
    this.played = new Float64Array(tips.length);
    this.keys = tips.map(() => new Spring(keys.hz, keys.damping));
    this.plugs = new Plugs(parts, tips, scale, points, styles, firstPart, firstStyle);
    for (const { spec, id, half } of cables) {
      const { kind, gap } = spec.coiled ? COILED : LOOKS[spec.kind];
      const pitch = PITCH[spec.kind];
      styles.set([kind, half, gap, chance(id), pitch ? 1 / (pitch * half) : 0], id * STYLE);
    }
    const laidOf = (of: Spec) => cables.find(({ spec }) => spec === of)!;
    this.outline = [laidOf(design.outline[0]), laidOf(design.outline[1])];
    this.toeCables = tips.map(
      (_, toe) =>
        cables.findLast(({ spec }) => spec.kind === 'strong' && spec.toe === toe) ??
        this.outline[0],
    );
    this.rings = design.throws.map(
      ({ side, edge, lines }) =>
        new Rings(side, laidOf(edge), lines.map(laidOf), body, points, walls),
    );
    this.placer = new Placer(body, sounds, handover, walls, points);
    this.hanging = cables
      .filter(({ spec }) => spec.hangs)
      .map((cable) => new Hanging(cable, lengths.get(cable.spec)!, body, points));
    this.placeSkin(0);
    this.aside = new Aside(parts, cables, this.outline, points, scale * body.shape.size);
    this.ties = new Ties(cables, points, scale * body.shape.size);
    this.placeCables(0);
    for (const hanging of this.hanging) hanging.settle();
    this.finish();
  }

  get isStill(): boolean {
    return (
      this.rings.every((rings) => rings.isStill) &&
      this.kicked.isStill(0.005) &&
      this.keys.every((key) => key.isStill(0.002)) &&
      this.hanging.every((hanging) => hanging.isStill)
    );
  }

  /** `timeS` is how long the figure has danced. */
  move(movement: Movement, hearing: Ears, dtS: number, timeS: number): void {
    const { body, bend, shared } = this;
    const { sounds, handover } = shared;
    const { energy, mixed } = movement;
    this.swing(hearing, mixed, dtS);
    this.steps.bend(bend, movement, this.kicked.at);
    body.bend(bend);
    sounds.ripple(movement, body.reach);
    for (const rings of this.rings)
      rings.hear(sounds, hearing, handover.crossedAt(rings.edge.id, 0), dtS);
    this.placeCables(timeS);
    for (const hanging of this.hanging) {
      const { id, long } = hanging.cable;
      hanging.move(sounds, hearing, handover.crossedAt(id, long), energy, dtS);
    }
    this.twist(energy, dtS);
    this.finish();
  }

  /** The limb answers the kick at once, and each toe its own voice, once that has run down the limb. */
  private swing(ears: Ears, mixed: number, dtS: number): void {
    const { sounds, handover } = this.shared;
    const { kick: blow, keys } = this.steps;
    const { tips } = this.body.shape;
    for (const { spec, id } of this.cables)
      if (spec.toe !== undefined && handover.landed[id]) this.keys[spec.toe]!.push(LANDS);
    const steps = dtS > 0 ? stepsIn(dtS) : 0;
    const slower = slowerOf(ears);
    for (let step = 1; step <= steps; step++) {
      // How long before the end of this picture, in the time of the limb.
      const agoS = (dtS * (1 - step / steps)) / slower;
      const kick = sounds.level(ears, KICK, agoS, mixed);
      this.kicked.push(blow.speed * Math.max(0, kick - this.kick));
      this.kicked.step(blow.bass * sounds.level(ears, BASS, agoS, mixed), dtS / steps);
      this.kick = kick;
      let loudest = 0;
      for (let toe = 0; toe < tips.length; toe++) {
        const cable = this.toeCables[toe]!;
        const crossed = handover.crossedAt(cable.id, cable.long);
        const heardS = RUN_S + (KEYS.laterS * toe) / slower + agoS;
        this.heard[toe] = sounds.level(ears, tips[toe]!.voice, heardS, crossed);
        loudest = Math.max(loudest, this.heard[toe]!);
      }
      for (let toe = 0; toe < tips.length; toe++) {
        const pressed = (loudest / KEYS.full) * (this.heard[toe]! / (loudest || 1)) ** KEYS.apart;
        this.keys[toe]!.step(Math.min(1, pressed), dtS / steps);
      }
    }
    for (let toe = 0; toe < tips.length; toe++) {
      const at = Math.min(1, Math.max(-0.3, this.keys[toe]!.at));
      this.played[toe] = Math.max(0, at);
      this.bend.keys[toe] = keys.bend * at;
    }
  }

  private placeCables(timeS: number): void {
    this.placeSkin(timeS);
    this.aside.step();
    this.ties.pull();
    for (const rings of this.rings) rings.place();
  }

  /** Each cable where the skin, the waves and the sound put it, whatever the others do. */
  private placeSkin(timeS: number): void {
    const { placer, cables, outline } = this;
    placer.readOutline(outline[0], outline[1]);
    for (const cable of cables) if (!cable.spec.thrown) placer.place(cable, timeS);
  }

  /** What can only be done when all cables are in their place. */
  private finish(): void {
    for (const cable of this.cables) this.placer.close(cable);
    this.plugs.place(this.body, this.shared.handover, this.played);
  }

  /** Ropes turn, faster in their voice. */
  private twist(energy: number, dtS: number): void {
    const { sounds, handover, styles } = this.shared;
    for (const { spec, id, rows, along } of this.cables) {
      if (spec.kind !== 'rope' && spec.kind !== 'braid') continue;
      const middle = rows.length >> 1;
      const at = spec.voice * ROWS + rows[middle]!;
      const crossed = handover.crossedAt(id, along[middle]!);
      const level = partWay(sounds.live.levels[at]!, sounds.next.levels[at]!, crossed);
      const speed =
        (TWIST.always * energy + TWIST.more * level) * (spec.kind === 'braid' ? TWIST.sleeve : 1);
      const style = id * STYLE + 3;
      styles[style] = (styles[style]! - speed * dtS + 1) % 1;
    }
  }

  /**
   * Where both edges of the limb are now, for each row from `first` on: x and y of the one, then of the other. The two
   * cables of the outline say so, and where there are none the skin.
   */
  writeSkin(into: Float32Array, at: number, first: number): void {
    const { body, outline } = this;
    const { points } = this.shared;
    for (let row = first; row < ROWS; row++)
      for (let side = 0; side < 2; side++) {
        const cable = outline[side]!;
        const i = row - cable.rows[0]!;
        const to = at + (row - first) * POINT + 2 * side;
        // Where its way turns, a cable that draws an edge may go a hair beyond it.
        const isEdge = side ? cable.across[i]! >= 1 : cable.across[i]! <= 0;
        if (i > 0 && i < cable.rows.length && isEdge) {
          into[to] = points[(cable.first + i) * POINT]!;
          into[to + 1] = points[(cable.first + i) * POINT + 1]!;
        } else {
          const edge = side === 0 ? body.frontEdge : body.backEdge;
          const [x, y] = skinAt(body, row, edge[row]!);
          into[to] = x;
          into[to + 1] = y;
        }
      }
  }
}
