export interface SutraEntry { number: string; text: string; roman: string }

// Share the catalog between inline lookup and Find and Replace. Only load it
// when requested, and allow a failed request to be retried.
let catalog: Promise<SutraEntry[]> | undefined;
export function loadSutraCatalog() {
  return catalog ??= fetch("/sanskrit/sutras.json").then(async response => {
    if (!response.ok) throw new Error("Sūtra lookup unavailable");
    return (await response.json()).data as SutraEntry[];
  }).catch(error => { catalog = undefined; throw error; });
}

export function normalizeSutraQuery(value: string): string {
  return value.normalize("NFC").replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966))
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\u200c\u200d]/g, "").trim();
}

const resultLimit = 30;
const phrase = (normalized: string) => normalized.replace(/[।॥]+$/g, "").trim().replace(/\s+/g, " ");

// Reuse only the current spelling of each live entry. Catalogs can be dropped
// or reordered, and a corrected entry invalidates only its own normalized text.
const terms = new WeakMap<SutraEntry, {
  sourceText: string; sourceRoman: string; text: string; roman: string; compactRoman: string;
}>();

function searchTerms(entry: SutraEntry) {
  const cached = terms.get(entry);
  if (cached && cached.sourceText === entry.text && cached.sourceRoman === entry.roman) return cached;
  const text = phrase(normalizeSutraQuery(entry.text));
  const roman = phrase(normalizeSutraQuery(entry.roman));
  const next = { sourceText: entry.text, sourceRoman: entry.roman, text, roman, compactRoman: roman.replace(/\s/g, "") };
  terms.set(entry, next);
  return next;
}

// A single word already passed the substring check. Multi-word queries can
// also match across the Sanskrit and Roman spellings in any order.
function matchesWords(text: string, roman: string, words: string[]) {
  if (words.length < 2) return false;
  for (const word of words) if (!text.includes(word) && !roman.includes(word)) return false;
  return true;
}

export function searchSutras(entries: SutraEntry[], query: string): SutraEntry[] {
  const normalized = normalizeSutraQuery(query);
  const queryPhrase = phrase(normalized);
  if (!queryPhrase) return [];
  const compactQuery = queryPhrase.replace(/\s/g, "");
  const number = normalized.replace(/^https?:\/\/ashtadhyayi\.com\/sutraani\//, "").replace(/[\/।\s-]+/g, ".").replace(/\.$/, "");
  const words = normalized.split(/\s+/);
  // Preserve catalog order for ties. A late exact match must still outrank
  // earlier partial matches, but no rank needs more than one page of results.
  const ranked: SutraEntry[][] = [[], [], [], [], [], []];
  for (const entry of entries) {
    const { text, roman, compactRoman } = searchTerms(entry);
    const rank = entry.number === number ? 0
      : text === queryPhrase || compactRoman === compactQuery ? 1
      : entry.number.startsWith(number) ? 2
      : text.startsWith(queryPhrase) || roman.startsWith(queryPhrase) ? 3
      : text.includes(queryPhrase) || roman.includes(queryPhrase) ? 4
      : matchesWords(text, roman, words) ? 5 : -1;
    if (rank >= 0 && ranked[rank].length < resultLimit) ranked[rank].push(entry);
  }
  return ranked.flat().slice(0, resultLimit);
}

export function sutraFieldValue(entry: SutraEntry) {
  return {
    text: `${entry.text} ${entry.number.replace(/[0-9]/g, digit => String.fromCharCode(0x966 + Number(digit)))}`,
    href: `https://ashtadhyayi.com/sutraani/${entry.number.replace(/\./g, "/")}`,
  };
}
