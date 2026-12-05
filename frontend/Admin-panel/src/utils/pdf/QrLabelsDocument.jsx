import { Fragment } from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
// Mirrors the store-manager label sheet (#129 design); Admin registers Tajawal through its own fonts module.
import { ensureFontsRegistered } from './fonts.js';

ensureFontsRegistered();

const A4_PAGE = { width: 595.28, height: 841.89 };
const THERMAL_PAGE = { width: 141.73, height: 85.04 };
const A4_DESIGN = { width: 2480, height: 3508, columns: 3, rows: 7 };
const THERMAL_DESIGN = { width: 1000, height: 600 };
const A4_LABEL_COUNT = A4_DESIGN.columns * A4_DESIGN.rows;
const A4_SCALE_X = A4_PAGE.width / A4_DESIGN.width;
const A4_SCALE_Y = A4_PAGE.height / A4_DESIGN.height;
const THERMAL_SCALE_X = THERMAL_PAGE.width / THERMAL_DESIGN.width;
const THERMAL_SCALE_Y = THERMAL_PAGE.height / THERMAL_DESIGN.height;

const styles = StyleSheet.create({
  a4Page: {
    width: A4_PAGE.width,
    height: A4_PAGE.height,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#ffffff',
    fontFamily: 'Tajawal',
  },
  thermalPage: {
    width: THERMAL_PAGE.width,
    height: THERMAL_PAGE.height,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#ffffff',
    fontFamily: 'Tajawal',
  },
  a4Header: {
    position: 'absolute',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  a4Heading: {
    color: '#1a1f3a',
    fontFamily: 'Tajawal',
    fontSize: 10.56,
    fontWeight: 'bold',
    lineHeight: 1.15,
  },
  a4PageMetadata: {
    color: '#6e6660',
    fontFamily: 'Tajawal',
    fontSize: 7.2,
    fontWeight: 'bold',
    lineHeight: 1.2,
  },
  a4Rule: {
    position: 'absolute',
    height: 1.2,
    backgroundColor: '#c8a45a',
  },
  a4CutGuide: {
    position: 'absolute',
    borderWidth: 0.48,
    borderColor: '#c5b8a5',
    borderStyle: 'dashed',
    borderRadius: 3,
  },
  label: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: '#ffffff',
  },
  qrFrame: {
    position: 'absolute',
    backgroundColor: '#ffffff',
    borderWidth: 0.48,
    borderColor: '#e5ddd0',
  },
  qrImage: {
    position: 'absolute',
    objectFit: 'contain',
  },
  qrCode: {
    position: 'absolute',
    color: '#3d3830',
    fontFamily: 'Courier',
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: 1.1,
  },
  brand: {
    position: 'absolute',
    color: '#a07830',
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
    color: '#1a1f3a',
    fontFamily: 'Tajawal',
    fontWeight: 'bold',
    lineHeight: 1.25,
  },
  category: {
    color: '#6e6660',
    fontFamily: 'Tajawal',
    fontWeight: 'bold',
    lineHeight: 1.2,
  },
  priceBadge: {
    position: 'absolute',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a1f3a',
  },
  priceText: {
    color: '#ffffff',
    fontFamily: 'Tajawal',
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: 1.15,
  },
});

function formatPrice(price, language) {
  const amount = Number(price || 0);
  const formatted = amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return language === 'en' ? `$${formatted}` : `${formatted} $`;
}

function expandLabels(labels) {
  return labels.flatMap((item) => Array.from({
    length: Math.max(1, Math.min(1000, Number(item.quantity) || 1)),
  }, () => item));
}

function A4Header({ labelCount, pageNumber, pageCount, language }) {
  const isEnglish = language === 'en';
  const textDirection = isEnglish ? 'ltr' : 'rtl';
  const marginX = 96 * A4_SCALE_X;
  const title = isEnglish ? 'Damascene Art — QR Product Labels' : 'الفن الدمشقي — ورقة ملصقات المنتجات (QR)';
  const metadata = isEnglish
    ? `${labelCount} labels · A4 (3×7) · Page ${pageNumber}/${pageCount}`
    : `${labelCount} ملصقات · مقاس A4 · صفحة ${pageNumber} من ${pageCount}`;

  return (
    <>
      <View style={{ ...styles.a4Header, left: marginX, right: marginX, top: 84 * A4_SCALE_Y, height: 60 * A4_SCALE_Y, flexDirection: isEnglish ? 'row' : 'row-reverse' }}>
        <Text style={{ ...styles.a4Heading, width: '58%', direction: textDirection, textAlign: isEnglish ? 'left' : 'right', maxLines: 1 }}>{title}</Text>
        <Text style={{ ...styles.a4PageMetadata, width: '42%', direction: textDirection, textAlign: isEnglish ? 'right' : 'left', maxLines: 1 }}>{metadata}</Text>
      </View>
      <View style={{ ...styles.a4Rule, left: marginX, right: marginX, top: 152 * A4_SCALE_Y }} />
    </>
  );
}

