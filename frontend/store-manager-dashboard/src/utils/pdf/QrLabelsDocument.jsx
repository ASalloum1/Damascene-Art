import { createQrLabelsDocument } from '../../../../shared/qrLabelSheet.jsx';
import { Document, Image, Page, Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';
import { registerPdfFonts } from './fonts.js';

registerPdfFonts();

export default createQrLabelsDocument({ Document, Image, Page, Path, StyleSheet, Svg, Text, View });
