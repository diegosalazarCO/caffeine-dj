// Puts the points of each cable where they are now: on the skin of the leg, pushed by the waves and by the sound.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Kind } from './cables.ts';
import { FULL_TURN } from './dance.ts';
import { Corners } from './corners.ts';
import type { Handover } from './handover.ts';
import { BEND, curl, type Cable } from './lay.ts';
import { keepIn, type Walls } from './room.ts';
import { POINT } from './scene.ts';
import { ANKLE, PLACES, ROWS } from './shape.ts';
import type { Skin } from './skin.ts';
import type { Song, Sounds } from './sounds.ts';

/** How much wider each kind becomes in the middle of the strongest sound. */
const OPENS: Record<Kind, number> = {
  ...{ strong: 2.2, middle: 0, hair: 0.4, rope: 0.5, braid: 0.5, thrown: 0 },
};
/**
 * A strong cable is either at rest or clearly open, and hardly ever between the two: from the first to the second level
 * of a sound it opens at once by this part of all, and an ankle is no longer slim there.
 */
const [SPLITS_FROM, SPLITS_TO, SPLITS] = [0.03, 0.11, 0.12];
/** How far it swings as a string then, in centimetres, and how often in a second. */
const SWINGS: Record<Kind, number> = {
  ...{ strong: 1, middle: 2.2, hair: 2.8, rope: 0.7, braid: 0, thrown: 0 },
};
const SWING_HZ = { slowest: 2.8, more: 1 };
const hzOf = ({ chance }: Cable) => SWING_HZ.slowest + SWING_HZ.more * chance;
/** Voices and guitars are never as loud as a kick, so what they move answers to little already, and to much not more. */
const QUICK = 2.5;
const soon = (level: number) => (1 - Math.exp(-QUICK * level)) / (1 - Math.exp(-QUICK));
/**
 * How far the cymbals lift a fine wire off the skin, in centimetres: those at the edge further, so that they come out
 * beside the outline.
 */
const [LIFT, LIFT_AT_EDGE] = [2, 5];
/** So much of that is a bow, and the rest swings. */
const BOW = 0.7;
/** The louder, the further, but never more than this many times as far. The medium cables would whip and not swing. */
const SOFT_LIMIT: Record<Kind, number> = {
  ...{ strong: 1.75, middle: 1.05, hair: 1.75, rope: 1.75, braid: 1.75, thrown: 1 },
};
/** Fine wires are lifted down to the first of these places, as shares of the leg. From the second on they only tremble. */
const [LIFTED_TO, TREMBLE_FROM, TREMBLE] = [0.7, ANKLE, 0.3];
/** How much of a wave each kind takes on. The outline takes less of it, and hardly any sideways. */
const [EDGE_WAVE, EDGE_AROUND] = [0.55, 0.14];
const WAVES: Record<Kind, number> = {
  ...{ strong: 1, middle: 1, hair: 1, rope: 0.8, braid: 0.8, thrown: 1 },
};
/** From here to there, in radians from the edge, a cable stops going with the outline and goes its own way. */
const [WITH_EDGE, ITS_OWN] = [0.1, 0.8];
/** The softness of the turn at which a cable slips under the outline. */
const SLIPS = 0.25;
/** The loops of a cable become wider by this part in the strongest sound. */
const LOOPS_OPEN = 0.7;
/** A cable goes into its toe with this part of its way as a straight start and end. */
const [LEAVES, ENTERS] = [0.4, 0.42];
/** How far it goes into the grip, in centimetres, and how far beside the middle it may, in heights. */
const [INTO, BESIDE] = [0.3, 0.34];

/** Where a cable is pulled apart in a mix it stands off the leg by up to this much, and over so much of its length. */
const [PULLED, PULLED_OVER] = [1.5, 9.5];
/** The middle of that is so far before the end of the new cable, and it begins and stops softly. In centimetres. */
const [PULLED_AT, SOFTLY] = [5, 12];