function Label({ item, scaleX, scaleY, x, y, width, height, isThermal, language }) {
  const isEnglish = language === 'en';
  const isEnglishA4 = !isThermal && isEnglish;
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
  const priceText = formatPrice(item.price, language);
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
        borderColor: isThermal || isEnglishA4 ? '#1a1f3a' : '#c5b8a5',
        borderStyle: isThermal || isEnglishA4 ? 'solid' : 'dashed',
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
        <Text style={{ ...styles.productName, fontSize: nameFontSize, maxLines: isThermal ? 3 : 2, textOverflow: isThermal ? 'ellipsis' : undefined, ...directions }}>
          {item.name}
        </Text>
        {item.category?.name ? (
          <Text style={{ ...styles.category, marginTop: 8 * scaleY, fontSize: categoryFontSize, maxLines: 1, ...directions }}>
            {item.category.name}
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

export default function QrLabelsDocument({ labels, format, language = 'ar' }) {
  const isThermal = format === 'thermal';
  const expandedLabels = expandLabels(labels);

  if (isThermal) {
    return (
      <Document>
        {expandedLabels.map((item, index) => (
          <Page key={`${item.id}-${index}`} size={THERMAL_PAGE} style={styles.thermalPage}>
            <Label
              item={item}
              scaleX={THERMAL_SCALE_X}
              scaleY={THERMAL_SCALE_Y}
              x={20 * THERMAL_SCALE_X}
              y={20 * THERMAL_SCALE_Y}
              width={(THERMAL_DESIGN.width - 40) * THERMAL_SCALE_X}
              height={(THERMAL_DESIGN.height - 40) * THERMAL_SCALE_Y}
              isThermal
              language={language}
            />
          </Page>
        ))}
      </Document>
    );
  }

  const pageCount = Math.ceil(expandedLabels.length / A4_LABEL_COUNT);
  const pages = Array.from({ length: pageCount }, (_, pageIndex) => expandedLabels.slice(pageIndex * A4_LABEL_COUNT, (pageIndex + 1) * A4_LABEL_COUNT));
  const marginX = 96 * A4_SCALE_X;
  const marginTop = 196 * A4_SCALE_Y;
  const marginBottom = 96 * A4_SCALE_Y;
  const gapX = 36 * A4_SCALE_X;
  const gapY = 34 * A4_SCALE_Y;
  const cellWidth = (A4_PAGE.width - marginX * 2 - gapX * (A4_DESIGN.columns - 1)) / A4_DESIGN.columns;
  const cellHeight = (A4_PAGE.height - marginTop - marginBottom - gapY * (A4_DESIGN.rows - 1)) / A4_DESIGN.rows;

  return (
    <Document>
      {pages.map((pageLabels, pageIndex) => (
        <Page key={pageIndex} size="A4" style={styles.a4Page}>
          <A4Header labelCount={expandedLabels.length} pageNumber={pageIndex + 1} pageCount={pageCount} language={language} />
          {pageLabels.map((item, labelIndex) => {
            const column = labelIndex % A4_DESIGN.columns;
            const row = Math.floor(labelIndex / A4_DESIGN.columns);
            const visualColumn = language === 'en' ? column : A4_DESIGN.columns - 1 - column;
            const x = marginX + visualColumn * (cellWidth + gapX);
            const y = marginTop + row * (cellHeight + gapY);

            const labelKey = `${item.id}-${pageIndex}-${labelIndex}`;

            if (language === 'en') {
              const artworkInset = 1.5;
              return (
                <Fragment key={labelKey}>
                  <View style={{ ...styles.a4CutGuide, left: x, top: y, width: cellWidth, height: cellHeight }} />
                  <Label
                    item={item}
                    scaleX={A4_SCALE_X}
                    scaleY={A4_SCALE_Y}
                    x={x + artworkInset}
                    y={y + artworkInset}
                    width={cellWidth - artworkInset * 2}
                    height={cellHeight - artworkInset * 2}
                    language={language}
                  />
                </Fragment>
              );
            }

            return (
              <Label
                key={labelKey}
                item={item}
                scaleX={A4_SCALE_X}
                scaleY={A4_SCALE_Y}
                x={x}
                y={y}
                width={cellWidth}
                height={cellHeight}
                language={language}
              />
            );
          })}
        </Page>
      ))}
    </Document>
  );
}
