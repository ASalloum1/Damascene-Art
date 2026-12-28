import PrintLogo from './brand/PrintLogo.jsx';
import { countWords } from './countWords.mjs';
import { PAPER_COLORS } from './paperColors.mjs';
import { formatCurrency } from './staffCurrency.mjs';
import { STORE_NAME } from './storeBrand.mjs';
// R-QR fc183b12, renderLabelPages. Scale the design coordinates to PDF points
// before drawing text and real QR images. Paper colors stay fixed across UI themes.
import { pdfTextStyle } from './textDirection.js';
import { labelName, MAX_LABEL_COPIES } from './useLabelQueue.js';

const A4_PAGE = { width: 595.28, height: 841.89 };
const THERMAL_PAGE = { width: 141.73, height: 85.04 };
const FONT = 'IBM Plex Sans Arabic';
const NAME_FONT = { fontFamily: FONT, fontWeight: 600 };
const NAME_LINES = 3;
// The name on a thermal label, about 8 pt down to 6.8 (owner, 2026-12-27). The last size is the one it always had.
const NAME_SIZES = [56, 54, 52, 50, 48];
const PAPER = 'rgb(255, 255, 255)';
// The staff panels' colours on an office printer's A4 sheet. A thermal roll prints black or nothing: a colour comes out
// as grey dots, so its labels are black only.
const A4_INK = {
  name: PAPER_COLORS['--color-text-primary'],
  soft: PAPER_COLORS['--color-text-secondary'],
  brand: PAPER_COLORS['--color-gold-dark'],
  badge: PAPER_COLORS['--color-navy'],
  onBadge: PAPER_COLORS['--color-text-on-navy'],
  edge: PAPER_COLORS['--color-line-strong'],
};
const BLACK = 'rgb(0, 0, 0)';
const THERMAL_INK = { name: BLACK, brand: BLACK, badge: BLACK, onBadge: PAPER, edge: BLACK };

function renderLabelPages({ items, format = 'a4', lang = 'ar' }) {
  const stickers = [];
  for (const item of items) {
    const qty = Math.min(MAX_LABEL_COPIES, Math.max(1, Number(item.quantity) || 1));
    for (let i = 0; i < qty; i += 1) stickers.push(item);
  }

  const isEn = lang === 'en';
  const isThermal = format === 'thermal';
  const cols = isThermal ? 1 : 3;
  const rows = isThermal ? 1 : 7;
  const perPage = cols * rows;
  const canvasW = isThermal ? 1000 : 2480;
  const canvasH = isThermal ? 600 : 3508;
  const padX = isThermal ? 20 : 96;
  const padTop = isThermal ? 20 : 196;
  const padBottom = isThermal ? 20 : 96;
  const gapX = isThermal ? 0 : 36;
  const gapY = isThermal ? 0 : 34;
  const cellW = (canvasW - padX * 2 - gapX * (cols - 1)) / cols;
  const cellH = (canvasH - padTop - padBottom - gapY * (rows - 1)) / rows;
  const size = isThermal ? THERMAL_PAGE : A4_PAGE;
  const scaleX = size.width / canvasW;
  const scaleY = size.height / canvasH;
  const pages = [];
  for (let start = 0; start < stickers.length; start += perPage) {
    const slice = stickers.slice(start, start + perPage);
    pages.push(slice.map((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const visualCol = !isThermal && !isEn ? (cols - 1 - col) : col;
      const x = padX + visualCol * (cellW + gapX);
      const y = padTop + row * (cellH + gapY);
      return { item, x: x * scaleX, y: y * scaleY, width: cellW * scaleX, height: cellH * scaleY };
    }));
  }
  return { pages, count: stickers.length, isThermal, size, scaleX, scaleY };
}

/**
 * The largest size whose lines hold the name, and the name broken into those lines. A name that is too long for the
 * smallest size comes back whole, and the label cuts it at its last line.
 *
 * @param {number} room — the width of a line, in the units of the sizes
 * @param {(text: string) => number} widthOf — the printed width of a text at size 1
 */
