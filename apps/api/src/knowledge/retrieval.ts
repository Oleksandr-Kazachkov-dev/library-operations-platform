const stopWords = new Set(('the a an is of in or and are was be on to for at from it with by as how what when which where who about can i does do you my ' +
  'і й та а в у на є це з зі із до за від для або як що коли де чи можна який яка яке').split(' '));
const translations: Record<string, string> = {
  години: 'hours', графік: 'schedule', підтримка: 'support', бібліотека: 'library',
  повернення: 'return', книги: 'books', бронювання: 'reservation', оплата: 'payment',
};

export function tokens(text: string) {
  return (text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((term) => term.length > 1 && !stopWords.has(term));
}

export function queryVariants(question: string) {
  const words = [...new Set(tokens(question))];
  const expanded = words.map((term) => translations[term] ?? term);
  return [...new Set([question, words.join(' '), expanded.join(' ')].filter(Boolean))].slice(0, 3);
}

export function splitDocument(text: string) {
  const clean = text.replace(/\r\n/g, '\n').replace(/\0/g, '').trim();
  const result: { ordinal: number; text: string; parentText: string }[] = [];
  for (let parentStart = 0; parentStart < clean.length; parentStart += 3600) {
    const parentText = clean.slice(parentStart, parentStart + 4000);
    for (let childStart = 0; childStart < parentText.length; childStart += 1050) {
      const excerpt = parentText.slice(childStart, childStart + 1200).trim();
      if (excerpt) result.push({ ordinal: result.length, text: excerpt, parentText });
      if (childStart + 1200 >= parentText.length) break;
    }
    if (parentStart + 4000 >= clean.length) break;
  }
  return result;
}

export function bm25(question: string, rows: { id: string; text: string }[], limit = 12) {
  const terms = [...new Set(tokens(question))];
  if (!terms.length || !rows.length) return [];
  const corpus = rows.map((row) => ({ id: row.id, words: tokens(row.text) }));
  const average = corpus.reduce((sum, row) => sum + row.words.length, 0) / rows.length || 1;
  const frequency = new Map(terms.map((term) => [term, corpus.filter((row) => row.words.includes(term)).length]));

  return corpus.map((row) => {
    const counts = new Map<string, number>();
    for (const word of row.words) counts.set(word, (counts.get(word) ?? 0) + 1);
    const score = terms.reduce((sum, term) => {
      const count = counts.get(term) ?? 0;
      const docs = frequency.get(term)!;
      const idf = Math.log(1 + (rows.length - docs + 0.5) / (docs + 0.5));
      return sum + idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * row.words.length / average));
    }, 0);
    return { id: row.id, score };
  }).filter((row) => row.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((row) => row.id);
}

export function reciprocalRankFusion(rankings: string[][], limit = 6) {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    [...new Set(ranking)].forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + rank + 1)));
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}

export function keywords(text: string) {
  const counts = new Map<string, number>();
  for (const word of tokens(text)) {
    if (word.length >= 4) counts.set(word, 1 + (counts.get(word) ?? 0));
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word]) => word);
}
