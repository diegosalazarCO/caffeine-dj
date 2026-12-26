// Draws the score of a film with the cables of the figure: each line is a cable that lies flat at a note and is open
// there, and glides to the next note as a fine thread. Time runs along one way of the picture and the pitch along the
// other. With a body in the picture, each line bends into the top of a cable of the figure just before it sounds.
//
// It is a `Scene` like the figure's, so the same painter paints it, and a test can look at every point.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Role } from '../../core/sheet/sheet.ts';
import { STRAND_COUNT, type Strands } from '../../core/sheet/strands.ts';
import { CABLES, POINT, STYLE, type Scene } from '../leg/scene.ts';
import type { Point, Size } from '../lib/pad.ts';
import { NOW_INK, ROLE_INKS, STAFF_INK } from './inks.ts';
import {
  heightOf,
  KEEPS_TIME,
  linesOf,
  newMoment,
  rangeOf,
  readingsOf,
  type Line,
  type Reading,
} from './score.ts';

/** Where the score lies in the picture, and how fast it runs. */
export interface ScorePlan {
  /** Where a note of the lowest lane is when it sounds, in pixels. With a body: when it leaves the score for the body. */
  readonly now: Point;
  /** The way to what is to come, one pixel long. */
  readonly future: Point;
  /** From the lowest lane to the highest, in pixels. */
  readonly across: Point;
  /** Pixels for a second. */
  readonly perS: number;
  /** How much is seen of what is to come and of what has sounded, in seconds. */
  readonly aheadS: number;
  readonly behindS: number;
  /** With a body: a line leaves the score so long before it sounds, and bends into its cable. Otherwise 0. */
  readonly joinS: number;
  /** A line across the score where now is. */
  readonly hasNowLine: boolean;
  /** One pixel of a picture that is 1080 high, in pixels of this one. */
  readonly unit: number;
}

/** For each strand of the figure, where its cable begins and which way it goes from there: x, y, and a way one pixel long. */
export type Tops = Float32Array;
export const TOP = 4;
export const newTops = (): Tops => new Float32Array(STRAND_COUNT * TOP);

/** How each kind of instrument is drawn, in pixels of a picture that is 1080 high: half its width closed, and open. */
interface Look {
  readonly kind: number;
  readonly rest: number;
  readonly full: number;
  readonly gap: number;
}
/**
 * The voice and the tune open into two walls with a wire, as the strong cables of the figure do. A bass is two strands
 * that come apart, and chords are sleeves of fine wires. What keeps time is a hair with beads. Chosen by looking.
 */
const LOOKS: Readonly<Record<Role, Look>> = {
  voice: { kind: CABLES.strong, rest: 2.3, full: 7.6, gap: 1.2 },
  tune: { kind: CABLES.strong, rest: 2, full: 7.6, gap: 1.2 },
  bass: { kind: CABLES.rope, rest: 2.8, full: 6.4, gap: 1.2 },
  chords: { kind: CABLES.braid, rest: 1.8, full: 5.2, gap: 1.1 },
  kick: { kind: CABLES.plain, rest: 0.5, full: 3.4, gap: 0.6 },
  drum: { kind: CABLES.plain, rest: 0.5, full: 2.6, gap: 0.6 },
  cymbal: { kind: CABLES.plain, rest: 0.5, full: 2, gap: 0.6 },
};
/** From back to front. */
const ORDER: readonly Role[] = ['cymbal', 'drum', 'kick', 'chords', 'bass', 'tune', 'voice'];
/** A whole turn of a rope and of a sleeve is so long, in halves of its width. The rope turns slower than on the figure: a row of short notes is busy enough. */
const PITCH: Readonly<Record<number, number>> = { [CABLES.rope]: 12, [CABLES.braid]: 8.1 };

/**
 * A point of a line every so many pixels of a picture that is 1080 high: fine enough for the pinch between two hits
 * that follow each other. A scene counts its points in 16 bits, and a line needs at least a few to be one.
 */
