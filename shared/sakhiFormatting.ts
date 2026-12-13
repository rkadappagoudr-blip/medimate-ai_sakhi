export interface SakhiTextPart {
  text: string;
  bold: boolean;
  italic?: boolean;
}

function cleanMarkdownLines(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line =>
      /^\s*(?:-{3,}|_{3,}|\*{3,}|\/{2,})\s*$/.test(line)
        ? ''
        : line
            .replace(/^(\s{0,3})#{1,6}\s+/, '$1')
            .replace(/^(\s*)[-*+]\s+/, '$1• ')
            .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
            .replace(/`([^`\n]+)`/g, '$1')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function plainSakhiText(text: string): string {
  return parseSakhiFormatting(text)
    .map(part => part.text)
    .join('');
}

export function parseSakhiFormatting(input: string): SakhiTextPart[] {
  const text = cleanMarkdownLines(input || '');
  const parts: SakhiTextPart[] = [];
  const formattingPattern =
    /\*\*([^*\n]+)\*\*|__([^_\n]+)__|(?<![\w])_([^_\n]+)_(?![\w])|(?<![\w*])\*([^*\n]+)\*(?![\w*])/g;
  let plainTextStart = 0;
  let match: RegExpExecArray | null;

  while ((match = formattingPattern.exec(text)) !== null) {
    let precedingBackslashes = 0;
    for (let index = match.index - 1; index >= 0 && text[index] === '\\'; index -= 1) {
      precedingBackslashes += 1;
    }

    if (precedingBackslashes % 2 === 1) continue;

    if (match.index > plainTextStart) {
      parts.push({ text: text.slice(plainTextStart, match.index), bold: false });
    }
    const boldText = match[1] || match[2];
    const italicText = match[3] || match[4];
    parts.push(boldText ? { text: boldText, bold: true } : { text: italicText, bold: false, italic: true });
    plainTextStart = match.index + match[0].length;
  }

  if (plainTextStart < text.length) {
    parts.push({ text: text.slice(plainTextStart), bold: false });
  }

  return parts.length > 0 ? parts : [{ text, bold: false }];
}
