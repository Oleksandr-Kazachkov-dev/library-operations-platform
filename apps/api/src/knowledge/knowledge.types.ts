export type DocumentFormat = 'pdf' | 'docx' | 'md' | 'txt';
export type Upload = { originalname: string; buffer: Buffer };
export type Evidence = { id: string; documentId: string; name: string; text: string; parentText: string; ordinal: number };
export type Citation = { id: string; documentId: string; name: string; chunk: number; quote: string };
export type Answer = { answer: string; citations: Citation[]; related: string[]; grounded: boolean };
export const unknownAnswer = 'I could not find a supported answer in your documents.';
