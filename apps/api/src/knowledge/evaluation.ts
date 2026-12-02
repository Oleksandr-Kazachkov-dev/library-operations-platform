import { tokens } from './retrieval';

type EvaluationCase = {
  expected?: string;
  answer: string;
  grounded: boolean;
  citations: { quote: string }[];
};

export function evaluateKnowledge(cases: EvaluationCase[]) {
  const answerable = cases.filter(({ expected }) => expected !== undefined);
  const supported = answerable.filter(({ grounded }) => grounded);
  const cited = answerable.filter(({ citations }) => citations.some(({ quote }) => quote.trim().length > 0));
  const score = cases.reduce((total, item) => {
    if (!item.expected) return total + Number(!item.grounded && item.citations.length === 0);
    if (!item.grounded) return total;
    const expected = [...new Set(tokens(item.expected))];
    const actual = new Set(tokens(item.answer));
    return total + (expected.filter((token) => actual.has(token)).length / (expected.length || 1));
  }, 0);

  return {
    groundedRate: supported.length / (answerable.length || 1),
    citationCoverage: cited.length / (answerable.length || 1),
    answerScore: score / (cases.length || 1),
  };
}
