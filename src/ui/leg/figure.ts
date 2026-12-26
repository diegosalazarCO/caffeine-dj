// The figure behind the player: a leg, two of them or a hand, made of audio cables, which dance to the beat and play what
// they hear. It keeps all points in one list of numbers, and moves them for each picture.
import type { Movement } from './dance.ts';
import type { Design, Layer } from './design.ts';
import { Handover } from './handover.ts';
import { chance } from './lay.ts';
import { layLimb, Limb, type Laid } from './limb.ts';
import { ONE_LEG } from './one-leg.ts';
import type { Part } from './plugs.ts';
import { Reveal } from './reveal.ts';
import { boxOf, wallsOf, type Room } from './room.ts';
import { PIECE, POINT, SKIN, STYLE, type Scene } from './scene.ts';
import { PLACES, ROWS } from './shape.ts';
import { Sounds, type Ears } from './sounds.ts';

/** The first row that is not above a place. Skin that began any higher would cut into the cables of the layer above it. */
const firstRow = (place: number) => PLACES.findIndex((s) => s >= place);

/** The skin of one layer: whose it is, its first row, and where its points begin. */
interface Skin {
  readonly limb: Limb;
  readonly row: number;
  readonly point: number;
}

export class Figure {
  readonly scene: Scene;
  /** Its limbs, for whoever has to know where a cable is in the scene, as the score of a video does. */
  readonly limbs: readonly Limb[];
  private readonly skins: readonly Skin[];
  private readonly sounds = new Sounds();
  private readonly handover: Handover;
  private readonly reveal: Reveal;
  /** How much of it is there: at 0 nothing yet, at 1 all of it, and at 2 all of it has gone again. */
  private way: number;
  /** How long it has danced, in seconds. */
  private timeS = 0;
  private rests = true;

  constructor(room: Room, design: Design = ONE_LEG, way = 1) {
    const { limbs, layers } = design;
    const inRoom = design.bodiesIn(room);
    const box = boxOf(limbs, inRoom, room);
    const bodies = design.bodiesIn(room, box);
    const laid: Laid[] = [];
    const count = { cables: 0, points: 0, parts: 0 };
    for (const [i, limb] of limbs.entries()) {
      const one = layLimb(limb, bodies[i]!, inRoom[i]!, room, count, design.sparesWords);
      laid.push(one);
      const last = one.cables.at(-1)!;
      count.cables += one.cables.length;
      count.points = last.first + last.count + 1;
      count.parts += one.parts.length;
    }
    // First the points of all cables, then two for each part, and then one for each row of skin.
    let point = count.points + 2 * count.parts;
    const rows = layers.map(({ from = 0, hasSkin }) => (hasSkin ? ROWS - firstRow(from) : 0));
    const points = new Float32Array((point + rows.reduce((a, b) => a + b, 0)) * POINT);
    const skin = count.cables + count.parts;
    const styles = new Float32Array((skin + (rows.some((many) => many) ? 1 : 0)) * STYLE);
    if (skin * STYLE < styles.length) styles[skin * STYLE] = SKIN;

    const lastTurn = Math.max(...limbs.flatMap(({ cables }) => cables.map(({ turn = 0 }) => turn)));
    this.handover = new Handover(
      laid.flatMap(({ cables }) =>
        cables.map(({ spec, id, long, plug }) => ({
          order: spec.turn === undefined ? chance((spec.group ?? id) + 7) : spec.turn / lastTurn,
          long,
          plug,
        })),
      ),
    );
    const { sounds, handover } = this;
    const walls = wallsOf(box, room, design.sparesWords);
    let part = 0;
    this.limbs = laid.map((one) => {
      const shared = { points, styles, sounds, handover, walls };
      const limb = new Limb(one, shared, count.points + 2 * part, count.cables + part);
      part += one.parts.length;
      return limb;
    });
    this.skins = layers.flatMap(({ limb, from = 0 }, i) => {
      if (!rows[i]) return [];
      point += rows[i]!;
      return [{ limb: this.limbs[limb]!, row: firstRow(from), point: point - rows[i]! }];
    });
    this.scene = { box, points, styles, pieces: this.piecesOf(layers, skin) };
    this.reveal = new Reveal(this.limbs, this.scene);
    this.way = way;
    this.writeSkins();
  }

