import { createQrLabelsDocument } from '../../../../shared/qrLabelSheet.jsx';
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';
// Mirrors the store-manager label sheet (#129 design); Admin registers its fonts through its own fonts module.
import { ensureFontsRegistered } from './fonts.js';

ensureFontsRegistered();

export default createQrLabelsDocument({ Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View });
