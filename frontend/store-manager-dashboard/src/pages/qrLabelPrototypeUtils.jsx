// Approved Variant A prototype utilities for Issue #85 (QR labels, 300-DPI A4 & Thermal PDF, bilingual AR/EN).
import styles from './QrPosLabelsPrototype.module.css';

export const PRODUCT_EN_NAMES = {
  'DA-331': { name: 'Hammered Copper Tray', category: 'Brassware', details: 'Hand-hammered red copper tray, 28 cm diameter' },
  'DA-412': { name: 'Engraved Copper Plate', category: 'Brassware', details: 'Damascene geometric engraving, 22 cm diameter' },
  'DA-318': { name: 'Ornate Copper Incense Burner', category: 'Brassware', details: 'Yellow copper, 18 cm height, hand-engraved motif' },
  'DA-518': { name: 'Handcrafted Mosaic Box', category: 'Inlaid Wood', details: 'Olive wood inlaid with mother-of-pearl mosaic' },
  'DA-604': { name: 'Hand-Blown Glass Vase', category: 'Blown Glass', details: 'Cobalt blue hand-blown glass vase with honey rim' },
  'DA-409': { name: 'Engraved Copper Tray', category: 'Brassware', details: 'Hand-engraved Damascene copper tray, 35 cm diameter' },
  'DA-312': { name: 'Hand-Blown Glass Vase', category: 'Blown Glass', details: 'Cobalt blue hand-blown glass vase with honey rim' },
  'DA-205': { name: 'Inlaid Backgammon Set', category: 'Inlaid Wood', details: 'Traditional Damascene mosaic backgammon board' },
};

export const SITE_EN = {
  'الميدان': 'Al-Midan',
  'باب توما': 'Bab Touma',
  'الأونلاين': 'Online Store',
  'المستودع': 'Central Warehouse',
};

export const SITE_AR = {
  'الميدان': 'الميدان',
  'باب توما': 'باب توما',
  'الأونلاين': 'المتجر الإلكتروني',
  'المستودع': 'المستودع المركزي',
};

export const ROLE_LABELS = {
  ar: { branch: 'مدير الفرع', stores: 'مدير المتاجر', online: 'مدير الأونلاين' },
  en: { branch: 'Branch Manager', stores: 'Stores Manager', online: 'Online Manager' },
};

export function displayName(card, lang = 'ar') {
  if (!card) return '';
  if (lang === 'en') {
    if (card.productNameEn) return card.productNameEn;
    if (card.nameEn) return card.nameEn;
    if (card.id && PRODUCT_EN_NAMES[card.id]?.name) return PRODUCT_EN_NAMES[card.id].name;
    if (card.productId && PRODUCT_EN_NAMES[card.productId]?.name) return PRODUCT_EN_NAMES[card.productId].name;
  }
  return card.name || card.productName || '';
}

export function displayDetails(card, lang = 'ar') {
  if (!card) return '';
  if (lang === 'en') {
    if (card.detailsEn) return card.detailsEn;
    if (card.id && PRODUCT_EN_NAMES[card.id]?.details) return PRODUCT_EN_NAMES[card.id].details;
    if (card.productId && PRODUCT_EN_NAMES[card.productId]?.details) return PRODUCT_EN_NAMES[card.productId].details;
  }
  return card.details || '';
}

export function displayCategory(card, lang = 'ar') {
  if (!card) return '';
  if (lang === 'en') {
    if (card.id && PRODUCT_EN_NAMES[card.id]?.category) return PRODUCT_EN_NAMES[card.id].category;
    if (card.family === 'mosaic-box') return 'Inlaid Wood';
    if (card.family === 'glass-vase') return 'Blown Glass';
    return 'Brassware';
  }
  if (card.family === 'mosaic-box') return 'خشب مطعّم';
  if (card.family === 'glass-vase') return 'زجاج منفوخ';
  return 'نحاسيات';
}

export function displaySite(site, lang = 'ar') {
  if (!site) return '';
  return lang === 'en' ? (SITE_EN[site] || site) : (SITE_AR[site] || site);
}

export function displayCount(n) {
  return String(n ?? 0);
}

export function displayMoney(amount, lang = 'ar') {
  const num = Number(amount || 0);
  const formatted = num.toLocaleString('en-US');
  return lang === 'en' ? `$${formatted}` : `${formatted} $`;
}

export function pluralRequests(count, lang = 'ar') {
  const n = Number(count || 0);
  if (lang === 'en') return n === 1 ? '1 request' : `${n} requests`;
  if (n === 1) return 'طلب واحد';
  if (n === 2) return 'طلبان';
  if (n >= 3 && n <= 10) return `${n} طلبات`;
  return `${n} طلباً`;
}

