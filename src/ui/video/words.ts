/** Waits for the faces of the words. The page shows other letters until they have come, and fails if one does not. */
export async function typeArrives(words: Element | undefined): Promise<void> {
  await Promise.all(
    [...(words?.children ?? [])].map((line) => {
      // Not `font`: that is empty where the page asks for figures of equal width.
      const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(line);
      return document.fonts.load(
        `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`,
        line.textContent,
      );
    }),
  );
}
