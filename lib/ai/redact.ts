const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[private key removed]"],
  [/\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g, "[api key removed]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[token removed]"],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/-]{16,}=*/g, "$1 [token removed]"],
  [/\b(password|passwd|pwd|secret|api[_ -]?key|access[_ -]?token|wstoken)(\s*(?:=|:|\bis\b)\s*)(?!\[)("[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi, "$1$2[removed]"],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email removed]"],
];

/** Removes secrets and email addresses before text is sent to an external AI provider. */
export function redact(text: string) {
  return PATTERNS.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text);
}

/** Redacts, and stops record text from closing or opening the evidence delimiters. */
export function safeEvidence(text: string) {
  return redact(text).replace(/<(?=\s*\/?\s*untrusted)/gi, "‹");
}