const STEP = 2.5;
const [MOST_POINTS, FEWEST] = [65535, 12];
/** Half the width of a thread between two notes. */
const THREAD = 0.55;
/** How far a note that is still to come is open, against one that sounds. */
const COMING = 0.3;
/** A note opens over this time before it sounds, in seconds, and over this share of its way into the body. */
const [OPENS_S, OPENS_JOIN] = [0.14, 0.7];
/** What has sounded stays open so far, and settles there over this time, in seconds. */
const [STAYS, SETTLES_S] = [0.82, 0.5];
/** A weak note opens so much of what the strongest does. */
const WEAK = 0.5;
/** The lanes of what keeps time are so far apart, and so far from the notes. */
const [LANE, LANES_AWAY] = [15, 26];
/** The lines of the staff, the marks of the bars on them, and the line of now: half their width, and how long a mark is. */
const [STAFF, KEYNOTE, MARK, NOW] = [0.4, 0.6, 7, 0.7];
/** A staff has a line for each of the pitches that sound most, until they hold this share of the song. */
const [STAFF_SHARE, MOST_CLASSES] = [0.9, 7];
/**
 * A cable closes towards its ends (`wire-shapes.ts`). So each line goes on beyond both of its ends without a width:
 * so far beyond the far one, and so far into the cable of the body, each in three steps.
 */
const [BEYOND, INTO] = [32, 14];
/** How hard a line is pulled out of the score and into its cable, against how far apart the two are. */
const [PULLS_OUT, PULLS_IN] = [1.1, 0.55];

interface Drawn {
  readonly reading: Reading;
  readonly look: Look;
  /** Its place across the score for a drum, from 0 to 1. A line with a pitch has none. */
  readonly lane: number | null;
  readonly first: number;
  hidden: boolean;
}

export class Drawing {
  readonly scene: Scene;
  private readonly plan: ScorePlan;
  private readonly drawn: readonly Drawn[];
  private readonly range: ReturnType<typeof rangeOf>;
  /** Where the pitches begin and end across the score, between the lanes. */
  private readonly pitches: readonly [from: number, to: number];
  private readonly stepS: number;
  /** Points of a line, without those beyond its ends. */
  private readonly count: number;
  private readonly barS: number;
  private readonly firstBeatS: number;
  private readonly endS: number;
  private readonly marks: {
    readonly first: number;
    readonly lanes: readonly number[];
    readonly bars: number;
  };
  private readonly moment = newMoment();
  private x = 0;
  private y = 0;

