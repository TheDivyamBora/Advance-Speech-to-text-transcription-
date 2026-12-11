// Client-side export helpers for .txt and .pdf downloads

function sanitizeFileName(name) {
  const cleaned = (name || 'vaaklipi-transcript')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, '-');
  return cleaned || 'vaaklipi-transcript';
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadTextFile(title, content) {
  const safeName = sanitizeFileName(title);
  const header = title ? `${title}\n${'='.repeat(Math.min(title.length, 60))}\n\n` : '';
  const blob = new Blob([header + content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${safeName}.txt`);
}

function formatSrtTime(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')},000`;
}

function parseTimestampedSegments(rawText) {
  const lines = (rawText || '').split(/\r?\n/);
  const parsed = [];

  for (const line of lines) {
    const match = line.match(/^\[(\d{2}):(\d{2})(?:\s*-\s*(\d{2}):(\d{2}))?\]\s*(.+)$/);
    if (!match) continue;
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = match[3] !== undefined ? Number(match[3]) * 60 + Number(match[4]) : start + 5;
    parsed.push({ start, end: Math.max(start + 1, end), text: match[5].trim() });
  }

  return parsed;
}

function downloadSrtFile(title, segments, rawText) {
  const safeName = sanitizeFileName(title);
  let cues = Array.isArray(segments) && segments.length > 0
    ? segments
    : parseTimestampedSegments(rawText);

  if (!cues.length && rawText && rawText.trim()) {
    const sentences = rawText.trim().split(/(?<=[.!?])\s+|\r?\n/).filter(Boolean);
    cues = sentences.map((sentence, idx) => ({
      start: idx * 5,
      end: idx * 5 + 5,
      text: sentence.trim(),
    }));
  }

  const srtContent = cues
    .map((cue, i) => {
      const startStr = formatSrtTime(cue.start);
      const endStr = formatSrtTime(Math.max(cue.start + 1, cue.end));
      return `${i + 1}\n${startStr} --> ${endStr}\n${cue.text}\n`;
    })
    .join('\n');

  const blob = new Blob([srtContent], { type: 'application/x-subrip;charset=utf-8' });
  triggerDownload(blob, `${safeName}.srt`);
}

// Wrap text to fit inside maxWidth on a Canvas 2D context, preserving newlines
function wrapCanvasLines(ctx, text, maxWidth) {
  const paragraphs = text.split(/\r?\n/);
  const lines = [];

  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        // Break very long single tokens if wider than the page
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              lines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Assemble a valid multi-page PDF 1.4 document from JPEG page images
function buildPdfFromJpegPages(pages, imgWidth, imgHeight) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0]; // object 0 is always free
  let byteLength = 0;

  function pushBytes(uint8) {
    chunks.push(uint8);
    byteLength += uint8.length;
  }

  function pushText(str) {
    pushBytes(encoder.encode(str));
  }

  function startObject(objNum) {
    offsets[objNum] = byteLength;
    pushText(`${objNum} 0 obj\n`);
  }

  function endObject() {
    pushText('\nendobj\n');
  }

  pushText('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // Object 1: Catalog, Object 2: Pages
  startObject(1);
  pushText('<< /Type /Catalog /Pages 2 0 R >>');
  endObject();

  const pageRefs = [];
  for (let i = 0; i < pages.length; i += 1) {
    const pageObjId = 3 + i * 3;
    pageRefs.push(`${pageObjId} 0 R`);
  }

  startObject(2);
  pushText(`<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pages.length} >>`);
  endObject();

  for (let i = 0; i < pages.length; i += 1) {
    const pageObjId = 3 + i * 3;
    const contentObjId = pageObjId + 1;
    const imageObjId = pageObjId + 2;
    const jpegBytes = pages[i];

    // Page object (A4 in PDF points: 595 x 842)
    startObject(pageObjId);
    pushText(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> ` +
      `/Contents ${contentObjId} 0 R >>`
    );
    endObject();

    // Content stream draws the rendered page image across the A4 page
    const drawStream = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
    startObject(contentObjId);
    pushText(`<< /Length ${drawStream.length} >>\nstream\n${drawStream}\nendstream`);
    endObject();

    // JPEG image XObject
    startObject(imageObjId);
    pushText(
      `<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushText('\nendstream');
    endObject();
  }

  const xrefOffset = byteLength;
  const totalObjects = 2 + pages.length * 3;
  pushText(`xref\n0 ${totalObjects + 1}\n`);
  pushText('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id += 1) {
    pushText(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }

  pushText(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF`
  );

  return new Blob(chunks, { type: 'application/pdf' });
}

function downloadPdfFile(title, content, metaLine) {
  const safeName = sanitizeFileName(title);
  const displayTitle = (title || 'VaakLipi Transcript').trim();

  // A4 at ~150 DPI for crisp text in any language (including Hindi/Devanagari)
  const pageWidth = 1240;
  const pageHeight = 1754;
  const marginX = 96;
  const marginTop = 104;
  const marginBottom = 96;
  const contentWidth = pageWidth - marginX * 2;
  const lineHeight = 42;

  const canvas = document.createElement('canvas');
  canvas.width = pageWidth;
  canvas.height = pageHeight;
  const ctx = canvas.getContext('2d');

  ctx.font = '27px "DM Sans", "Segoe UI", Arial, sans-serif';
  const wrappedLines = wrapCanvasLines(ctx, content, contentWidth);

  const pages = [];
  let lineIndex = 0;
  let pageNumber = 1;

  while (lineIndex < wrappedLines.length || pageNumber === 1) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageWidth, pageHeight);

    let y = marginTop;

    if (pageNumber === 1) {
      ctx.fillStyle = '#0f766e';
      ctx.font = '600 22px "DM Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillText('VAAKLIPI TRANSCRIPT', marginX, y);
      y += 48;

      ctx.fillStyle = '#181b1c';
      ctx.font = '700 38px "Sora", "Segoe UI", Arial, sans-serif';
      const titleLines = wrapCanvasLines(ctx, displayTitle, contentWidth);
      for (const tLine of titleLines) {
        ctx.fillText(tLine, marginX, y);
        y += 48;
      }

      if (metaLine) {
        ctx.fillStyle = '#586064';
        ctx.font = '22px "DM Sans", "Segoe UI", Arial, sans-serif';
        ctx.fillText(metaLine, marginX, y);
        y += 32;
      }

      ctx.strokeStyle = '#e4e1d8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(marginX, y);
      ctx.lineTo(pageWidth - marginX, y);
      ctx.stroke();
      y += 52;
    }

    ctx.fillStyle = '#181b1c';
    ctx.font = '27px "DM Sans", "Segoe UI", Arial, sans-serif';

    while (lineIndex < wrappedLines.length && y <= pageHeight - marginBottom - 36) {
      const line = wrappedLines[lineIndex];
      if (line) {
        ctx.fillText(line, marginX, y);
      }
      y += lineHeight;
      lineIndex += 1;
    }

    // Page footer
    ctx.fillStyle = '#7b8488';
    ctx.font = '20px "DM Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Page ${pageNumber}`, pageWidth - marginX - 75, pageHeight - 48);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const base64 = dataUrl.split(',')[1];
    pages.push(base64ToBytes(base64));
    pageNumber += 1;
  }

  const pdfBlob = buildPdfFromJpegPages(pages, pageWidth, pageHeight);
  triggerDownload(pdfBlob, `${safeName}.pdf`);
}
