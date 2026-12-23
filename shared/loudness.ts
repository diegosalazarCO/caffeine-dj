// Loudness as every part of the project measures it: EBU R128, by ffmpeg.

export interface Loudness {
  integratedLufs: number;
  /** Highest sample or highest true peak, whichever the filter was asked for. */
  peakDb: number;
}

/** The measuring filter. Without `dualmono`, mono files read 3 LU too quiet. */
export function loudnessFilter(peak: 'sample' | 'true', framelog: 'info' | 'quiet' = 'quiet') {
  return `ebur128=peak=${peak}:dualmono=true:framelog=${framelog}`;
}

/** Reads the summary the filter logs at the end. Digital silence has a peak of -Infinity. */
export function readLoudness(log: string): Loudness {
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const read = (label: string) => {
    const text = summary.match(new RegExp(`${label}:\\s*(-inf|-?[\\d.]+)`))?.[1];
    return text === '-inf' ? -Infinity : Number(text ?? NaN);
  };
  return { integratedLufs: read('I'), peakDb: read('Peak') };
}
