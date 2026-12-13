import React from 'react';
import { parseSakhiFormatting } from '@shared/sakhiFormatting';

export const SakhiFormattedText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {parseSakhiFormatting(text).map((part, index) =>
      part.bold ? (
        <strong key={index}>{part.text}</strong>
      ) : part.italic ? (
        <em key={index}>{part.text}</em>
      ) : (
        <React.Fragment key={index}>{part.text}</React.Fragment>
      )
    )}
  </>
);
