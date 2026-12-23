import { describe, expect, it } from 'vitest';
import { searchSongs } from './search.ts';

const songs = [
  { id: '1', title: 'Déjà Vu', artist: 'Beyoncé' },
  { id: '2', title: 'Love on Top', artist: 'Beyoncé' },
  { id: '3', title: 'Glover', artist: 'Someone' },
  { id: '4', title: 'Lovely Day', artist: 'Bill Withers' },
  { id: '5', title: "Don't Stop", artist: 'Love' },
  { id: '6', title: 'Ночь' },
  { id: '7', title: 'T.N.T.', artist: 'AC/DC' },
  { id: '8', title: 'Weißes Fleisch', artist: 'Blink-182' },
  { id: '9', title: 'Ænema', artist: 'Røyksopp' },
];
const find = (text: string) => searchSongs(songs, text).map(({ id }) => id);

describe('the search', () => {
  it.each([
    ['ignores case and accents', 'BEYONCE deja', ['1']],
    ['finds words in any order, in title and artist', 'top beyoncé', ['2']],
    ['needs every word', 'beyonce nothing', []],
    ['ignores apostrophes', 'dont', ['5']],
    ['knows other alphabets', 'ночь', ['6']],
    ['does without the signs inside a name', 'acdc tnt', ['7']],
    ['also finds it with them', 'ac/dc t.n.t.', ['7']],
    ['does without a hyphen', 'blink182', ['8']],
    ['takes plain letters for special ones', 'weisses', ['8']],
    ['takes them for Nordic ones', 'royksopp aenema', ['9']],
    ['and special ones as they are', 'Røyksopp Ænema', ['9']],
    ['does nothing without a word', ' - ', []],
  ])('%s', (_, text, expected) => {
    expect(find(text)).toEqual(expected);
  });

  it('puts whole words before beginnings and those before the rest, and titles before artists', () => {
    expect(find('love')).toEqual(['2', '5', '4', '3']);
  });

  it('puts the shorter of two names first when both have every word', () => {
    const [long, short] = [
      { id: 'long', title: 'Hello, Is It Me' },
      { id: 'short', title: 'Hello' },
    ];
    expect(searchSongs([long, short], 'hello')).toEqual([short, long]);
  });

  it('stops at fifty', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ id: `${i}`, title: 'Same' }));
    expect(searchSongs(many, 'same')).toHaveLength(50);
  });
});
