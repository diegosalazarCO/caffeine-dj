import { bytesOf, SAMPLE_RATE, type Pack, type Sound, type SoundId } from '../core/jam/loops.ts';
import { MOST_DECODED_BYTES, type LoopPlayer, type LoopSource } from '../core/jam/ports.ts';
import { SoundNotStarted, SourceUnreachable } from '../core/ports.ts';

/** Half an hour needs about 35 MB of files. After many taps it is more, and then the oldest have to come again. */
const MOST_FILE_BYTES = 48_000_000;
/** So many files are on their way at once, and so many are decoded at once. More would hold up the urgent ones. */
const AT_ONCE = 3;
/** How often a Mac that does not answer is asked again. */
const RETRY_S = 5;
/** A file nobody has seen yet counts as large as this: 128 kbit/s. */
const BYTES_PER_FRAME = 16_000 / SAMPLE_RATE;
/** A voice rings on after its last beat, and the clock may tick only once a second. */
const RING_S = 3;

/** What the DJ asks for. */
export interface Needs {
  /** To be held as files, the most urgent first. */
  readonly keeps: readonly SoundId[];
  /** To be decoded, the most urgent first. */
  readonly wants: readonly SoundId[];
  /** Written in the score. None of them is dropped. */
  readonly played: readonly SoundId[];
}

/**
 * The loops that the phone holds: as files, which are small, and decoded, which are large. It fetches and decodes what the
 * DJ needs next, and never holds more than there is room for.
 */
export class Shelf {
  /** Another DJ's songs may still fill the memory. Then loops only come as files. */
  mayDecode = true;
  /** The mixer itself does not work, so nothing is decoded until `forgive`. */
  hasNoSound = false;
  /** The Mac does not answer. */
  isAway = false;
  private readonly player: LoopPlayer;
  private readonly source: LoopSource;
  private readonly onDecoded: () => void;
  private sounds: ReadonlyMap<SoundId, Sound> = new Map();
  private needs: Needs = { keeps: [], wants: [], played: [] };
  /** The oldest first, as in `decoded`. */
  private readonly files = new Map<SoundId, ArrayBuffer>();
  /** Also of files that were dropped. */
  private readonly sizes = new Map<SoundId, number>();
  /** A new set each time the Mac goes: what was on its way then may hang for long, and nobody waits for it. */
  private fetching = new Set<SoundId>();
  /** Also those that are being decoded, which take their memory already. */
  private readonly decoded = new Map<SoundId, Sound>();
  private readonly decoding = new Set<SoundId>();
  /** When each was last written in the score. */
  private readonly playedAtS = new Map<SoundId, number>();
  /** Files that are gone, or that will not play. */
  private readonly broken = new Set<SoundId>();
  /** What the Mac has now. Null: no loops at all. */
  private offered: Pack | null = null;
  /** Opened, and not among the loops that the Mac has now. Only what is held of them can still be had. */
  private withdrawn: ReadonlySet<SoundId> = new Set();
  private retryAtS = -Infinity;
  /** The worklets of the mixer come from the Mac as well. */
  private decodeAtS = -Infinity;
  /** Counts how often everything was dropped. What was being decoded then is no longer wanted. */
  private clearings = 0;
  /** Null when something has changed. */
  private readySounds: ReadonlySet<SoundId> | null = null;
  private atHandSounds: ReadonlySet<SoundId> | null = null;

  /** `onDecoded` is called after each loop, for whoever cannot wait for the next tick. */
  constructor(player: LoopPlayer, source: LoopSource, onDecoded: () => void = () => {}) {
    this.player = player;
    this.source = source;
    this.onDecoded = onDecoded;
  }

  /** From now on these are the loops there are. Files of another pack can stay, as their ids say what is in them. */
  open(pack: Pack) {
    this.sounds = new Map<SoundId, Sound>([...pack.loops, ...pack.effects]);
    this.broken.clear();
    this.offered = pack;
    this.withdrawn = new Set();
    this.atHandSounds = null;
  }