export class Placer {
  private readonly body: Skin;
  private readonly sounds: Sounds;
  private readonly handover: Handover;
  private readonly walls: Walls;
  private readonly points: Float32Array;
  private readonly corners: Corners;
  /** How far the waves push the outline out, in front and behind. */
  private readonly pushFront = new Float64Array(ROWS);
  private readonly pushBack = new Float64Array(ROWS);
  /** How the waves of the song that plays, and of the one that comes in, lie at the cable that is being placed. */
  private cosLive = 1;
  private sinLive = 0;
  private cosNext = 1;
  private sinNext = 0;

  constructor(body: Skin, sounds: Sounds, handover: Handover, walls: Walls, points: Float32Array) {
    this.body = body;
    this.sounds = sounds;
    this.handover = handover;
    this.walls = walls;
    this.points = points;
    this.corners = new Corners(points);
  }

  /** Before any other: how the two cables of the outline move, as those beside them have to make room. */
  readOutline(front: Cable, back: Cable): void {
    this.readEdge(this.pushFront, front);
    this.readEdge(this.pushBack, back);
  }

  private readEdge(push: Float64Array, cable: Cable): void {
    this.faceWaves(cable);
    for (let row = 0; row < ROWS; row++) {
      const along = cable.along[Math.max(0, row - cable.rows[0]!)] ?? cable.long;
      push[row] = EDGE_WAVE * this.outAt(row, this.handover.crossedAt(cable.id, along));
    }
  }

  private faceWaves({ round }: Cable): void {
    const { live, next } = this.sounds;
    this.cosLive = Math.cos(FULL_TURN * live.wave.winds * round);
    this.sinLive = Math.sin(FULL_TURN * live.wave.winds * round);
    this.cosNext = Math.cos(FULL_TURN * next.wave.winds * round);
    this.sinNext = Math.sin(FULL_TURN * next.wave.winds * round);
  }

  /** How far the wave pushes this cable out of the leg, and around it. It goes round a small circle. */
  private outAt(row: number, crossed: number): number {
    const { live, next } = this.sounds;
    return partWay(
      live.wave.out[row]! * this.cosLive + live.wave.around[row]! * this.sinLive,
      next.wave.out[row]! * this.cosNext + next.wave.around[row]! * this.sinNext,
      crossed,
    );
  }
  private aroundAt(row: number, crossed: number): number {
    const { live, next } = this.sounds;
    return partWay(
      live.wave.around[row]! * this.cosLive - live.wave.out[row]! * this.sinLive,
      next.wave.around[row]! * this.cosNext - next.wave.out[row]! * this.sinNext,
      crossed,
    );
  }

