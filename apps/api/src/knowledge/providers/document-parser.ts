import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import type { DocumentFormat } from '../knowledge.types';

export async function extractText(format: DocumentFormat, buffer: Buffer) {
  switch (format) {
    case 'pdf': {
      if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('Invalid PDF.');
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      try { return (await parser.getText({ first: 80 })).text; }
      finally { await parser.destroy(); }
    }
    case 'docx':
      checkDocxArchive(buffer);
      return (await mammoth.extractRawText({ buffer })).value;
    case 'md':
    case 'txt':
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  }
}

// Reject oversized or encrypted ZIP members before handing the document to Mammoth.
function checkDocxArchive(buffer: Buffer) {
  const endSignature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const end = buffer.lastIndexOf(endSignature);
  if (end < 0 || end + 22 > buffer.length) throw new Error('Invalid DOCX archive.');
  const count = buffer.readUInt16LE(end + 10);
  let position = buffer.readUInt32LE(end + 16);
  let expanded = 0;
  if (count < 1 || count > 500) throw new Error('Invalid DOCX archive size.');
  for (let index = 0; index < count; index++) {
    if (position + 46 > end || buffer.readUInt32LE(position) !== 0x02014b50) throw new Error('Invalid DOCX directory.');
    if (buffer.readUInt16LE(position + 8) & 1) throw new Error('Encrypted DOCX is unsupported.');
    expanded += buffer.readUInt32LE(position + 24);
    if (expanded > 24 * 1024 * 1024) throw new Error('DOCX expands past the allowed size.');
    position += 46 + buffer.readUInt16LE(position + 28) + buffer.readUInt16LE(position + 30) + buffer.readUInt16LE(position + 32);
  }
}
