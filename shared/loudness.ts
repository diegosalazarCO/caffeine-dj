// Loudness as every part of the project measures it: EBU R128, by ffmpeg.

export interface Loudness {
  integratedLufs: number;
  /** Highest sample or highest true peak, whichever the filter was asked for. */
  peakDb: number;
}

/** The measuring filter. Without `dualmono`, mono files read 3 LU too quiet. */
export function loudnessFilter(
  peak: 'sample' | 'true' | 'both',
  framelog: 'info' | 'quiet' = 'quiet',
) {
  return `ebur128=peak=${peak === 'both' ? 'sample+true' : peak}:dualmono=true:framelog=${framelog}`;
}

/** A number of the summary the filter logs at the end. Digital silence has a peak of -Infinity. */
function read(log: string, label: string): number {
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const text = summary.match(new RegExp(`${label}:\\s*(-inf|-?[\\d.]+)`))?.[1];
  return text === '-inf' ? -Infinity : Number(text ?? NaN);
}

/** Reads the summary. Of a filter that was asked for both peaks, `peakDb` is the highest sample. */
export function readLoudness(log: string): Loudness {
  return { integratedLufs: read(log, 'I'), peakDb: read(log, 'Peak') };
}

/**
 * Both peaks of one pass with `loudnessFilter('both')`. The true peak is three quarters of the work of
 * measuring a file, and the highest sample comes with it for nothing.
 */
export function readPeaks(log: string): { samplePeakDb: number; truePeakDb: number } {
  const peak = (kind: string) => read(log, `${kind} peak:\\s*Peak`);
  return { samplePeakDb: peak('Sample'), truePeakDb: peak('True') };
}
