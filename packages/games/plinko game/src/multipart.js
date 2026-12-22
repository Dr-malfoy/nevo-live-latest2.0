/**
 * Parse multipart/form-data Buffer into { fields, files }.
 * Preserves raw binary buffers for uploaded files.
 */
function parseMultipart(bodyBuffer, contentType) {
  if (!contentType || !contentType.includes('multipart/form-data')) {
    throw new Error('Expected multipart/form-data content-type.');
  }

  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new Error('Missing multipart boundary.');
  }

  const boundaryStr = `--${boundaryMatch[1] || boundaryMatch[2]}`;
  const boundaryBuf = Buffer.from(boundaryStr, 'latin1');
  const headerSep = Buffer.from('\r\n\r\n', 'latin1');

  const fields = {};
  const files = {};

  let offset = bodyBuffer.indexOf(boundaryBuf);
  if (offset === -1) {
    return { fields, files };
  }

  while (offset !== -1) {
    const partStart = offset + boundaryBuf.length;
    // Check closing boundary "--"
    if (bodyBuffer.slice(partStart, partStart + 2).toString('latin1') === '--') {
      break;
    }

    // Skip CRLF after boundary
    const contentStart = bodyBuffer[partStart] === 0x0d && bodyBuffer[partStart + 1] === 0x0a
      ? partStart + 2
      : partStart;

    const nextBoundary = bodyBuffer.indexOf(boundaryBuf, contentStart);
    if (nextBoundary === -1) {
      break;
    }

    // Strip trailing CRLF before next boundary
    let partEnd = nextBoundary;
    if (bodyBuffer[partEnd - 2] === 0x0d && bodyBuffer[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    }

    const headerEnd = bodyBuffer.indexOf(headerSep, contentStart);
    if (headerEnd !== -1 && headerEnd < partEnd) {
      const rawHeaders = bodyBuffer.slice(contentStart, headerEnd).toString('utf8');
      const payload = bodyBuffer.slice(headerEnd + 4, partEnd);

      const dispMatch = rawHeaders.match(/Content-Disposition:\s*form-data;([^\r\n]+)/i);
      if (dispMatch) {
        const disp = dispMatch[1];
        const nameMatch = disp.match(/\bname="([^"]+)"/i);
        const fileMatch = disp.match(/\bfilename="([^"]*)"/i);
        const typeMatch = rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);

        if (nameMatch) {
          const fieldName = nameMatch[1];
          if (fileMatch && fileMatch[1]) {
            files[fieldName] = {
              filename: fileMatch[1],
              contentType: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
              data: Buffer.from(payload)
            };
          } else if (!fileMatch) {
            fields[fieldName] = payload.toString('utf8');
          }
        }
      }
    }

    offset = nextBoundary;
  }

  return { fields, files };
}

module.exports = {
  parseMultipart
};
