import { createQrLabelsDocument } from '../../../../shared/qrLabelSheet.jsx';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { registerPdfFonts } from './fonts.js';

registerPdfFonts();

export default createQrLabelsDocument({ Document, Image, Page, StyleSheet, Text, View });
