/**
 * Tokenizer + binary-search token matching.
 *
 * "Token binary matching": tokens are lowercased words; for each document we
 * sort its token array and look up query terms with binary search
 * (lowerBound/upperBound) — no hash map, no regex over the text per term.
 */
const SPLIT_RE = /[^\p{L}\p{N}]+/u;

export function tokenize(text: string): string[] {
  return text.toLowerCase().split(SPLIT_RE).filter(Boolean);
}

/** tokenize + sort (the sorted token array used for binary search) */
export function sortedTokens(text: string): string[] {
  return tokenize(text).sort();
}

export function lowerBound(arr: string[], value: string): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function upperBound(arr: string[], value: string): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** exact token count in a sorted token array (binary search) */
export function countExact(sorted: string[], term: string): number {
  const lo = lowerBound(sorted, term);
  if (lo === sorted.length || sorted[lo] !== term) return 0;
  return upperBound(sorted, term) - lo;
}

/**
 * Count tokens that start with `term` (prefix match), via binary search.
 * The prefix range is contiguous in the sorted array: [lowerBound(term), …).
 */
export function countPrefix(sorted: string[], term: string, cap = 100000): number {
  let i = lowerBound(sorted, term);
  let n = 0;
  while (i < sorted.length && sorted[i].startsWith(term)) {
    n++;
    i++;
    if (n >= cap) break;
  }
  return n;
}