function fitName(name, room, widthOf) {
  for (const fontSize of NAME_SIZES) {
    const fits = (text) => widthOf(text) * fontSize <= room;
    const lines = [];
    for (const word of name.split(/\s+/)) {
      const longer = `${lines.at(-1)} ${word}`;
      if (lines.length && fits(longer)) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    if (lines.length <= NAME_LINES && lines.every(fits)) return { fontSize, lines };
  }
  return { fontSize: NAME_SIZES.at(-1), lines: [name] };
}

// Each app supplies its own lazy renderer and registers its bundled fonts. Wait for the document's `loadFonts` before
// printing thermal labels: their names are measured with the font that prints them.
export function createQrLabelsDocument(props) {
  const { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View } = props;
  const nameWidth = (text) => {
    const { data } = Font.getFont(NAME_FONT);
    return data.layout(text).advanceWidth / data.unitsPerEm;
  };
  // Non-wrapping pages skip react-pdf's pagination pass (`paginate` in
  // @react-pdf/layout 4.6.1 returns a `wrap={false}` page as it is). Absolute labels
  // contribute no flow height, so give Yoga a minimum for each paper size.
  const page = { position: 'relative', overflow: 'hidden', backgroundColor: PAPER, fontFamily: FONT };
  const styles = StyleSheet.create({
    a4Page: { ...page, width: A4_PAGE.width, minHeight: A4_PAGE.height },
    thermalPage: { ...page, width: THERMAL_PAGE.width, minHeight: THERMAL_PAGE.height },
    a4Header: { position: 'absolute', display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    a4Name: { display: 'flex', alignItems: 'center', gap: 6 },
    a4Heading: { color: A4_INK.name, fontSize: 12, fontWeight: 600, lineHeight: 1.3 },
    a4Detail: { color: A4_INK.soft, fontSize: 8, fontWeight: 500, lineHeight: 1.3 },
    a4Rule: { position: 'absolute', height: 0.75, backgroundColor: A4_INK.badge },
    label: { position: 'absolute', overflow: 'hidden', backgroundColor: PAPER },
    qrImage: { position: 'absolute', objectFit: 'contain' },
    qrCode: { position: 'absolute', fontWeight: 600, textAlign: 'center', lineHeight: 1.2 },
    brand: { position: 'absolute', display: 'flex', alignItems: 'center' },
    brandName: { fontWeight: 600, lineHeight: 1.2 },
    labelText: { position: 'absolute', display: 'flex', flexDirection: 'column' },
    productName: { fontWeight: 600, lineHeight: 1.3 },
    category: { fontWeight: 500, lineHeight: 1.3 },
    priceBadge: { position: 'absolute', display: 'flex', alignItems: 'center', justifyContent: 'center' },
    priceText: { fontWeight: 600, textAlign: 'center', lineHeight: 1.2 },
  });

  function formatPrice(price) {
    return formatCurrency(Number(price || 0));
  }

  function A4Header({ labelCount, pageNumber, pageCount, language, scaleX, scaleY }) {
    const isEnglish = language === 'en';
    const direction = isEnglish ? 'ltr' : 'rtl';
    const row = isEnglish ? 'row' : 'row-reverse';
    const marginX = 96 * scaleX;
    const title = isEnglish ? 'Product labels' : 'ملصقات المنتجات';
    const metadata = isEnglish
      ? `${countWords('label', labelCount, 'en')} · A4 · Page ${pageNumber} of ${pageCount}`
      : `${countWords('label', labelCount)} · مقاس A4 · صفحة ${pageNumber} من ${pageCount}`;

    return (
      <>
        <View style={{ ...styles.a4Header, left: marginX, right: marginX, top: 60 * scaleY, height: 88 * scaleY, flexDirection: row }}>
          <View style={{ ...styles.a4Name, width: '60%', flexDirection: row }}>
            <PrintLogo Svg={Svg} Path={Path} style={{ width: 88 * scaleX, height: 88 * scaleX }} />
            <Text style={styles.a4Heading}>{STORE_NAME}</Text>
            <Text style={{ ...styles.a4Detail, width: 120, direction, textAlign: isEnglish ? 'left' : 'right' }}>{title}</Text>
          </View>
          <Text style={{ ...styles.a4Detail, width: '40%', direction, textAlign: isEnglish ? 'right' : 'left', maxLines: 1 }}>{metadata}</Text>
        </View>
        <View style={{ ...styles.a4Rule, left: marginX, right: marginX, top: 164 * scaleY }} />
      </>
    );
  }

  function Label({ item, scaleX, scaleY, x, y, width, height, isThermal, language }) {
    const isEnglish = language === 'en';
    const textDirection = isEnglish ? 'ltr' : 'rtl';
    const ink = isThermal ? THERMAL_INK : A4_INK;
    const innerPad = (isThermal ? 36 : 28) * scaleX;
    // The image brings the empty border that a scanner needs, so it stands close to the label's edge, but not on its line.
    const qrInset = (isThermal ? 14 : 9) * scaleX;
    const qrSize = (isThermal ? 440 : 320) * scaleX;
    const qrLeft = isEnglish ? width - qrInset - qrSize : qrInset;
    const maxTextWidth = width - innerPad - qrInset - qrSize;
    const textLeft = isEnglish ? innerPad : qrInset + qrSize;
    const logoSize = (isThermal ? 76 : 50) * scaleX;
    const brandTop = (isThermal ? 48 : 36) * scaleY;
    const textTop = brandTop + logoSize + (isThermal ? 14 : 12) * scaleY;
    const priceFontSize = (isThermal ? 66 : 42) * scaleX;
    const pricePaddingX = (isThermal ? 28 : 22) * scaleX;
    const priceHeight = (isThermal ? 96 : 68) * scaleY;
    const name = labelName(item, isEnglish);
    const { fontSize: nameSize, lines: nameLines } = isThermal ? fitName(name, maxTextWidth / scaleX, nameWidth) : { fontSize: 34, lines: [name] };
    // Same rule as the name. A thermal label has no room to print it large enough to read.
    const category = isThermal ? '' : (isEnglish && item.category_english_name)
      || item.categoryName || item.category?.name || (typeof item.category === 'string' ? item.category : '');
    const priceText = formatPrice(item.price);
    const priceWidth = Math.min(maxTextWidth, priceText.length * priceFontSize * 0.62 + pricePaddingX * 2);
    const qrCodeFontSize = Math.min((isThermal ? 40 : 26) * scaleX, qrSize / Math.max(String(item.qr_code).length * 0.62, 1));
    const codeHeight = qrCodeFontSize * 1.2;
    // This font's digits stand low in their line.
    const raise = -0.1;
    const priceLeft = isEnglish ? textLeft : textLeft + maxTextWidth - priceWidth;

    return (
      <View
        wrap={false}
        style={{
          ...styles.label,
          left: x,
          top: y,
          width,
          height,
          borderWidth: (isThermal ? 4 : 2.5) * scaleX,
          borderColor: ink.edge,
          borderStyle: isThermal ? 'solid' : 'dashed',
          borderRadius: (isThermal ? 22 : 16) * scaleX,
        }}
      >
        <Image src={item.qrImage} style={{ ...styles.qrImage, left: qrLeft, top: qrInset, width: qrSize, height: qrSize }} />
        <Text style={{ ...styles.qrCode, left: qrLeft, bottom: innerPad + (priceHeight - codeHeight) / 2 - raise * qrCodeFontSize, width: qrSize, color: ink.name, fontSize: qrCodeFontSize, direction: 'ltr', maxLines: 1 }}>
          {item.qr_code}
        </Text>
        <View style={{ ...styles.brand, left: textLeft, top: brandTop, width: maxTextWidth, height: logoSize, gap: (isThermal ? 14 : 10) * scaleX, flexDirection: isEnglish ? 'row' : 'row-reverse' }}>
          <PrintLogo Svg={Svg} Path={Path} black={isThermal} style={{ width: logoSize, height: logoSize }} />
          <Text style={{ ...styles.brandName, color: ink.brand, fontSize: (isThermal ? 38 : 26) * scaleX }}>{STORE_NAME}</Text>
        </View>
        <View style={{ ...styles.labelText, left: textLeft, top: textTop, width: maxTextWidth, maxHeight: height - textTop - priceHeight - innerPad }}>
          {/* A line is a text of its own: a line break inside one garbles the Arabic letters beside it. */}
          {nameLines.map((line, index) => (
            <Text key={index} style={{ ...styles.productName, color: ink.name, fontSize: nameSize * scaleX, maxLines: nameLines.length > 1 ? 1 : NAME_LINES, textOverflow: 'ellipsis', ...pdfTextStyle(name, textDirection) }}>
              {line}
            </Text>
          ))}
          {category ? (
            <Text style={{ ...styles.category, marginTop: 4 * scaleY, color: A4_INK.soft, fontSize: 25 * scaleX, maxLines: 1, ...pdfTextStyle(category, textDirection) }}>
              {category}
            </Text>
          ) : null}
        </View>
        <View style={{ ...styles.priceBadge, left: priceLeft, bottom: innerPad, width: priceWidth, height: priceHeight, backgroundColor: ink.badge, borderRadius: (isThermal ? 16 : 12) * scaleX }}>
          <Text style={{ ...styles.priceText, marginTop: raise * 2 * priceFontSize, color: ink.onBadge, fontSize: priceFontSize, direction: 'ltr', maxLines: 1 }}>
            {priceText}
          </Text>
        </View>
      </View>
    );
  }

  function QrLabelsDocument({ labels, format, language = 'ar' }) {
    const { pages, count, size, isThermal, scaleX, scaleY } = renderLabelPages({ items: labels, format, lang: language });
    return (
      <Document>
        {pages.map((cells, pageIndex) => (
          <Page key={pageIndex} size={size} style={isThermal ? styles.thermalPage : styles.a4Page} wrap={false}>
            {!isThermal && (
              <A4Header labelCount={count} pageNumber={pageIndex + 1} pageCount={pages.length}
                language={language} scaleX={scaleX} scaleY={scaleY} />
            )}
            {cells.map((cell, index) => (
              <Label key={index} {...cell} scaleX={scaleX} scaleY={scaleY} isThermal={isThermal} language={language} />
            ))}
          </Page>
        ))}
      </Document>
    );
  }
  QrLabelsDocument.loadFonts = () => Font.load(NAME_FONT);
  return QrLabelsDocument;
}
