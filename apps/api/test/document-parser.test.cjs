const assert = require('node:assert/strict');
const JSZip = require('jszip');
const { test } = require('node:test');
const { extractText } = require('../dist/knowledge/providers/document-parser.js');

function pdf(text) {
  const stream = 'BT /F1 14 Tf 50 700 Td (' + text + ') Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let output = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((value, index) => {
    offsets.push(Buffer.byteLength(output));
    output += (index + 1) + ' 0 obj\n' + value + '\nendobj\n';
  });
  const start = Buffer.byteLength(output);
  output += 'xref\n0 6\n0000000000 65535 f \n';
  for (const offset of offsets) output += String(offset).padStart(10, '0') + ' 00000 n \n';
  output += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
  return Buffer.from(output);
}

test('document parser reads PDF, UTF-8 Markdown and TXT and rejects invalid archives', async () => {
  assert.match(await extractText('pdf', pdf('Library desk hours')), /Library desk hours/);
  assert.equal(await extractText('md', Buffer.from('# Години роботи')), '# Години роботи');
  assert.equal(await extractText('txt', Buffer.from('Plain text')), 'Plain text');
  await assert.rejects(extractText('pdf', Buffer.from('Not a PDF')), /Invalid PDF/);
  await assert.rejects(extractText('docx', Buffer.from('Invalid archive')), /Invalid DOCX/);
});

test('document parser reads a minimal DOCX file', async () => {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Library return policy</w:t></w:r></w:p></w:body></w:document>');
  assert.match(await extractText('docx', await zip.generateAsync({ type: 'nodebuffer' })), /Library return policy/);
});
