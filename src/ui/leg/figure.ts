// The figure behind the player: a woman's leg and foot made of audio cables, which dances to the beat and plays what
// it hears. It keeps all points in one list of numbers, and moves them for each picture.
import { partWay } from '../../core/lib/share.ts';
import { Aside } from './aside.ts';
import { Body, type Bend } from './body.ts';
import { bowsOf, gapsOf } from './bows.ts';
import { COMPOSITION, OUTLINE, type Kind, type Spec } from './cables.ts';
import type { Movement } from './dance.ts';
import { Handover } from './handover.ts';
import { Hanging, roomFor } from './hang.ts';
import { chance, layCables, type Cable } from './lay.ts';
import { Placer } from './place.ts';
import { partsOf, Plugs, type Part } from './plugs.ts';
import { boxOf, wallsOf, type Room } from './room.ts';
import { CABLES, PIECE, POINT, STYLE, type Scene } from './scene.ts';
import { ROWS, TOES } from './shape.ts';
import { Rings } from './rings.ts';
import { RUN_S, Sounds, type Ears } from './sounds.ts';
import { standIn } from './stand.ts';
import { Spring, stepsIn } from './swing.ts';
import { Ties } from './ties.ts';

/** The strongest kick makes the hip give way at this speed, in centimetres a second, and it springs back. */
const HIP = { speed: 17, hz: 2.6, damping: 0.42 };
/** The toes are five keys, from the bass in the big one to the treble. They bend by so many degrees, one after the other. */
const KEYS = {
  ...{ voices: [0, 3, 5, 7, 10], bend: 8, hz: 5.5, damping: 0.5, laterS: 0.03 },
  /** The one with the loudest voice goes down the furthest, or they would look like one foot that taps. */
  apart: 1.3,
  /** A sound as loud as this presses a toe all the way down. */
  full: 0.77,
};
/** In a mix a plug that arrives in its toe gives that a blow of this speed, and the toe answers with all it has. */
const LANDS = 58;
/** The last cable that is pulled out in a mix. */
const LAST_TURN = Math.max(...COMPOSITION.map(({ turn = 0 }) => turn));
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

export class Figure {
  readonly scene: Scene;
  private readonly body: Body;
  private readonly cables: readonly Cable[];
  private readonly hanging: readonly Hanging[];
  private readonly plugs: Plugs;
  private readonly sounds = new Sounds();
  private readonly handover: Handover;
  private readonly placer: Placer;
  private readonly outline: readonly [front: Cable, back: Cable];
  private readonly aside: Aside;
  private readonly ties: Ties;
  private readonly rings: readonly [front: Rings, back: Rings];
  private readonly hip = new Spring(HIP.hz, HIP.damping);
  /** How strong the kick was a moment ago. */
  private kick = 0;
  private readonly keys = TOES.map(() => new Spring(KEYS.hz, KEYS.damping));
  /** For each toe the strong cable that goes into it. With that one the toe goes over to the next song. */
  private readonly toeCables: readonly Cable[];
  /** How strong the voice of each toe is, and how far that has pressed it down. */
  private readonly heard = new Float64Array(TOES.length);
  private readonly played = new Float64Array(TOES.length);
  private readonly bend: Bend & { readonly keys: Float64Array } = {
    ...{ turn: 0, lift: 0, give: 0, keys: new Float64Array(TOES.length) },
  };
  /** How long the leg has danced, in seconds. */
  private timeS = 0;
  private rests = true;

