/** Ett tal mellan 0 och 1 ur texten, lika varje gång. */
export function lott(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Blandas en gång till, annars följer lotten den sista siffran i id:t.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}