  /** Puts the points of a cable that lie on the skin, and those that go into its toe. */
  place(cable: Cable, timeS: number): void {
    const { body, sounds, handover, points } = this;
    const { middleX, middleY, frontX, frontY, sideX, sideY, frontEdge, backEdge } = body;
    const { spec, id, rows, along, halves, tapers, angles, outs, across, holds, nearest } = cable;
    const { between: beyond, loops } = cable;
    const { live, next } = sounds;
    const { size } = body.shape;
    const scale = body.stand.scale * size;
    const { lively } = body.shape;
    const { kind } = spec;
    const isHair = kind === 'hair';
    // It takes a loud passage to swing them.
    const isHeavy = kind === 'rope' || kind === 'strong';
    const answersSoon = kind === 'middle' || kind === 'rope' || kind === 'braid';
    const voice = spec.voice * ROWS;
    const opens = spec.opens ?? OPENS[kind];
    const limit = SOFT_LIMIT[kind];
    const swinging = Math.cos(FULL_TURN * (timeS * hzOf(cable) + cable.chance));
    const runs = handover.runs(id);
    let crossed = handover.crossedAt(id, 0);
    const pulled = runs && cable.plug ? this.pulled(cable) : 0;
    const pulledAt = handover.heads[id]! + PULLED_AT * scale;
    this.faceWaves(cable);
    const last = rows.length - 1;
    let highest = 0;
    for (let i = 0; i <= last; i++) {
      const row = rows[i]!;
      if (runs) crossed = handover.crossedAt(id, along[i]!);
      let level = partWay(live.levels[voice + row]!, next.levels[voice + row]!, crossed);
      let soft = partWay(live.softLevels[voice + row]!, next.softLevels[voice + row]!, crossed);
      if (answersSoon) {
        level = soon(level);
        soft = soon(soft);
      }
      const front = frontEdge[row]!;
      const back = backEdge[row]!;
      const centimetre = body.centimetre[row]!;
      let angle = angles[i]!;
      angle += holds[i]! * (front + across[i]! * (back - front) - angle);

      const own = smoothStep(WITH_EDGE, ITS_OWN, Math.min(angle - front, back - angle));
      angle += WAVES[kind] * partWay(EDGE_AROUND, 1, own) * this.aroundAt(row, crossed);
      const lifted = isHair ? 1 - smoothStep(LIFTED_TO, TREMBLE_FROM, PLACES[row]!) : 0;
      let swings = soft * partWay(live.swings[row]!, next.swings[row]!, crossed);
      if (isHeavy) swings *= partWay(live.loud[row]!, next.loud[row]!, crossed);
      swings = limit * (1 - Math.exp(-swings / limit)) * centimetre * lively[row]!;
      const swung = own * SWINGS[kind] * swinging * cable.string[i]! * swings;
      angle += isHair ? partWay(TREMBLE, 1, lifted) * swung : swung;
      if (nearest[i]! > 0) angle = between(angle, front, back, nearest[i]!);
      // Near the edge a cable goes with the outline, or it would come out in front of it.
      const push = angle - front < back - angle ? this.pushFront[row]! : this.pushBack[row]!;
      const wave = WAVES[kind] * this.outAt(row, crossed);
      let depth = 1 + outs[i]! + partWay(push, wave, spec.hidden ? 1 : own);
      if (lifted) {
        const stands = cable.bow[i]! * (BOW + (1 - BOW) * swinging * cable.string[i]!);
        depth += lifted * cable.lifts * partWay(LIFT_AT_EDGE, LIFT, own) * stands * swings;
        highest = Math.max(highest, soft);
      }
      if (pulled) {
        const far = (along[i]! - pulledAt) / (PULLED_OVER * scale);
        depth += PULLED * size * pulled * Math.exp(-far * far) * centimetre;
      }

      const toFront = depth * Math.cos(angle);
      const toSide = depth * Math.sin(angle);
      const at = (cable.first + i) * POINT;
      points[at] = middleX[row]! + frontX[row]! * toFront + sideX[row]! * toSide;
      points[at + 1] = middleY[row]! + frontY[row]! * toFront + sideY[row]! * toSide;
      if (beyond) this.goOn(at, row + 1, toFront, toSide, beyond[i]!);
      let wide = halves[i]! * (1 + opens * (isHair ? soft : level));
      if (kind === 'strong') {
        const split = smoothStep(SPLITS_FROM, SPLITS_TO, level);
        const open = partWay(level, 1, SPLITS * split) - level;
        wide += split * (cable.half - halves[i]!) + halves[i]! * opens * open;
      }
      points[at + 2] = isHair ? wide : wide * tapers[i]! * handover.widthAt(id, along[i]!);
      points[at + 3] = along[i]!;
    }
    // Its ends lie between two rows. The last goes first, as there may be only two.
    this.shift(cable.first + last, cable.first + last - 1, 1 - cable.ends);
    this.shift(cable.first, cable.first + 1, cable.begins);
    if (loops) {
      const levels = (song: Song, i: number) => song.levels[voice + rows[i]!]!;
      const crossedAt = (i: number) => handover.crossedAt(id, along[i]!);
      curl(points, cable.first, loops, (i) =>
        partWay(1, 1 + LOOPS_OPEN, soon(partWay(levels(live, i), levels(next, i), crossedAt(i)))),
      );
    }
    const stiff = isHair ? smoothStep(0, 0.3, highest) : 1;
    if (stiff > 0) this.corners.cut(cable, stiff);
    if (spec.toe !== undefined) this.enter(cable, spec.toe, spec.into ?? 0);
    keepIn(points, cable.first, cable.count, 0.7 * pulled * cable.plug, this.walls);
  }

