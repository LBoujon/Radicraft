export function parseSdfMulti(sdfText: string): string[] {
  return sdfText
    .split(/\$\$\$\$/)
    .map((block) => block.trim())
    .filter((block) => block.includes('V2000') || block.includes('M  END'));
}
