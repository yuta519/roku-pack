// The Voice draft: one line per recognised phrase or typed line.
export type VoiceLine = { id: number; text: string };

let lastId = 0;
export const newLine = (text: string): VoiceLine => ({ id: ++lastId, text });

export const joinLines = (lines: VoiceLine[]) =>
  lines
    .map((line) => line.text.trim())
    .filter(Boolean)
    .join('\n');

// Keeps lines added or edited while the save was running. Compares the trimmed text, as that is what was saved.
export function removeSubmittedLines(current: VoiceLine[], submitted: VoiceLine[]): VoiceLine[] {
  const submittedText = new Map(submitted.map((line) => [line.id, line.text.trim()]));
  return current.filter((line) => submittedText.get(line.id) !== line.text.trim());
}

// Appends a copy of the line (with a fresh id) to the end so VoiceInput's reversed list shows it at the top.
export function duplicateLine(lines: VoiceLine[], lineId: number): VoiceLine[] {
  const target = lines.find((line) => line.id === lineId);
  if (!target || !target.text.trim()) return lines;
  return [...lines, newLine(target.text)];
}
