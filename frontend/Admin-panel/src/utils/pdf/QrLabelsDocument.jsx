import { createQrLabelsDocument } from '../../../../shared/qrLabelSheet.jsx';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
// Mirrors the store-manager label sheet (#129 design); Admin registers Tajawal through its own fonts module.
import { ensureFontsRegistered } from './fonts.js';

ensureFontsRegistered();

export default createQrLabelsDocument({ Document, Image, Page, StyleSheet, Text, View });