  constructor(strands: Strands, plan: ScorePlan, size: Size) {
    const { sheet } = strands;
    this.plan = plan;
    this.barS = (60 * sheet.beatsPerBar) / sheet.bpm;
    this.firstBeatS = sheet.firstBeatS;
    this.endS = sheet.lengthS + plan.aheadS + 1;
    const lines = linesOf(strands);
    this.range = rangeOf(lines);
    const readings = readingsOf(lines, this.barS);

    // The kick lies at the very bottom, the cymbals at the very top and the other drums next to them. A voice whose
    // notes have no pitch speaks, and has a lane above the kick: at no height, where nobody takes it for a low note.
    const long = Math.hypot(plan.across.x, plan.across.y);
    const step = (LANE * plan.unit) / long;
    const away = (LANES_AWAY * plan.unit) / long;
    const lanes = lines.filter(({ isLane }) => isLane);
    const below = [
      ...lanes.filter(isRole('kick')),
      ...lanes.filter(({ role }) => !KEEPS_TIME.includes(role)),
    ];
    const above = [...lanes.filter(isRole('cymbal')), ...lanes.filter(isRole('drum'))];
    const laneOf = (line: Line): number | null => {
      if (below.includes(line)) return (below.indexOf(line) + 0.5) * step;
      return above.includes(line) ? 1 - (above.indexOf(line) + 0.5) * step : null;
    };
    this.pitches = [
      below.length ? below.length * step + away : 0,
      1 - (above.length ? above.length * step + away : 0),
    ];

    const staff = staffOf(lines, this.range);
    const keynotes = staff.filter(({ isKeynote }) => isKeynote);
    const seenS = plan.behindS + plan.aheadS;
    const bars = Math.ceil(seenS / this.barS) + 1;
    const fixed = staff.length + keynotes.length * bars + (plan.hasNowLine ? 1 : 0);
    // A scene has room for so many points. With more lines than that allows, each has fewer points, further apart.
    const room = Math.floor((MOST_POINTS - fixed * 6) / Math.max(1, lines.length)) - 6;
    if (room < FEWEST) throw new RangeError('Too many lines for one score');
    this.stepS = Math.max((STEP * plan.unit) / plan.perS, seenS / (room - 2));
    this.count = Math.ceil(seenS / this.stepS) + 2;
    const each = this.count + 6;
    const apart = this.stepS * plan.perS;
    const points = new Float32Array((fixed * 6 + lines.length * each) * POINT);

    // A style for the staff, one for its keynotes, one for the line of now, and one for each kind of instrument.
    const styles = new Float32Array((3 + ORDER.length) * STYLE);
    const { unit } = plan;
    styles.set([CABLES.plain, STAFF * unit, 0, 0, 0, 0, 0, STAFF_INK], 0);
    styles.set([CABLES.plain, KEYNOTE * unit, 0, 0, 0, 0, 0, STAFF_INK], STYLE);
    styles.set([CABLES.plain, NOW * unit, 0, 0, 0, 0, 0, NOW_INK], 2 * STYLE);
    ORDER.forEach((role, i) => {
      const { kind, rest, gap } = LOOKS[role];
      const pitch = PITCH[kind];
      const turns = pitch ? 1 / (pitch * rest * unit) : 0;
      styles.set([kind, rest * unit, gap, 0, turns, 0, 0, ROLE_INKS[role]], (3 + i) * STYLE);
    });

    const pieces: number[] = [];
    const addCable = (first: number, count: number, style: number) => {
      for (let i = 0; i + 3 < count; i++) pieces.push(first + i, style);
    };
    let at = 0;
    const height = (midi: number) => this.acrossOf(heightOf(midi, this.range));
    for (const { midi, isKeynote } of staff) {
      this.writeStaff(points, at, height(midi), isKeynote ? KEYNOTE : STAFF);
      addCable(at, 6, isKeynote ? 1 : 0);
      at += 6;
    }
    this.marks = { first: at, lanes: keynotes.map(({ midi }) => height(midi)), bars };
    for (let i = 0; i < keynotes.length * bars; i++, at += 6) addCable(at, 6, 1);
    const nowAt = at;
    if (plan.hasNowLine) at += 6;
    const drawn: Drawn[] = [];
    for (const [i, role] of ORDER.entries())
      for (const reading of readings.filter(({ line }) => line.role === role)) {
        drawn.push({
          reading,
          look: LOOKS[role],
          lane: laneOf(reading.line),
          first: at,
          hidden: false,
        });
        // So far apart at rest, which is what the painter orders the gaps of its pieces by.
        for (let k = 0; k < each; k++) points[(at + k) * POINT + 3] = k * apart;
        addCable(at, each, 3 + i);
        at += each;
      }
    // In front of everything, so that the eye finds now at once.
    if (plan.hasNowLine) {
      this.place(0, 0, 0, null);
      const [fromX, fromY] = [this.x, this.y];
      this.place(0, 1, 0, null);
      writeStroke(points, nowAt, fromX, fromY, this.x, this.y, NOW * unit);
      addCable(nowAt, 6, 2);
    }
    this.drawn = drawn;
    this.scene = {
      box: { x: 0, y: 0, width: size.width, height: size.height },
      points,
      styles,
      pieces: new Uint16Array(pieces),
    };
  }

  /** Moves the score to a time of the song. With a body, `tops` says where its cables begin just now. */
  write(nowS: number, tops: Tops | null): void {
    this.writeMarks(nowS);
    for (const drawn of this.drawn) this.writeLine(drawn, nowS, tops);
  }

  private acrossOf(height: number): number {
    return partWay(this.pitches[0], this.pitches[1], height);
  }