  /** The Mac has these loops now, but those that were opened are still in use. */
  offer(pack: Pack | null) {
    if (pack === this.offered) return;
    this.offered = pack;
    const isThere = (id: SoundId) => pack?.loops.has(id) || pack?.effects.has(id);
    this.withdrawn = new Set([...this.sounds.keys()].filter((id) => !isThere(id)));
    this.atHandSounds = null;
  }

  /** Decoded, so they can sound now. The same set until something changes, like `atHand`. */
  get ready(): ReadonlySet<SoundId> {
    return (this.readySounds ??= new Set(
      [...this.decoded.keys()].filter((id) => !this.decoding.has(id)),
    ));
  }

  /** Decoded, held as a file, or to be had from the Mac. */
  get atHand(): ReadonlySet<SoundId> {
    const canCome = (id: SoundId) => !this.isAway && !this.withdrawn.has(id);
    const isThere = (id: SoundId) => !this.broken.has(id) && (canCome(id) || this.holds(id));
    return (this.atHandSounds ??= new Set([...this.sounds.keys()].filter(isThere)));
  }

  /** No loop takes any memory but for its file. */
  get isEmpty(): boolean {
    return !this.decoded.size && !this.decoding.size;
  }

  get fileBytes(): number {
    return [...this.files.values()].reduce((sum, { byteLength }) => sum + byteLength, 0);
  }

  get brokenCount(): number {
    return this.broken.size;
  }

  /** It can sound as soon as it is decoded, whatever the Mac does. */
  holds(id: SoundId): boolean {
    return this.files.has(id) || this.ready.has(id);
  }

  tend(needs: Needs) {
    this.needs = needs;
    const nowS = this.nowS();
    for (const id of needs.played) this.playedAtS.set(id, nowS);
    this.work();
  }

  /** Has to be called again and again, for what has to wait for a moment. */
  work() {
    this.fetchMore();
    this.decodeMore();
  }

  /** The Mac does not answer, as somebody else has found out. */
  lose() {
    if (!this.isAway) this.miss();
  }

  /** The Mac has answered. */
  find() {
    this.setAway(false);
    this.decodeAtS = -Infinity;
    this.work();
  }

  /** Another tap is a wish to try everything again. */
  forgive() {
    this.hasNoSound = false;
    this.broken.clear();
    this.atHandSounds = null;
    this.work();
  }

  /** Frees all memory but for the files. */
  clear() {
    this.clearings++;
    this.needs = { ...this.needs, wants: [], played: [] };
    this.playedAtS.clear();
    for (const id of this.decoded.keys()) if (!this.decoding.has(id)) this.drop(id);
  }

  /** It is asked again after a while. */
  private miss() {
    this.setAway(true);
    this.fetching = new Set();
    this.retryAtS = this.nowS() + RETRY_S;
  }

  private nowS(): number {
    return this.player.nowFrame() / SAMPLE_RATE;
  }

  private setAway(isAway: boolean) {
    if (isAway !== this.isAway) this.atHandSounds = null;
    this.isAway = isAway;
  }

  private markBroken(id: SoundId) {
    this.broken.add(id);
    this.atHandSounds = null;
  }

  /** What the phone holds has changed. While the Mac has all the others, that makes no difference to what is at hand. */
  private forget() {
    this.readySounds = null;
    if (this.isAway || this.withdrawn.size) this.atHandSounds = null;
  }

  private fetchMore() {
    if (this.isAway && this.nowS() < this.retryAtS) return;
    const isLost = (id: SoundId) => this.broken.has(id) || this.withdrawn.has(id);
    const isMissing = (id: SoundId) => !this.files.has(id) && !this.fetching.has(id) && !isLost(id);
    let missing = [...this.keptFiles()].filter(isMissing);
    // Any file will do to find out whether the Mac is back.
    if (this.isAway && !missing.length) missing = [...this.sounds.keys()].filter(isMissing);
    const hands = (this.isAway ? 1 : AT_ONCE) - this.fetching.size;
    for (const id of missing.slice(0, Math.max(0, hands))) void this.fetch(id);
  }

