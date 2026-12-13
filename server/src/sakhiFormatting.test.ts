import { describe, expect, it } from 'vitest';
import { parseSakhiFormatting } from '../../shared/sakhiFormatting.js';

describe('Sakhi response formatting', () => {
  it('leaves unformatted English and Kannada examples unchanged', () => {
    expect(parseSakhiFormatting('Drink plenty of water.')).toEqual([
      { text: 'Drink plenty of water.', bold: false },
    ]);
    expect(parseSakhiFormatting('ಸಾಕಷ್ಟು ನೀರು ಕುಡಿಯಿರಿ.')).toEqual([
      { text: 'ಸಾಕಷ್ಟು ನೀರು ಕುಡಿಯಿರಿ.', bold: false },
    ]);
  });

  it('parses English and Kannada bold markers without changing their text', () => {
    const text = 'Drink **plenty of water.** ಸಾಕಷ್ಟು **ನೀರು ಕುಡಿಯಿರಿ.**';
    const parts = parseSakhiFormatting(text);

    expect(parts.map(part => part.text).join('')).toBe('Drink plenty of water. ಸಾಕಷ್ಟು ನೀರು ಕುಡಿಯಿರಿ.');
    expect(parts.filter(part => part.bold).map(part => part.text)).toEqual([
      'plenty of water.',
      'ನೀರು ಕುಡಿಯಿರಿ.',
    ]);
  });

  it('preserves unmatched, escaped, and single asterisks', () => {
    for (const text of ['2**3', '\\**literal**']) {
      const parts = parseSakhiFormatting(text);
      expect(parts.map(part => part.text).join('')).toBe(text);
      expect(parts.every(part => !part.bold)).toBe(true);
    }

    const emphasis = parseSakhiFormatting('*note*');
    expect(emphasis.map(part => part.text).join('')).toBe('note');
    expect(emphasis[0]).toMatchObject({ italic: true });
  });

  it('preserves mixed Kannada-English text and paragraph spacing', () => {
    const text = 'Drink **ಸಾಕಷ್ಟು water**.\n\nTake rest.';
    const parts = parseSakhiFormatting(text);

    expect(parts.map(part => part.text).join('')).toBe('Drink ಸಾಕಷ್ಟು water.\n\nTake rest.');
    expect(parts.find(part => part.bold)?.text).toBe('ಸಾಕಷ್ಟು water');
  });

  it('cleans Markdown headings, list markers, inline formatting, and separator-only lines', () => {
    const text = '## Summary\n\n- **Glucose**: 118.4 mg/dL (range 70–99)\n---\n//\nKeep _important_ details.';
    const parts = parseSakhiFormatting(text);

    expect(parts.map(part => part.text).join('')).toBe(
      'Summary\n\n• Glucose: 118.4 mg/dL (range 70–99)\n\nKeep important details.'
    );
    expect(parts.find(part => part.bold)?.text).toBe('Glucose');
    expect(parts.find(part => part.italic)?.text).toBe('important');
  });

  it('preserves URLs, arithmetic, units, dates, and underscores in identifiers', () => {
    const text = 'Hb_A1c 7.25%, 2**3, 5/2, 2026-12-13, https://example.test/a_b';
    const parts = parseSakhiFormatting(text);

    expect(parts.map(part => part.text).join('')).toBe(text);
    expect(parts.every(part => !part.bold && !part.italic)).toBe(true);
  });
});
