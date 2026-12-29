/** A one-page PDF holding a JPEG at 72 dpi-independent size, without a PDF library. */
export function jpegToPdf(jpeg: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const encode = (text: string) => new TextEncoder().encode(text);
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    length += chunk.length;
  };
  const object = (dictionary: string, stream?: Uint8Array) => {
    offsets.push(length);
    push(encode(`${offsets.length} 0 obj\n${dictionary}\n`));
    if (stream) {
      push(encode("stream\n"));
      push(stream);
      push(encode("\nendstream\n"));
    }
    push(encode("endobj\n"));
  };

  // Page is A4 wide; height keeps the picture's shape.
  const pageWidth = 595;
  const pageHeight = Math.round((pageWidth * height) / width);
  const draw = encode(`q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q`);

  push(encode("%PDF-1.4\n"));
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  object(
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
    jpeg,
  );
  object(`<< /Length ${draw.length} >>`, draw);

  const xref = length;
  push(encode(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`));
  push(encode(offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")));
  push(encode(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));

  const file = new Uint8Array(length);
  chunks.reduce((at, chunk) => (file.set(chunk, at), at + chunk.length), 0);
  return file;
}
