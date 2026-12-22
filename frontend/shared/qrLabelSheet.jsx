import { formatCurrency } from './staffCurrency.mjs';
// R-QR fc183b12, renderLabelPages. Scale the design coordinates to PDF points
// before drawing text and real QR images. Paper colors stay fixed across UI themes.
import { pdfTextStyle } from './textDirection.js';
import { MAX_LABEL_COPIES } from './useLabelQueue.js';

const A4_PAGE = { width: 595.28, height: 841.89 };
const THERMAL_PAGE = { width: 141.73, height: 85.04 };
const print = {
  paper: 'rgb(255, 255, 255)',
  navy: 'rgb(26, 31, 58)',
  secondary: 'rgb(110, 102, 96)',
  gold: 'rgb(200, 164, 90)',
  frame: 'rgb(229, 221, 208)',
  ink: 'rgb(61, 56, 48)',
  brand: 'rgb(160, 120, 48)',
  cut: 'rgb(197, 184, 165)',
};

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

// Each app supplies its own lazy renderer and registers its bundled fonts.
export function createQrLabelsDocument(props) {
  const { Document, Image, Page, StyleSheet, Text, View } = props;
  const styles = StyleSheet.create({
    // Non-wrapping pages skip react-pdf's pagination pass (`paginate` in
    // @react-pdf/layout 4.6.1 returns a `wrap={false}` page as it is). Absolute labels
    // contribute no flow height, so give Yoga a minimum for each paper size.
    a4Page: {
      width: A4_PAGE.width,
      minHeight: A4_PAGE.height,
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: print.paper,
      fontFamily: 'Tajawal',
    },
    thermalPage: {
      width: THERMAL_PAGE.width,
      minHeight: THERMAL_PAGE.height,
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: print.paper,
      fontFamily: 'Tajawal',
    },
    a4Header: {
      position: 'absolute',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    a4Heading: {
      color: print.navy,
      fontFamily: 'Tajawal',
      fontSize: 10.56,
      fontWeight: 'bold',
      lineHeight: 1.15,
    },
    a4PageMetadata: {
      color: print.secondary,
      fontFamily: 'Tajawal',
      fontSize: 7.2,
      fontWeight: 'bold',
      lineHeight: 1.2,
    },
    a4Rule: {
      position: 'absolute',
      height: 1.2,
      backgroundColor: print.gold,
    },
    label: {
      position: 'absolute',
      overflow: 'hidden',
      backgroundColor: print.paper,
    },
    qrFrame: {
      position: 'absolute',
      backgroundColor: print.paper,
      borderWidth: 0.48,
      borderColor: print.frame,
    },
    qrImage: {
      position: 'absolute',
      objectFit: 'contain',
    },
    qrCode: {
      position: 'absolute',
      color: print.ink,
      fontFamily: 'Courier',
      fontWeight: 'bold',
      textAlign: 'center',
      lineHeight: 1.1,
    },
    brand: {
      position: 'absolute',
      color: print.brand,
      fontFamily: 'Tajawal',
      fontWeight: 'bold',
      lineHeight: 1.15,
      textAlign: 'left',
    },
    labelText: {
      position: 'absolute',
      display: 'flex',
      flexDirection: 'column',
    },
    productName: {
      color: print.navy,
      fontFamily: 'Tajawal',
      fontWeight: 'bold',
      lineHeight: 1.25,
    },
    category: {
      color: print.secondary,
      fontFamily: 'Tajawal',
      fontWeight: 'bold',
      lineHeight: 1.2,
    },
    priceBadge: {
      position: 'absolute',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: print.navy,
    },
    priceText: {
      color: print.paper,
      fontFamily: 'Tajawal',
      fontWeight: 'bold',
      textAlign: 'center',
      lineHeight: 1.15,
    },
  });

  function formatPrice(price) {
    return formatCurrency(Number(price || 0));
  }

  function A4Header({ labelCount, pageNumber, pageCount, language, scaleX, scaleY }) {
    const isEnglish = language === 'en';
    const textDirection = isEnglish ? 'ltr' : 'rtl';
    const marginX = 96 * scaleX;
    const title = isEnglish ? 'Damascene Art — QR Product Labels' : 'الفن الدمشقي — ورقة ملصقات المنتجات (QR)';
    const metadata = isEnglish
      ? `${labelCount} labels · A4 (3×7) · Page ${pageNumber}/${pageCount}`
      : `${labelCount} ملصقات · مقاس A4 · صفحة ${pageNumber} من ${pageCount}`;

    return (
      <>
        <View style={{ ...styles.a4Header, left: marginX, right: marginX, top: 84 * scaleY, height: 60 * scaleY, flexDirection: isEnglish ? 'row' : 'row-reverse' }}>
          <Text style={{ ...styles.a4Heading, width: '58%', direction: textDirection, textAlign: isEnglish ? 'left' : 'right', maxLines: 1 }}>{title}</Text>
          <Text style={{ ...styles.a4PageMetadata, width: '42%', direction: textDirection, textAlign: isEnglish ? 'right' : 'left', maxLines: 1 }}>{metadata}</Text>
        </View>
        <View style={{ ...styles.a4Rule, left: marginX, right: marginX, top: 152 * scaleY }} />
      </>
    );
  }

  function Label({ item, scaleX, scaleY, x, y, width, height, isThermal, language }) {
    const isEnglish = language === 'en';
    const textDirection = isEnglish ? 'ltr' : 'rtl';
    const innerPad = (isThermal ? 36 : 26) * scaleX;
    const qrSize = (isThermal ? 370 : Math.min(height / scaleY - 96, 256)) * scaleX;
    const qrBoxPad = (isThermal ? 16 : 12) * scaleX;
    const qrAreaSize = qrSize + qrBoxPad * 2;
    const qrLeft = isEnglish ? width - innerPad - qrAreaSize : innerPad;
    const qrTop = (isThermal ? 40 : 28) * scaleY;
    const gapBetween = (isThermal ? 34 : 24) * scaleX;
    const maxTextWidth = width - innerPad * 2 - qrAreaSize - gapBetween;
    const textLeft = isEnglish ? innerPad : innerPad + qrAreaSize + gapBetween;
    const textTop = (isThermal ? 148 - 44 * 0.8 : 114 - 32 * 0.8) * scaleY;
    const brandFontSize = (isThermal ? 28 : 22) * scaleX;
    const nameFontSize = (isThermal ? 44 : 32) * scaleX;
    const categoryFontSize = (isThermal ? 26 : 21) * scaleX;
    const priceFontSize = (isThermal ? 50 : 36) * scaleX;
    const pricePaddingX = (isThermal ? 28 : 22) * scaleX;
    const priceHeight = (isThermal ? 86 : 64) * scaleY;
    // An English label prints the English names, or the saved Arabic ones where there are none (ADR 0038).
    const name = (isEnglish && item.english_name) || item.name;
    const category = (isEnglish && item.category_english_name)
      || item.categoryName || item.category?.name || (typeof item.category === 'string' ? item.category : '');
    const priceText = formatPrice(item.price);
    const priceWidth = Math.min(maxTextWidth, priceText.length * priceFontSize * 0.58 + pricePaddingX * 2);
    const qrCodeFontSize = Math.min((isThermal ? 28 : 22) * scaleX, qrAreaSize / Math.max(String(item.qr_code).length * 0.62, 1));
    const priceLeft = isEnglish ? textLeft : textLeft + maxTextWidth - priceWidth;
    const directions = { direction: textDirection, textAlign: isEnglish ? 'left' : 'right' };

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
          borderColor: isThermal ? print.navy : print.cut,
          borderStyle: isThermal ? 'solid' : 'dashed',
          borderRadius: (isThermal ? 22 : 16) * scaleX,
        }}
      >
        <View style={{ ...styles.qrFrame, left: qrLeft, top: qrTop, width: qrAreaSize, height: qrAreaSize, padding: qrBoxPad }}>
          <Image src={item.qrImage} style={{ ...styles.qrImage, left: qrBoxPad, top: qrBoxPad, width: qrSize, height: qrSize }} />
        </View>
        <Text
          style={{ ...styles.qrCode, left: qrLeft, top: qrTop + qrAreaSize + ((isThermal ? 38 : 30) - (isThermal ? 28 : 22) * 0.8) * scaleY, width: qrAreaSize, fontSize: qrCodeFontSize, direction: 'ltr', maxLines: 1 }}
        >
          {item.qr_code}
        </Text>
        <Text
          style={{ ...styles.brand, left: textLeft, top: (isThermal ? 76 - 28 * 0.8 : 58 - 22 * 0.8) * scaleY, width: maxTextWidth, fontSize: brandFontSize, maxLines: 1, ...directions }}
        >
          Damascene Art
        </Text>
        <View style={{ ...styles.labelText, left: textLeft, top: textTop, width: maxTextWidth, maxHeight: height - textTop - priceHeight - innerPad }}>
          <Text style={{ ...styles.productName, fontSize: nameFontSize, maxLines: 2, textOverflow: 'ellipsis', ...pdfTextStyle(name, textDirection) }}>
            {name}
          </Text>
          {category ? (
            <Text style={{ ...styles.category, marginTop: (isThermal ? 12 : 8) * scaleY, fontSize: categoryFontSize, maxLines: 1, ...pdfTextStyle(category, textDirection) }}>
              {category}
            </Text>
          ) : null}
        </View>
        <View style={{ ...styles.priceBadge, left: priceLeft, bottom: innerPad, width: priceWidth, height: priceHeight, paddingHorizontal: pricePaddingX, borderRadius: (isThermal ? 16 : 12) * scaleX }}>
          <Text style={{ ...styles.priceText, width: '100%', fontSize: priceFontSize, direction: 'ltr', maxLines: 1 }}>
            {priceText}
          </Text>
        </View>
      </View>
    );
  }

  return function QrLabelsDocument({ labels, format, language = 'ar' }) {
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
  };
}
