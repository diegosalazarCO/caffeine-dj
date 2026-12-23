import { rename, writeFile } from 'node:fs/promises';

/** Writes the whole file or nothing: a crash half way leaves the old one. One writer at a time. */
export async function replaceFile(file: string, text: string | Iterable<string>): Promise<void> {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, file);
}