  private async fetch(id: SoundId) {
    const { fetching } = this;
    fetching.add(id);
    try {
      this.store(id, await this.source.read(id));
      this.setAway(false);
    } catch (error) {
      if (!(error instanceof SourceUnreachable)) this.markBroken(id);
      else if (fetching === this.fetching) this.miss();
    }
    fetching.delete(id);
    this.forget();
    this.work();
  }

  private store(id: SoundId, file: ArrayBuffer) {
    this.sizes.set(id, file.byteLength);
    const kept = this.keptFiles();
    let bytes = this.fileBytes + file.byteLength;
    for (const [other, { byteLength }] of this.files) {
      if (bytes <= MOST_FILE_BYTES) break;
      if (kept.has(other)) continue;
      this.files.delete(other);
      bytes -= byteLength;
    }
    if (bytes <= MOST_FILE_BYTES) this.files.set(id, file);
  }

  /** As many of the needed files as there is room for. */
  private keptFiles(): ReadonlySet<SoundId> {
    return this.mostUrgent(
      this.needs.keeps,
      (sound) =>
        this.sizes.get(sound.id) ?? (bytesOf(sound) / (4 * sound.channels)) * BYTES_PER_FRAME,
      MOST_FILE_BYTES,
    );
  }

  private decodeMore() {
    if (!this.mayDecode || this.hasNoSound || this.nowS() < this.decodeAtS) return;
    const { wants } = this.needs;
    const wanted = this.mostUrgent([...this.playing(), ...wants], bytesOf, MOST_DECODED_BYTES);
    for (const id of wanted) {
      if (this.decoding.size >= AT_ONCE) return;
      const file = this.files.get(id);
      if (!file || this.decoded.has(id) || this.broken.has(id)) continue;
      const sound = this.sounds.get(id)!;
      if (!this.makeRoom(bytesOf(sound), wanted)) return;
      // Decoding empties the file, and it may be needed again.
      void this.decode(sound, file.slice(0));
    }
  }

  private async decode(sound: Sound, file: ArrayBuffer) {
    const { id } = sound;
    const { clearings } = this;
    this.decoded.set(id, sound);
    this.decoding.add(id);
    try {
      await this.player.load(sound, file);
      if (clearings !== this.clearings) this.drop(id);
    } catch (error) {
      this.decoded.delete(id);
      if (error instanceof SoundNotStarted) this.hasNoSound = true;
      else if (error instanceof SourceUnreachable) {
        this.miss();
        this.decodeAtS = this.nowS() + RETRY_S;
      } else this.markBroken(id);
    }
    this.decoding.delete(id);
    this.forget();
    this.work();
    this.onDecoded();
  }

  private playing(): readonly SoundId[] {
    const sinceS = this.nowS() - RING_S;
    return [...this.playedAtS].flatMap(([id, atS]) =>
      atS >= sinceS && this.decoded.has(id) ? [id] : [],
    );
  }

  /** Drops the oldest loops that are not wanted, until there is room for so much more. */
  private makeRoom(moreBytes: number, wanted: ReadonlySet<SoundId>): boolean {
    let bytes = moreBytes;
    for (const sound of this.decoded.values()) bytes += bytesOf(sound);
    for (const [id, sound] of this.decoded) {
      if (bytes <= MOST_DECODED_BYTES) break;
      if (wanted.has(id) || this.decoding.has(id)) continue;
      this.drop(id);
      bytes -= bytesOf(sound);
    }
    return bytes <= MOST_DECODED_BYTES;
  }

  private drop(id: SoundId) {
    this.player.drop(id);
    this.decoded.delete(id);
    this.playedAtS.delete(id);
    this.forget();
  }

  /** The first of these sounds that fit into so many bytes together. */
  private mostUrgent(
    ids: readonly SoundId[],
    sizeOf: (sound: Sound) => number,
    mostBytes: number,
  ): ReadonlySet<SoundId> {
    const chosen = new Set<SoundId>();
    let bytes = 0;
    for (const id of ids) {
      const sound = this.sounds.get(id);
      if (!sound || chosen.has(id)) continue;
      bytes += sizeOf(sound);
      if (bytes > mostBytes) break;
      chosen.add(id);
    }
    return chosen;
  }
}