  /**
   * Where a point of a line is, so long before it sounds and so far across the score. Into `x` and `y`. With `tops`, it
   * bends into the cable of a strand of the body.
   */
  private place(aheadS: number, across: number, strand: number, tops: Tops | null): void {
    const { now, future, across: over, perS, joinS } = this.plan;
    const fromX = now.x + over.x * across;
    const fromY = now.y + over.y * across;
    if (!tops || joinS === 0 || aheadS >= joinS) {
      const far = (aheadS - joinS) * perS;
      this.x = fromX + future.x * far;
      this.y = fromY + future.y * far;
      return;
    }
    const share = 1 - Math.max(0, aheadS) / joinS;
    const top = strand * TOP;
    const [toX, toY] = [tops[top]!, tops[top + 1]!];
    // It leaves the score the way it ran there, and goes into the cable the way that goes on. Both pulls are as long as
    // the way is far, or a line that has not far to go would run past its cable and turn back.
    const far = Math.hypot(toX - fromX, toY - fromY);
    const pull = Math.min(perS * joinS, PULLS_OUT * far);
    const wayX = tops[top + 2]! * PULLS_IN * far;
    const wayY = tops[top + 3]! * PULLS_IN * far;
    const [square, cube] = [share * share, share * share * share];
    const [stays, leaves, arrives, lands] = [
      2 * cube - 3 * square + 1,
      cube - 2 * square + share,
      3 * square - 2 * cube,
      cube - square,
    ];
    this.x = stays * fromX - leaves * future.x * pull + arrives * toX + lands * wayX;
    this.y = stays * fromY - leaves * future.y * pull + arrives * toY + lands * wayY;
  }

  private writeLine(drawn: Drawn, nowS: number, tops: Tops | null): void {
    const { plan, stepS, count, moment, endS } = this;
    const { points } = this.scene;
    const { reading, look, lane } = drawn;
    const { strand } = reading.line;
    const { unit, joinS, perS, future } = plan;
    const joins = joinS > 0 && tops !== null;
    const fromS = joins ? nowS : nowS - plan.behindS - stepS;
    const first = drawn.first + 3;
    if (!reading.isThere(fromS, nowS + plan.aheadS + stepS)) {
      if (!drawn.hidden)
        for (let i = 0; i < count + 6; i++) points[(drawn.first + i) * POINT + 2] = 0;
      drawn.hidden = true;
      return;
    }
    drawn.hidden = false;
    const newest = Math.floor((nowS + plan.aheadS) / stepS);
    const opensS = joins ? OPENS_JOIN * joinS : OPENS_S;
    const [thread, rest, full] = [THREAD * unit, look.rest * unit, look.full * unit];
    // From the oldest to the newest, which is from the last point to the first.
    for (let i = count - 1; i >= 0; i--) {
      // With a body nothing is older than now: all that has sounded lies where the line goes into its cable.
      const timeS = joins ? Math.max(nowS, (newest - i) * stepS) : (newest - i) * stepS;
      reading.at(timeS, moment);
      const aheadS = timeS - nowS;
      const across = lane ?? this.acrossOf(heightOf(moment.midi, this.range));
      this.place(aheadS, across, strand, tops);
      const sounds = aheadS <= 0 ? 1 : 1 - smoothStep(0, opensS, aheadS);
      const stays = aheadS >= 0 ? 1 : partWay(1, STAYS, smoothStep(0, SETTLES_S, -aheadS));
      const open = partWay(COMING, 1, sounds) * stays * partWay(WEAK, 1, moment.strength);
      const half =
        lane === null
          ? thread + moment.body * (rest - thread + open * (full - rest))
          : thread + moment.body * open * (full - thread);
      const at = (first + i) * POINT;
      points[at] = this.x;
      points[at + 1] = this.y;
      points[at + 2] = moment.there * half;
      points[at + 3] = (endS - timeS) * perS;
    }
    // Beyond the far end, straight on.
    const far = first * POINT;
    for (let k = 1; k <= 3; k++) {
      const at = (first - k) * POINT;
      points[at] = points[far]! + future.x * k * BEYOND * unit;
      points[at + 1] = points[far + 1]! + future.y * k * BEYOND * unit;
      points[at + 2] = 0;
      points[at + 3] = points[far + 3]! - k * BEYOND * unit;
    }
    // Beyond the near end: on into the cable of the body, or straight on into what has sounded.
    const near = (first + count - 1) * POINT;
    const top = strand * TOP;
    const [wayX, wayY] = joins ? [tops[top + 2]!, tops[top + 3]!] : [-future.x, -future.y];
    const into = (joins ? INTO : BEYOND) * unit;
    for (let k = 1; k <= 3; k++) {
      const at = near + k * POINT;
      points[at] = points[near]! + wayX * k * into;
      points[at + 1] = points[near + 1]! + wayY * k * into;
      points[at + 2] = 0;
      points[at + 3] = points[near + 3]! + k * into;
    }
  }