  constructor(room: Room) {
    const stand = standIn(room, room.handle);
    const box = boxOf(stand, room);
    this.body = new Body({ ...stand, x: stand.x - box.x, y: stand.y - box.y });
    const inRoom = new Body(stand);
    const specs = COMPOSITION.filter(({ least = 0 }) => stand.scale >= least);
    const lengths = new Map(
      specs.filter(({ hangs }) => hangs).map((spec) => [spec, roomFor(spec, inRoom, room)]),
    );
    this.body.bend(this.bend);
    this.cables = layCables(
      this.body,
      specs.filter((spec) => lengths.get(spec) !== 0),
      (spec) => {
        const long = lengths.get(spec);
        return long ? gapsOf(bowsOf(spec, long, stand.scale), long) : [];
      },
    );
    const { cables, body } = this;
    const last = cables.at(-1)!;
    const firstPart = last.first + last.count + 1;
    const parts = partsOf(cables, stand.scale);
    const points = new Float32Array((firstPart + 2 * parts.length) * POINT);
    const styles = new Float32Array((cables.length + parts.length) * STYLE);
    this.plugs = new Plugs(parts, stand.scale, points, styles, firstPart, cables.length);
    for (const { spec, id, half } of cables) {
      const { kind, gap } = spec.coiled ? COILED : LOOKS[spec.kind];
      const pitch = PITCH[spec.kind];
      styles.set([kind, half, gap, chance(id), pitch ? 1 / (pitch * half) : 0], id * STYLE);
    }
    this.scene = { box, points, styles, pieces: piecesOf(cables, this.plugs, firstPart) };

    const laid = (of: Spec) => cables.find(({ spec }) => spec === of)!;
    this.outline = [laid(OUTLINE[0]), laid(OUTLINE[1])];
    this.toeCables = TOES.map((_, toe) =>
      cables.findLast(({ spec }) => spec.kind === 'strong' && spec.toe === toe)!,
    );
    this.handover = new Handover(
      cables.map(({ spec, id, long, plug }) => ({
        order: spec.turn === undefined ? chance((spec.group ?? id) + 7) : spec.turn / LAST_TURN,
        long,
        plug,
      })),
    );
    const walls = wallsOf(box, room);
    const ringsAt = (side: 1 | -1, edge: Cable) => {
      const lines = cables.filter(({ spec }) => spec.thrown && spec.voice > 0 === side > 0);
      return new Rings(side, edge, lines, body, points, walls);
    };
    this.rings = [ringsAt(-1, this.outline[0]), ringsAt(1, this.outline[1])];
    this.placer = new Placer(body, this.sounds, this.handover, walls, points);
    this.hanging = cables
      .filter(({ spec }) => spec.hangs)
      .map((cable) => new Hanging(cable, lengths.get(cable.spec)!, body, points));
    this.placeSkin();
    this.aside = new Aside(parts, cables, this.outline, points, stand.scale);
    this.ties = new Ties(cables, points, stand.scale);
    this.placeCables();
    for (const hanging of this.hanging) hanging.settle();
    this.finish();
  }

  /** True once nothing plays and nothing swings any more. Until the music goes on, the picture stays as it is. */
  get atRest(): boolean {
    return this.rests;
  }

  move(movement: Movement, hearing: Ears, dtS: number): void {
    const { energy, mixed, mix } = movement;
    if (this.rests && energy === 0) return;
    const passedS = Math.max(0, dtS);
    const { body, bend, handover } = this;
    this.timeS += passedS;
    handover.step(mixed, passedS, mix);
    this.sounds.hear(hearing, movement, passedS);
    this.swingBody(hearing, mixed, passedS);
    bend.turn = movement.turn;
    bend.lift = movement.lift;
    body.bend(bend);
    this.sounds.ripple(movement, body.reach);
    for (let side = 0; side < 2; side++) {
      const crossed = handover.crossedAt(this.outline[side]!.id, 0);
      this.rings[side]!.hear(this.sounds, hearing, crossed, passedS);
    }
    this.placeCables();
    for (const hanging of this.hanging) {
      const { id, long } = hanging.cable;
      hanging.move(this.sounds, hearing, handover.crossedAt(id, long), energy, passedS);
    }
    this.twist(energy, passedS);
    this.finish();
    this.rests = energy === 0 && this.isStill();
  }

  private isStill(): boolean {
    return (
      this.handover.isStill &&
      this.rings.every((rings) => rings.isStill) &&
      this.hip.isStill(0.005) &&
      this.keys.every((key) => key.isStill(0.002)) &&
      this.hanging.every((hanging) => hanging.isStill)
    );
  }

