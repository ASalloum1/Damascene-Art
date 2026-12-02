import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { registerPdfFonts } from './fonts.js';

registerPdfFonts();

const A4_PAGE = { width: 595.28, height: 841.89 };
const THERMAL_PAGE = { width: 141.73, height: 85.04 };
const A4_LABEL_WIDTH = A4_PAGE.width / 3;
const A4_LABEL_HEIGHT = A4_PAGE.height / 7;

const styles = StyleSheet.create({
  a4Page: { width: A4_PAGE.width, height: A4_PAGE.height, padding: 0, flexDirection: 'row', flexWrap: 'wrap', fontFamily: 'Tajawal', backgroundColor: '#ffffff' },
  a4Label: { width: A4_LABEL_WIDTH, height: A4_LABEL_HEIGHT, borderWidth: 0.35, borderColor: '#d7dbe1', padding: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden' },
  thermalPage: { width: THERMAL_PAGE.width, height: THERMAL_PAGE.height, padding: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', fontFamily: 'Tajawal', backgroundColor: '#ffffff' },
  a4Info: { width: 125, height: '100%', justifyContent: 'center', paddingRight: 4 },
  thermalInfo: { width: 85, height: '100%', justifyContent: 'center', paddingRight: 2 },
  brand: { color: '#172943', fontSize: 7, fontWeight: 'bold', marginBottom: 3 },
  thermalBrand: { color: '#172943', fontSize: 6, fontWeight: 'bold', marginBottom: 2 },
  name: { color: '#172943', fontSize: 9, fontWeight: 'bold', lineHeight: 1.15, maxLines: 2 },
  thermalName: { color: '#172943', fontSize: 7.5, fontWeight: 'bold', lineHeight: 1.1, maxLines: 2 },
  category: { color: '#515d6d', fontSize: 7, marginTop: 3, maxLines: 1 },
  thermalCategory: { color: '#515d6d', fontSize: 6, marginTop: 2, maxLines: 1 },
  price: { alignSelf: 'flex-start', color: '#ffffff', backgroundColor: '#172943', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 3, fontSize: 8, fontWeight: 'bold', marginTop: 5 },
  thermalPrice: { alignSelf: 'flex-start', color: '#ffffff', backgroundColor: '#172943', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 2, fontSize: 7, fontWeight: 'bold', marginTop: 4 },
  qrGroup: { width: 58, alignItems: 'center', justifyContent: 'center' },
  thermalQrGroup: { width: 43, alignItems: 'center', justifyContent: 'center' },
  qr: { width: 48, height: 48, objectFit: 'contain' },
  thermalQr: { width: 37, height: 37, objectFit: 'contain' },
  code: { color: '#000000', fontSize: 6, marginTop: 1, textAlign: 'center' },
  thermalCode: { color: '#000000', fontSize: 5.5, marginTop: 1, textAlign: 'center' },
});

function formatPrice(price) {
  return `${Number(price || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} $`;
}

function Label({ item, thermal }) {
  return (
    <View style={thermal ? styles.thermalPage : styles.a4Label}>
      <View style={thermal ? styles.thermalInfo : styles.a4Info}>
        <Text style={thermal ? styles.thermalBrand : styles.brand}>Damascene Art</Text>
        <Text style={thermal ? styles.thermalName : styles.name}>{item.name}</Text>
        {item.category?.name ? <Text style={thermal ? styles.thermalCategory : styles.category}>{item.category.name}</Text> : null}
        <Text style={thermal ? styles.thermalPrice : styles.price}>{formatPrice(item.price)}</Text>
      </View>
      <View style={thermal ? styles.thermalQrGroup : styles.qrGroup}>
        <Image src={item.qrImage} style={thermal ? styles.thermalQr : styles.qr} />
        <Text style={thermal ? styles.thermalCode : styles.code}>{item.qr_code}</Text>
      </View>
    </View>
  );
}

export default function QrLabelsDocument({ labels, format }) {
  if (format === 'thermal') {
    return <Document>{labels.map((item, index) => <Page key={`${item.id}-${index}`} size={THERMAL_PAGE} style={{ padding: 0 }}><Label item={item} thermal /></Page>)}</Document>;
  }

  const pages = [];
  for (let start = 0; start < labels.length; start += 21) pages.push(labels.slice(start, start + 21));
  return (
    <Document>
      {pages.map((page, pageIndex) => (
        <Page key={pageIndex} size="A4" style={styles.a4Page}>
          {page.map((item, index) => <Label key={`${item.id}-${pageIndex}-${index}`} item={item} />)}
        </Page>
      ))}
    </Document>
  );
}