  /** A line of the staff, from where the score begins to where it ends. It never moves. */
  private writeStaff(points: Float32Array, first: number, across: number, half: number): void {
    const { joinS, behindS, aheadS, unit } = this.plan;
    this.place(joinS > 0 ? joinS : -behindS, across, 0, null);
    const [fromX, fromY] = [this.x, this.y];
    this.place(aheadS, across, 0, null);
    writeStroke(points, first, fromX, fromY, this.x, this.y, half * unit);
  }

  /** A short mark on each keynote of the staff where a bar begins. They run with the notes. */
  private writeMarks(nowS: number): void {
    const { plan, barS, firstBeatS, marks } = this;
    const { points } = this.scene;
    const { joinS, behindS, aheadS, unit, across } = plan;
    const fromS = nowS + (joinS > 0 ? joinS : -behindS);
    const long = Math.hypot(across.x, across.y);
    const [markX, markY] = [(across.x / long) * MARK * unit, (across.y / long) * MARK * unit];
    const firstBar = Math.ceil((fromS - firstBeatS) / barS);
    let at = marks.first;
    for (let bar = firstBar; bar < firstBar + marks.bars; bar++) {
      const aheadOfNowS = firstBeatS + bar * barS - nowS;
      const half = aheadOfNowS <= aheadS ? KEYNOTE * unit : 0;
      for (const lane of marks.lanes) {
        this.place(aheadOfNowS, lane, 0, null);
        writeStroke(
          points,
          at,
          this.x - markX,
          this.y - markY,
          this.x + markX,
          this.y + markY,
          half,
        );
        at += 6;
      }
    }
  }
}

const isRole = (role: Role) => (line: Line) => line.role === role;

/** A straight stroke from one point to another, as six points of a cable. */
function writeStroke(
  points: Float32Array,
  first: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  half: number,
): void {
  const long = Math.hypot(toX - fromX, toY - fromY);
  for (let i = 0; i < 6; i++) {
    const isEnd = i >= 3;
    points.set(
      [isEnd ? toX : fromX, isEnd ? toY : fromY, half, isEnd ? long : 0],
      (first + i) * POINT,
    );
  }
}

/**
 * The lines of a staff: every pitch within the range whose name is one of those that sound most in the song. The one
 * that sounds most of all is the keynote, and its lines carry the marks of the bars.
 */
export function staffOf(
  lines: readonly Line[],
  { low, high }: ReturnType<typeof rangeOf>,
): { readonly midi: number; readonly isKeynote: boolean }[] {
  const sounds = new Float64Array(12);
  for (const { notes } of lines)
    for (const { midi, atS, endS } of notes)
      if (midi !== null) sounds[((Math.round(midi) % 12) + 12) % 12]! += endS - atS;
  const all = sounds.reduce((a, b) => a + b, 0);
  if (all === 0) return [];
  const byWeight = [...sounds.keys()].sort((a, b) => sounds[b]! - sounds[a]!);
  const classes: number[] = [];
  let held = 0;
  for (const name of byWeight) {
    if (classes.length >= MOST_CLASSES || held >= STAFF_SHARE * all) break;
    classes.push(name);
    held += sounds[name]!;
  }
  const staff = [];
  for (let midi = Math.ceil(low); midi <= Math.floor(high); midi++)
    if (classes.includes(midi % 12)) staff.push({ midi, isKeynote: midi % 12 === classes[0] });
  return staff;
}
