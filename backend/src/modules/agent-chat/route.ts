import type { AgentKey } from "./tools/types.js";

/**
 * Fast domain detect from the user question (uz/ru/en/ky keywords).
 * LLM still answers with tools; this picks which tool pack to load.
 *
 * Hard markers beat soft/ambiguous words (e.g. «audit kechikkan» → audit,
 * not logistics — bare «kechik» alone would otherwise steal the match).
 */
export function detectAgent(question: string): AgentKey | null {
  const q = question.toLowerCase();

  const hard: [AgentKey, RegExp][] = [
    ["audit", /audit|inventar|kamomad|sanoq|variance|stuck|омбор.*аудит|инвентар|аудит/i],
    ["logistics", /yetkaz|kuryer|dostav|delivery|logistik|on[_\s-]?route|failed\s*deliver|reys|marshrut|optimiz|маршрут/i],
    ["finance", /kredit|qarz|undir|debitor|balans|collection|overlimit|to['ʻ']?lov|moliya|долг|кредитн|оплат|финанс/i],
    [
      "stock",
      /zaxira|tugay|yaroqlik|expires?|muddat|qoldiq|\bstock\b|cover|sekin|harakatsiz|o['ʻ']?lik|dead\s*stock|неликвид|залежал|товар.*конч|запас/i,
    ],
    ["sales", /reja|dormant|buyurtma\s*berma|faol\s*emas|prognoz|sotuv|tushum|trend|план|продаж|выручк/i],
  ];

  for (const [key, re] of hard) {
    if (re.test(q)) return key;
  }

  const soft: [AgentKey, RegExp][] = [
    ["logistics", /kechik/i],
    ["finance", /limit|лимит/i],
    ["audit", /farq/i],
    ["sales", /ortda|oylik|агент.*отста/i],
  ];

  for (const [key, re] of soft) {
    if (re.test(q)) return key;
  }

  return null;
}
