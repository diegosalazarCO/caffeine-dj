// Makes our patched copy of signalsmith-stretch 1.3.2:
//   node patch-stretch.mjs node_modules/signalsmith-stretch/SignalsmithStretch.mjs src/audio/vendor/signalsmith-stretch.mjs
// Throws when the upstream text is not what we patched, which is the signal to look again.
import fs from 'node:fs';
let s = fs.readFileSync(process.argv[2], 'utf8');
const rep = (a, b) => {
  if (s.split(a).length !== 2) throw Error('anchor: ' + a);
  s = s.replace(a, () => b);
};
// Read the documented `output` field, and keep changes that are already queued.
rep(
  `let outputTime = ('outputTime' in objIn) ? objIn.outputTime : currentTime;`,
  `let outputTime = (typeof objIn.output === 'number') ? objIn.output : currentTime;`,
);
rep(
  `let latestSegment = this.timeMap[this.timeMap.length - 1];
					while (this.timeMap.length && this.timeMap[this.timeMap.length - 1].output >= outputTime) {
						latestSegment = this.timeMap.pop();
					}`,
  `while (this.timeMap.length > 1 && this.timeMap[this.timeMap.length - 1].output >= outputTime) this.timeMap.pop();
					let latestSegment = this.timeMap[this.timeMap.length - 1];`,
);
rep(
  `while (this.timeMap.length > 1 && this.timeMap[1].output <= outputTime) {
						this.timeMap.shift();
						currentMapSegment = this.timeMap[0];
					}`,
  `while (this.timeMap.length > 1 && this.timeMap[1].output <= currentTime) {
						this.timeMap.shift();
						currentMapSegment = this.timeMap[0];
					}`,
);
rep(
  `let inputTime = currentMapSegment.input + (outputTime - currentMapSegment.output)*rate;`,
  `let inputTime = currentMapSegment.input + (currentTime - currentMapSegment.output)*rate;`,
);
// Advance through the track's chunks. Without this a deck holding more than one buffer dies after 0.14 s.
rep(
  `						audioSamples += count;
						blockSamples += count;
					} else { // we're already past this buffer - skip it
						audioSamples += audioBuffer[0].length;
					}`,
  `						inputSamples += count;
						blockSamples += count;
					}
					audioSamples = bufferEnd;`,
);
// The package ships no licence file, but MIT asks for the notice in every copy. This is the text of
// LICENSE.txt in the upstream repository. `/*!` makes the build keep it in the published site.
const notice = `/*!
signalsmith-stretch 1.3.2, changed for caffeine-dj by patch-stretch.mjs.

MIT License

Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
`;
fs.writeFileSync(process.argv[3], notice + s);
