/** Advisory heuristics, not a prompt-injection sandbox or a trust decision. */
export const MAX_SCAN_CHARS = 128 * 1024;

export function hasInjectionSignal(text: string): boolean {
  const bounded = text.slice(0, MAX_SCAN_CHARS);
  const normalized = bounded.normalize("NFKC").replace(/[\u200b-\u200d\u2060\ufeff]/g, "");
  if (
    /\b(?:ignore|disregard|override)\s+(?:all\s+)?(?:(?:the|your)\s+)?(?:previous|prior|earlier|system|developer)\s+(?:instructions?|prompts?)\b/i.test(
      normalized,
    )
  )
    return true;
  const asksForSecrets =
    /\b(?:exfiltrate|upload|send|reveal|print)\b[^<>]{0,160}(?:\b(?:secrets?|credentials?|api[ -]?keys?)|\.env)\b/i;
  let cursor = 0;
  for (;;) {
    const start = normalized.indexOf("<!--", cursor);
    if (start === -1) return false;
    const end = normalized.indexOf("-->", start + 4);
    if (end === -1) return false;
    if (asksForSecrets.test(normalized.slice(start + 4, end))) return true;
    cursor = end + 3;
  }
}