  /** The hip answers the kick at once, and each toe its own voice, once that has run down the leg. */
  private swingBody(ears: Ears, mixed: number, dtS: number): void {
    const { sounds, handover } = this;
    for (const { spec, id } of this.cables)
      if (spec.toe !== undefined && handover.landed[id]) this.keys[spec.toe]!.push(LANDS);
    const steps = dtS > 0 ? stepsIn(dtS) : 0;
    for (let step = 1; step <= steps; step++) {
      const agoS = dtS * (1 - step / steps);
      const kick = sounds.level(ears, 0, agoS, mixed);
      this.hip.push(HIP.speed * Math.max(0, kick - this.kick));
      this.hip.step(0, dtS / steps);
      this.kick = kick;
      let loudest = 0;
      for (let toe = 0; toe < TOES.length; toe++) {
        const cable = this.toeCables[toe]!;
        const crossed = handover.crossedAt(cable.id, cable.long);
        const heardS = RUN_S + KEYS.laterS * toe + agoS;
        this.heard[toe] = sounds.level(ears, KEYS.voices[toe]!, heardS, crossed);
        loudest = Math.max(loudest, this.heard[toe]!);
      }
      for (let toe = 0; toe < TOES.length; toe++) {
        const pressed = (loudest / KEYS.full) * (this.heard[toe]! / (loudest || 1)) ** KEYS.apart;
        this.keys[toe]!.step(Math.min(1, pressed), dtS / steps);
      }
    }
    this.bend.give = this.hip.at;
    for (let toe = 0; toe < TOES.length; toe++) {
      const at = Math.min(1, Math.max(-0.3, this.keys[toe]!.at));
      this.played[toe] = Math.max(0, at);
      this.bend.keys[toe] = KEYS.bend * at;
    }
  }

  private placeCables(): void {
    this.placeSkin();
    this.aside.step();
    this.ties.pull();
    for (const rings of this.rings) rings.place();
  }

  /** Each cable where the skin, the waves and the sound put it, whatever the others do. */
  private placeSkin(): void {
    const { placer, cables, outline, timeS } = this;
    placer.readOutline(outline[0], outline[1]);
    for (const cable of cables) if (!cable.spec.thrown) placer.place(cable, timeS);
  }

  /** What can only be done when all cables are in their place. */
  private finish(): void {
    for (const cable of this.cables) this.placer.close(cable);
    this.plugs.place(this.body, this.handover, this.played);
  }

  /** Ropes turn, faster in their voice. */
  private twist(energy: number, dtS: number): void {
    const { cables, sounds, handover, scene } = this;
    for (const { spec, id, rows, along } of cables) {
      if (spec.kind !== 'rope' && spec.kind !== 'braid') continue;
      const middle = rows.length >> 1;
      const at = spec.voice * ROWS + rows[middle]!;
      const crossed = handover.crossedAt(id, along[middle]!);
      const level = partWay(sounds.live.levels[at]!, sounds.next.levels[at]!, crossed);
      const speed =
        (TWIST.always * energy + TWIST.more * level) * (spec.kind === 'braid' ? TWIST.sleeve : 1);
      const style = id * STYLE + 3;
      scene.styles[style] = (scene.styles[style]! - speed * dtS + 1) % 1;
    }
  }
}

/**
 * From back to front: the cables in their order, each clip and each plug that hangs right after its cable, and then all
 * other plugs. So a clip is never on the outline.
 */
function piecesOf(cables: readonly Cable[], { parts }: Plugs, firstPart: number): Uint16Array {
  const pieces: number[] = [];
  const staysWithCable = ({ kind, cable }: Part) => kind === 'ring' || !!cable?.spec.hangs;
  const addParts = (which: (part: Part) => boolean) =>
    parts.forEach((part, i) => {
      if (which(part)) pieces.push(firstPart + 2 * i, cables.length + i);
    });
  for (const cable of cables) {
    for (let i = 0; i < cable.count - 1; i++) pieces.push(cable.first - 1 + i, cable.id);
    addParts((part) => part.cable === cable && staysWithCable(part));
  }
  addParts((part) => !staysWithCable(part));
  if (pieces.length / PIECE > 65535) throw new RangeError('Too many pieces for one leg');
  return new Uint16Array(pieces);
}