export function pluralItems(count, lang = 'ar') {
  const n = Number(count || 0);
  if (lang === 'en') return n === 1 ? '1 item' : `${n} items`;
  if (n === 1) return 'بند واحد';
  if (n === 2) return 'بندان';
  if (n >= 3 && n <= 10) return `${n} بنود`;
  return `${n} بنداً`;
}

export function pluralProducts(count, lang = 'ar') {
  const n = Number(count || 0);
  if (lang === 'en') return n === 1 ? '1 product' : `${n} products`;
  if (n === 1) return 'صنف واحد';
  if (n === 2) return 'صنفان';
  if (n >= 3 && n <= 10) return `${n} أصناف`;
  return `${n} صنفاً`;
}

export function qrCodeFor(productId) {
  return `QR-${productId || 'DA-NEW'}`;
}

// Deterministic 21x21 QR-like geometric matrix (3 finder patterns + timing + hash data modules)
export function buildQrMatrix(text) {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[rr][cc] = inOuter && (onBorder || inCenter);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  let seed = 2166136261;
  const str = String(text || 'DA-518');
  for (let i = 0; i < str.length; i += 1) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (reserved[r][c]) continue;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grid[r][c] = ((seed >>> 24) & 1) === 1;
    }
  }
  return grid;
}

export function QrCodeSvg({ value, size = 84, label }) {
  const matrix = buildQrMatrix(value);
  const dim = matrix.length;
  const rects = [];
  for (let r = 0; r < dim; r += 1) {
    for (let c = 0; c < dim; c += 1) {
      if (matrix[r][c]) {
        rects.push(<rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#1A1F3A" />);
      }
    }
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${dim + 2} ${dim + 2}`}
      role="img"
      aria-label={label || `QR ${value}`}
      className={styles.qrSvg}
    >
      <rect width={dim + 2} height={dim + 2} fill="#FFFFFF" rx="1.2" />
      {rects}
    </svg>
  );
}

// Build a valid single-page or multi-page PDF 1.4 binary from JPEG data URLs (renders Arabic cleanly via Canvas)
function buildPdfFromJpegPages(jpegDataUrls, pageWidthPt = 595, pageHeightPt = 842) {
  const encoder = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const offsets = [0];

  const pushStr = (s) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushBytes = (b) => {
    chunks.push(b);
    offset += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageCount = jpegDataUrls.length;
  // Obj 1: Catalog, Obj 2: Pages
  // For each page i (0..pageCount-1):
  //   pageObj = 3 + i*3
  //   contentObj = 4 + i*3
  //   imgObj = 5 + i*3
  const pageIds = Array.from({ length: pageCount }, (_, i) => 3 + i * 3);

  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = offset;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`);

  jpegDataUrls.forEach((dataUrl, i) => {
    const base64 = dataUrl.split(',')[1];
    const binStr = atob(base64);
    const imgBytes = new Uint8Array(binStr.length);
    for (let j = 0; j < binStr.length; j += 1) imgBytes[j] = binStr.charCodeAt(j);

    // Extract pixel width/height from JPEG SOF0/SOF2 marker (fallback to 1240x1754)
    let imgW = 1240;
    let imgH = 1754;
    for (let p = 2; p < imgBytes.length - 9; p += 1) {
      if (imgBytes[p] === 0xff && (imgBytes[p + 1] === 0xc0 || imgBytes[p + 1] === 0xc2)) {
        imgH = (imgBytes[p + 5] << 8) | imgBytes[p + 6];
        imgW = (imgBytes[p + 7] << 8) | imgBytes[p + 8];
        break;
      }
    }

    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imgObj = 5 + i * 3;
    const contentStream = `q\n${pageWidthPt} 0 0 ${pageHeightPt} 0 0 cm\n/Im0 Do\nQ\n`;

    offsets[pageObj] = offset;
    pushStr(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt} ${pageHeightPt}] /Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`,
    );

    offsets[contentObj] = offset;
    pushStr(`${contentObj} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

    offsets[imgObj] = offset;
    pushStr(
      `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`,
    );
    pushBytes(imgBytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefOffset = offset;
  const totalObjs = 2 + pageCount * 3;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjs; id += 1) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  return new Blob(chunks, { type: 'application/pdf' });
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  // Truncate last line with ellipsis only if still wider than maxWidth
  const lastIdx = lines.length - 1;
  if (lastIdx >= 0 && ctx.measureText(lines[lastIdx]).width > maxWidth) {
    let trimmed = lines[lastIdx];
    while (trimmed.length > 2 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[lastIdx] = `${trimmed}…`;
  }
  return lines.slice(0, maxLines);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderLabelPages({ items, format = 'a4', lang = 'ar' }) {
  const stickers = [];
  for (const item of items) {
    const qty = Math.max(0, Number(item.qty) || 0);
    for (let i = 0; i < qty; i += 1) stickers.push(item.card);
  }
  if (!stickers.length) return { pages: [], count: 0, pageWidthPt: 595, pageHeightPt: 842 };

  const isEn = lang === 'en';
  const isThermal = format === 'thermal';
  // High-DPI crisp rendering (300 DPI equivalent)
  const cols = isThermal ? 1 : 3;
  const rows = isThermal ? 1 : 7;
  const perPage = cols * rows;
  const canvasW = isThermal ? 1000 : 2480;
  const canvasH = isThermal ? 600 : 3508;
  const pageWidthPt = isThermal ? 142 : 595; // 50x30mm or A4
  const pageHeightPt = isThermal ? 85 : 842;

  const pages = [];
  for (let start = 0; start < stickers.length; start += perPage) {
    const slice = stickers.slice(start, start + perPage);
    const pageNum = Math.floor(start / perPage) + 1;
    const totalPages = Math.ceil(stickers.length / perPage);

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    ctx.direction = isEn ? 'ltr' : 'rtl';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    if (!isThermal) {
      const marginX = 96;
      ctx.fillStyle = '#1A1F3A';
      ctx.font = '700 44px Tajawal, "Noto Sans Arabic", sans-serif';
      ctx.textAlign = isEn ? 'left' : 'right';
      ctx.fillText(
        isEn ? 'Damascene Art — QR Product Labels' : 'الفن الدمشقي — ورقة ملصقات المنتجات (QR)',
        isEn ? marginX : canvasW - marginX,
        118,
      );

      ctx.fillStyle = '#6E6660';
      ctx.font = '600 30px Tajawal, "Noto Sans Arabic", sans-serif';
      ctx.textAlign = isEn ? 'right' : 'left';
      ctx.fillText(
        isEn
          ? `${stickers.length} ${stickers.length === 1 ? 'label' : 'labels'} · A4 (3×7) · Page ${pageNum}/${totalPages}`
          : `${stickers.length} ملصقات · مقاس A4 · صفحة ${pageNum} من ${totalPages}`,
        isEn ? canvasW - marginX : marginX,
        118,
      );

      ctx.strokeStyle = '#C8A45A';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(marginX, 152);
      ctx.lineTo(canvasW - marginX, 152);
      ctx.stroke();
    }

    const padX = isThermal ? 20 : 96;
    const padTop = isThermal ? 20 : 196;
    const padBottom = isThermal ? 20 : 96;
    const gapX = isThermal ? 0 : 36;
    const gapY = isThermal ? 0 : 34;
    const cellW = (canvasW - padX * 2 - gapX * (cols - 1)) / cols;
    const cellH = (canvasH - padTop - padBottom - gapY * (rows - 1)) / rows;

    slice.forEach((card, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const visualCol = !isThermal && !isEn ? (cols - 1 - col) : col;
      const x = padX + visualCol * (cellW + gapX);
      const y = padTop + row * (cellH + gapY);
      const qrCode = qrCodeFor(card.id);
      const matrix = buildQrMatrix(qrCode);

      // Approved Clean Minimal Label (No gold top bar, Damascene Art brand mark, Navy Price Pill)
      ctx.save();
      drawRoundedRect(ctx, x, y, cellW, cellH, isThermal ? 22 : 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = isThermal ? '#1A1F3A' : '#C5B8A5';
      ctx.lineWidth = isThermal ? 4 : 2.5;
      if (!isThermal) ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      const innerPad = isThermal ? 36 : 26;
      const qrSize = isThermal ? 370 : Math.min(cellH - 96, 256);
      const qrBoxPad = isThermal ? 16 : 12;
      const qrAreaW = qrSize + qrBoxPad * 2;
      const qrAreaX = isEn ? x + cellW - innerPad - qrAreaW : x + innerPad;
      const qrAreaY = y + (isThermal ? 40 : 28);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(qrAreaX, qrAreaY, qrAreaW, qrAreaW);
      ctx.strokeStyle = '#E5DDD0';
      ctx.lineWidth = 2;
      ctx.strokeRect(qrAreaX, qrAreaY, qrAreaW, qrAreaW);

      const mod = qrSize / matrix.length;
      ctx.fillStyle = '#000000';
      for (let r = 0; r < matrix.length; r += 1) {
        for (let c = 0; c < matrix.length; c += 1) {
          if (matrix[r][c]) {
            ctx.fillRect(
              Math.floor(qrAreaX + qrBoxPad + c * mod),
              Math.floor(qrAreaY + qrBoxPad + r * mod),
              Math.ceil(mod),
              Math.ceil(mod),
            );
          }
        }
      }

      ctx.save();
      ctx.direction = 'ltr';
      ctx.fillStyle = '#3D3830';
      ctx.font = isThermal ? '700 28px ui-monospace, Menlo, monospace' : '700 22px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(qrCode, qrAreaX + qrAreaW / 2, qrAreaY + qrAreaW + (isThermal ? 38 : 30));
      ctx.restore();

      const gapBetween = isThermal ? 34 : 24;
      const maxTextW = cellW - innerPad * 2 - qrAreaW - gapBetween;
      const textAnchorX = isEn ? x + innerPad : x + cellW - innerPad;
      ctx.textAlign = isEn ? 'left' : 'right';

      ctx.save();
      ctx.direction = 'ltr';
      ctx.fillStyle = '#A07830';
      ctx.font = isThermal ? '700 28px Tajawal, system-ui, sans-serif' : '700 22px Tajawal, system-ui, sans-serif';
      ctx.textAlign = isEn ? 'left' : 'right';
      ctx.fillText('Damascene Art', textAnchorX, y + (isThermal ? 76 : 58));
      ctx.restore();

      ctx.fillStyle = '#1A1F3A';
      ctx.font = isThermal ? '800 44px Tajawal, "Noto Sans Arabic", sans-serif' : '800 32px Tajawal, "Noto Sans Arabic", sans-serif';
      const titleLines = wrapCanvasText(ctx, displayName(card, lang), maxTextW, 2);
      const lineHeight = isThermal ? 56 : 42;
      const titleStartY = y + (isThermal ? 148 : 114);
      titleLines.forEach((line, lIdx) => {
        ctx.fillText(line, textAnchorX, titleStartY + lIdx * lineHeight);
      });

      ctx.fillStyle = '#6E6660';
      ctx.font = isThermal ? '600 26px Tajawal, "Noto Sans Arabic", sans-serif' : '600 21px Tajawal, "Noto Sans Arabic", sans-serif';
      ctx.fillText(
        displayCategory(card, lang),
        textAnchorX,
        titleStartY + titleLines.length * lineHeight + (isThermal ? 12 : 8),
      );

      const priceText = displayMoney(card.price, lang);
      ctx.font = isThermal ? '800 50px Tajawal, "Noto Sans Arabic", sans-serif' : '800 36px Tajawal, "Noto Sans Arabic", sans-serif';
      const priceW = Math.min(maxTextW, ctx.measureText(priceText).width + (isThermal ? 56 : 44));
      const priceH = isThermal ? 86 : 64;
      const priceX = isEn ? textAnchorX : textAnchorX - priceW;
      const priceY = y + cellH - innerPad - priceH;

      drawRoundedRect(ctx, priceX, priceY, priceW, priceH, isThermal ? 16 : 12);
      ctx.fillStyle = '#1A1F3A';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(priceText, priceX + priceW / 2, priceY + (isThermal ? 60 : 45));
    });

    pages.push(canvas.toDataURL('image/jpeg', 0.98));
  }

  return { pages, count: stickers.length, pageWidthPt, pageHeightPt };
}

export function downloadLabelsPdf({ items, format = 'a4', lang = 'ar' }) {
  const { pages, count, pageWidthPt, pageHeightPt } = renderLabelPages({ items, format, lang });
  if (!count) return { count: 0, pages: 0 };

  const blob = buildPdfFromJpegPages(pages, pageWidthPt, pageHeightPt);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `damascene-qr-labels-${format}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { count, pages: pages.length };
}

export function printLabelsSheet({ items, format = 'a4', lang = 'ar' }) {
  const { pages, count } = renderLabelPages({ items, format, lang });
  if (!count) return;
  const win = window.open('', '_blank', 'width=920,height=720');
  if (!win) {
    window.print();
    return;
  }
  const pageSizeCss = format === 'thermal' ? '50mm 30mm' : 'A4 portrait';
  const imgs = pages
    .map((src) => `<div class="sheet-page"><img src="${src}" alt="QR Labels" /></div>`)
    .join('');
  win.document.write(`<!doctype html><html><head><title>Damascene Art — QR Labels</title><style>
    @page { size: ${pageSizeCss}; margin: 0; }
    body { margin: 0; background: #fff; }
    .sheet-page { page-break-after: always; display: flex; justify-content: center; align-items: center; }
    .sheet-page:last-child { page-break-after: auto; }
    img { width: 100%; height: auto; display: block; }
  </style></head><body>${imgs}<script>window.onload = () => { window.print(); };</script></body></html>`);
  win.document.close();
}