  /** For a point between two rows: goes on by a share of the way to the same place on the next row. */
  private goOn(at: number, row: number, toFront: number, toSide: number, share: number): void {
    const { points, body } = this;
    const x = body.middleX[row]! + body.frontX[row]! * toFront + body.sideX[row]! * toSide;
    const y = body.middleY[row]! + body.frontY[row]! * toFront + body.sideY[row]! * toSide;
    points[at] = partWay(points[at]!, x, share);
    points[at + 1] = partWay(points[at + 1]!, y, share);
  }

  /** How much a cable stands off the leg where it goes over to the next song, from 0 to 1. */
  private pulled({ id, long }: Cable): number {
    const head = this.handover.heads[id]!;
    const softly = SOFTLY * this.body.stand.scale * this.body.shape.size;
    return smoothStep(0, softly, head) * (1 - smoothStep(long - softly, long, head));
  }

  /** Moves a point part of the way to another. */
  private shift(point: number, to: number, share: number): void {
    const { points } = this;
    for (let k = 0; k < 2; k++)
      points[point * POINT + k]! += (points[to * POINT + k]! - points[point * POINT + k]!) * share;
  }

  /** One long bend from the skin into the grip of a toe. */
  private enter(cable: Cable, which: number, into: number): void {
    const { body, points } = this;
    const toe = body.toes[which]!;
    const beside = into * BESIDE * body.shape.tips[which]!.size;
    const from = (cable.first + cable.rows.length - 1) * POINT;
    const x = points[from]!;
    const y = points[from + 1]!;
    const endX = toe.x + toe.acrossX * beside + toe.alongX * INTO;
    const endY = toe.y + toe.acrossY * beside + toe.alongY * INTO;
    const far = Math.hypot(endX - x, endY - y);
    const leave = (LEAVES * far) / stepBefore(points, from);
    const enter = (ENTERS * far) / Math.hypot(toe.alongX, toe.alongY);
    const [bendX, bendY] = [
      x + (x - points[from - POINT]!) * leave,
      y + (y - points[from - POINT + 1]!) * leave,
    ];
    const [intoX, intoY] = [endX - toe.alongX * enter, endY - toe.alongY * enter];
    for (let i = 1; i <= BEND; i++) {
      const t = i / BEND;
      const s = 1 - t;
      const at = from + i * POINT;
      const [a, b, c, d] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
      points[at] = a * x + b * bendX + c * intoX + d * endX;
      points[at + 1] = a * y + b * bendY + c * intoY + d * endY;
      points[at + 2] = points[from + 2]!;
      points[at + 3] = cable.along[cable.rows.length - 1 + i]!;
    }
  }

  /** Beyond both ends one more point, so that the line begins and ends in its first and last point. */
  close(cable: Cable): void {
    this.mirror(cable.first - 1, cable.first, cable.first + 1);
    const last = cable.first + cable.count - 1;
    this.mirror(last + 1, last, last - 1);
  }

  private mirror(into: number, around: number, of: number): void {
    const { points } = this;
    for (let k = 0; k < POINT; k++)
      points[into * POINT + k] = 2 * points[around * POINT + k]! - points[of * POINT + k]!;
  }
}

/** As the leg turns, a cable slips under the outline, and never comes out behind it. */
function between(angle: number, front: number, back: number, nearest: number): number {
  const fromFront = slips(angle - front, nearest);
  return back - slips(back - front - fromFront, nearest);
}
const slips = (angle: number, nearest: number) =>
  angle > nearest + SLIPS ? angle : nearest + SLIPS * Math.exp((angle - nearest - SLIPS) / SLIPS);

/** How far a point is from the one before it. */
const stepBefore = (points: Float32Array, at: number) =>
  Math.hypot(points[at]! - points[at - POINT]!, points[at + 1]! - points[at - POINT + 1]!) || 1;
