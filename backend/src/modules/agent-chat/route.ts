import type { AgentKey } from "./tools/types.js";

/**
 * Fast domain detect from the user question (uz/ru/en/ky keywords).
 * LLM still answers with tools; this picks which tool pack to load.
 */
export function detectAgent(question: string): AgentKey | null {
  const q = question.toLowerCase();

  const rules: [AgentKey, RegExp][] = [
    ["logistics", /yetkaz|kechik|kuryer|dostav|delivery|logistik|on[_\s-]?route|failed\s*deliver/i],
    ["finance", /kredit|limit|qarz|undir|debitor|balans|collection|overlimit|долг|кредитн|лимит/i],
    ["audit", /audit|inventar|kamomad|sanoq|farq|variance|stuck|омбор.*аудит|инвентар/i],
    [
      "stock",
      /zaxira|tugay|yaroqlik|expires?|muddat|qoldiq|stock|cover|sekin|harakatsiz|o['ʻ']?lik|dead\s*stock|неликвид|залежал|товар.*конч|запас/i,
    ],
    ["sales", /reja|dormant|buyurtma\s*bermadi|ortda|prognoz|sotuv|план|продаж|агент.*отста/i],
  ];

  for (const [key, re] of rules) {
    if (re.test(q)) return key;
  }
  return null;
}
