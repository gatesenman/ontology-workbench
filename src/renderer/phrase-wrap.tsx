import React from "react";

const TOKEN = /([·•・、，,；;：:。！？!?）)】》]|[（(【《]|→|—)/u;
const OPEN = /^[（(【《]$/u;
const BREAK_AFTER = /^[·•・、，,；;：:。！？!?）)】》→—]$/u;

/** Split on punctuation and keep each phrase in a nowrap span. Never insert wbr or zwsp. */
export function phraseWrap(text: string): React.ReactNode {
  const phrases: string[] = [];
  let current = "";
  for (const token of text.split(TOKEN)) {
    if (!token) continue;
    if (OPEN.test(token)) {
      if (current) phrases.push(current);
      current = token;
    } else if (BREAK_AFTER.test(token)) {
      current += token;
      phrases.push(current);
      current = "";
    } else {
      current += token;
    }
  }
  if (current) phrases.push(current);
  return phrases.map((phrase, i) => (
    <span className="phrase-nowrap" key={i}>
      {phrase}
    </span>
  ));
}