  /** True once nothing plays and nothing swings any more. Until the music goes on, the picture stays as it is. */
  get atRest(): boolean {
    return this.rests;
  }

  /** `way` is how much of it is there, as another figure may be on its way. */
  move(movement: Movement, hearing: Ears, dtS: number, way = 1): void {
    const { energy, mixed, mix } = movement;
    if (this.rests && energy === 0 && way === this.way) return;
    this.way = way;
    const passedS = Math.max(0, dtS);
    this.timeS += passedS;
    this.handover.step(mixed, passedS, mix);
    this.sounds.hear(hearing, movement, passedS);
    for (const limb of this.limbs) limb.move(movement, hearing, passedS, this.timeS);
    this.writeSkins();
    this.rests = energy === 0 && this.handover.isStill && this.limbs.every((limb) => limb.isStill);
  }

  private writeSkins(): void {
    for (const { limb, row, point } of this.skins)
      limb.writeSkin(this.scene.points, point * POINT, row);
    // Last, as all widths are written anew for each picture.
    if (this.way !== 1) this.reveal.hide(this.way);
  }

  /**
   * From back to front: for each layer the skin, then the cables in their order, each clip and each plug that hangs right
   * after its cable, and then all other plugs. So a clip is never on the outline.
   */
  private piecesOf(layers: readonly Layer[], skin: number): Uint16Array {
    const pieces: number[] = [];
    const skins = [...this.skins];
    for (const { limb, from = 0, to = 1, hasSkin } of layers) {
      if (hasSkin) {
        const { row, point } = skins.shift()!;
        for (let i = 0; row + i < ROWS - 1 && PLACES[row + i]! < to; i++)
          pieces.push(point + i, skin);
      }
      addLimb(pieces, this.limbs[limb]!, from, to);
    }
    if (pieces.length / PIECE > 65535) throw new RangeError('Too many pieces for one figure');
    return new Uint16Array(pieces);
  }
}

/** The pieces of a limb from one place to another. What runs down a cable belongs to where that cable ends. */
function addLimb(pieces: number[], limb: Limb, from: number, to: number): void {
  const { cables, plugs } = limb;
  const isIn = (place: number, start: number) => place >= start && (place < to || to === 1);
  const staysWithCable = ({ kind, cable }: Part) => kind === 'ring' || !!cable?.spec.hangs;
  const placeOf = (rows: Uint8Array, i: number) => PLACES[rows[Math.min(i, rows.length - 1)]!]!;
  const addParts = (which: (part: Part) => boolean) =>
    plugs.parts.forEach((part, i) => {
      const { cable, at } = part;
      const place = cable ? placeOf(cable.rows, at < 0 ? cable.rows.length : at) : 1;
      if (which(part) && isIn(place, from))
        pieces.push(plugs.firstPoint + 2 * i, plugs.firstStyle + i);
    });
  // A cable that comes from the layer below begins a little further up, or a gap would show at the cut. The higher it lies,
  // the more, or one that lies under it would show on top of it there.
  let overlaps = 0;
  for (const cable of cables) {
    const { rows, spec } = cable;
    const goesOn = placeOf(rows, 0) < from && placeOf(rows, rows.length) > from;
    if (goesOn && !spec.thrown) overlaps++;
    const start = PLACES[Math.max(0, firstRow(from) - (goesOn ? Math.max(1, overlaps) : 1))]!;
    for (let i = 0; i < cable.count - 1; i++)
      if (isIn(placeOf(rows, i), start)) pieces.push(cable.first - 1 + i, cable.id);
    addParts((part) => part.cable === cable && staysWithCable(part));
  }
  addParts((part) => !staysWithCable(part));
}
