// Approved Variant A prototype for Issue #85 (Wayfinder Map #57):
//   - Optional shared QR toggle card in Add Product dialog
//   - Row QR toggle button beside Actions + 1-line selection bar + Batch & Single-Product Print Popups (A4 / Thermal 300-DPI PDF)
//   - POS A with passive background hardware QR scanner + mobile-only continuous camera scan modal + "+" on invoice line
//   - Arabic/English & Light/Dark theme support
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ClipboardList,
  Columns2,
  Download,
  Eye,
  Globe,
  Grid2X2,
  List,
  LogIn,
  LogOut,
  Menu,
  Minus,
  Monitor,
  Moon,
  Package,
  Pencil,
  Plus,
  Power,
  Printer,
  QrCode,
  RotateCcw,
  ScanLine,
  Send,
  Smartphone,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import { menuItems } from '../data/menuData.js';
import Button from '../components/ui/Button.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import FilterBar from '../components/ui/FilterBar.jsx';
import PrototypePhotoUpload from './PrototypePhotoUpload.jsx';
import intakeStyles from './ProductIntakeCardsPrototype.module.css';
import Badge from '../components/ui/Badge.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import Modal from '../components/ui/Modal.jsx';
import ProductRequestReviewPrototype from './ProductRequestReviewPrototype.jsx';
import ProductIntakeDialogPrototype from './ProductIntakeDialogPrototype.jsx';
import MarketingSceneDraftPrototype from './MarketingSceneDraftPrototype.jsx';
import StockTransfersPrototype from './StockTransfersPrototype.jsx';
import PosPrototypePage from './PosPrototypePage.jsx';
import BranchInventoryPrototype from './BranchInventoryPrototype.jsx';
import EmployeePhoneScannerPrototype from './EmployeePhoneScannerPrototype.jsx';
import { PairedPhonesModal, PairingQrModal } from './PhonePairingModals.jsx';
import {
  MAX_PAIRED_PHONES,
  PAIRING_QR_TTL_SECONDS,
  PAIRING_VALIDITY_DAYS,
  createSyncBridge,
  displayPhoneLabel,
  generatePairingToken,
} from './phonePairingPrototypeState.js';
import { prototypePhoto, quantityLabel } from './productRequestPrototypePhotos.js';
import {
  QrCodeSvg,
  ROLE_LABELS,
  displayCategory,
  displayCount,
  displayDetails,
  displayMoney,
  displayName,
  displaySite,
  downloadLabelsPdf,
  pluralProducts,
  printLabelsSheet,
  qrCodeFor,
} from './qrLabelPrototypeUtils.jsx';
import shell from '../App.module.css';
import original from './ProductsPage.module.css';
import styles from './ProductsManagementIntegrationPrototype.module.css';
import qrStyles from './QrPosLabelsPrototype.module.css';
import pairStyles from './PhonePairingPrototype.module.css';
import vaseSource from '../assets/marketing-vase-source-prototype.png';
import vaseScene from '../assets/marketing-vase-scene-prototype.png';
import mosaicScene from '../assets/marketing-mosaic-scene-prototype.png';

const sites = ['الميدان', 'باب توما', 'الأونلاين', 'المستودع'];
const freshDraft = (productId = 'DA-518') => ({
  kind: 'existing',
  productId,
  quantity: '1',
  location: 'المستودع',
  name: '',
  details: '',
  price: '',
  image: '',
  sceneImage: '',
  includeMarketingScene: false,
  enableQr: true,
  qrLabelQty: '2',
});
const initialTransfers = [
  {
    id: 'TR-0204',
    productId: 'DA-518',
    productName: 'صندوق موزاييك يدوي',
    creator: 'مدير المتاجر',
    sender: 'الميدان',
    receiver: 'باب توما',
    sentQuantity: 2,
    receivedQuantity: 0,
    status: 'awaiting_sender',
  },
];

function readInitialTheme() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function VisibilitySwitch({ label, name, checked, disabled = false, disabledText, iconOnly = false, lang = 'ar', onChange }) {
  const isEn = lang === 'en';
  const resolvedDisabled = disabledText || (isEn ? 'Store hidden' : 'المتجر مخفي بالكامل');
  const titleText = disabled
    ? resolvedDisabled
    : checked
      ? (isEn ? 'Online visible' : 'ظاهر أونلاين')
      : (isEn ? 'Hidden online' : 'مخفي أونلاين');
  return (
    <button
      type="button"
      role="switch"
      aria-label={name}
      aria-checked={checked}
      title={titleText}
      disabled={disabled}
      className={`${styles.visibilitySwitch} ${iconOnly ? styles.iconOnly : ''}`}
      onClick={onChange}
    >
      {!iconOnly && <span><strong>{label}</strong></span>}
      <Power size={20} className={styles.powerIndicator} aria-hidden="true" />
    </button>
  );
}

export default function ProductsManagementIntegrationPrototype() {
  const [role, setRole] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('prototype') === 'qr-phone-pairing' ? 'branch' : 'stores';
  });
  const [lang, setLang] = useState(() => (new URLSearchParams(window.location.search).get('lang') === 'en' ? 'en' : 'ar'));
  const [transfers, setTransfers] = useState(initialTransfers);
  const transferSeqRef = useRef(204);
  const openTransfersRef = useRef(null);
  useEffect(() => {
    document.body.classList.add('product-management-prototype');
    return () => document.body.classList.remove('product-management-prototype');
  }, []);
  function allocateTransferId() {
    const maxExisting = transfers.reduce((max, item) => {
      const match = /^TR-(\d+)$/.exec(item?.id || '');
      return match ? Math.max(max, Number(match[1])) : max;
    }, 204);
    const next = Math.max(transferSeqRef.current, maxExisting) + 1;
    transferSeqRef.current = next;
    return `TR-${String(next).padStart(4, '0')}`;
  }
  function handleRestockTransferCreated({ requestId, productId, productName, sender, receiver, quantity }) {
    const id = allocateTransferId();
    setTransfers((current) => [
      { id, requestId, productId, productName, creator: 'مدير المتاجر', sender, receiver, sentQuantity: quantity, receivedQuantity: 0, status: 'awaiting_sender' },
      ...current,
    ]);
    return id;
  }
  return (
    <ProductRequestReviewPrototype
      role={role}
      lang={lang}
      transfers={transfers}
      reviewerRole={role === 'online' ? ROLE_LABELS[lang].online : ROLE_LABELS[lang].stores}
      onTransferCreated={handleRestockTransferCreated}
      onOpenTransfers={() => openTransfersRef.current?.()}
      renderWorkspace={(model) => (
        <Workspace
          model={model}
          role={role}
          setRole={setRole}
          lang={lang}
          setLang={setLang}
          transfers={transfers}
          setTransfers={setTransfers}
          allocateTransferId={allocateTransferId}
          openTransfersRef={openTransfersRef}
        />
      )}
    />
  );
}

function Workspace({ model, role, setRole, lang, setLang, transfers, setTransfers, allocateTransferId, openTransfersRef }) {
  const { catalogCards, review, myRequestsView, submitIntake, submitModification, submitRestock, updateLocationStock, recordTransferReceipt, resetCatalog } = model;
  const { scenario, initialSection, initialPreviewMode, initialThemeParam } = useMemo(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const proto = searchParams.get('prototype');
    const defaultSection = proto === 'qr-phone-pairing'
      ? 'pos'
      : proto === 'restock-review'
        ? 'requests'
        : 'products';
    const modeParam = searchParams.get('mode');
    const resolvedMode = modeParam === 'split' || modeParam === 'phone' || modeParam === 'laptop'
      ? modeParam
      : 'laptop';
    const themeParam = searchParams.get('theme');
    return {
      scenario: searchParams.get('scenario'),
      initialSection: searchParams.get('section') || defaultSection,
      initialPreviewMode: resolvedMode,
      initialThemeParam: themeParam === 'dark' || themeParam === 'light' ? themeParam : null,
    };
  }, []);
  const isNewSceneScenario = scenario === 'marketing-add';
  const isEditSceneScenario = scenario === 'marketing-edit';
  const sceneEditCard = catalogCards.find((item) => item.id === 'DA-518');

  const [theme, setTheme] = useState(() => initialThemeParam || readInitialTheme());
  useEffect(() => {
    document.body.dataset.theme = theme;
    return () => { delete document.body.dataset.theme; };
  }, [theme]);
  useEffect(() => {
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.documentElement.lang = lang;
    document.title = lang === 'en'
      ? 'Damascene Art: Store Manager Dashboard'
      : 'الفن الدمشقي: لوحة مدير المتجر';
  }, [lang]);
  const [section, setSection] = useState(initialSection);
  useEffect(() => {
    if (openTransfersRef) {
      openTransfersRef.current = () => setSection('transfers');
    }
  }, [openTransfersRef]);
  const [view, setView] = useState('table');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [price, setPrice] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [selectedId, setSelectedId] = useState('DA-518');
  const [draft, setDraft] = useState(() => (
    isNewSceneScenario
      ? {
          ...freshDraft(null),
          kind: 'new',
          name: 'مزهرية زجاج منفوخ',
          details: 'زجاج أزرق منفوخ يدوياً، بطوق بلون العسل',
          price: '120',
          quantity: '1',
          location: 'الميدان',
          family: 'glass-vase',
          image: vaseSource,
        }
      : freshDraft()
  ));
  const [intakeOpen, setIntakeOpen] = useState(isNewSceneScenario);
  const [editOpen, setEditOpen] = useState(isEditSceneScenario);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailImageSelection, setDetailImageSelection] = useState({ productId: 'DA-518', index: 0 });
  const [proposal, setProposal] = useState(() => (
    isEditSceneScenario && sceneEditCard
      ? {
          name: sceneEditCard.name,
          details: sceneEditCard.details,
          price: String(sceneEditCard.price),
          image: prototypePhoto(sceneEditCard),
          sceneImage: '',
          includeMarketingScene: false,
        }
      : {}
  ));
  const [notice, setNotice] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [published, setPublished] = useState({});
  const [productPublished, setProductPublished] = useState({});
  const [storePublished, setStorePublished] = useState({});
  const [transferDraft, setTransferDraft] = useState({ productId: 'DA-518', sender: 'الميدان', receiver: 'باب توما', quantity: '2' });
  const [transferOpen, setTransferOpen] = useState(false);
  const [refillDraft, setRefillDraft] = useState({ items: [], notice: '' });

  // QR Label Print Queue: map of { [productId]: count }
  const [labelQueue, setLabelQueue] = useState({ 'DA-518': 2, 'DA-318': 1 });
  const [labelFormat, setLabelFormat] = useState('a4'); // 'a4' | 'thermal'
  const [singlePrintProduct, setSinglePrintProduct] = useState(null);
  const [singlePrintQty, setSinglePrintQty] = useState(2);
  const [batchReviewOpen, setBatchReviewOpen] = useState(false);

  // Employee Personal Phone QR Scanner Pairing state (Issue #90)
  const [pairedPhones, setPairedPhones] = useState([]);
  const [pairingSession, setPairingSession] = useState(null);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [activePreviewPhoneId, setActivePreviewPhoneId] = useState(null);
  const [previewMode, setPreviewMode] = useState(initialPreviewMode); // 'laptop' | 'split' | 'phone'
  const [laptopLoggedOut, setLaptopLoggedOut] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [posReadiness, setPosReadiness] = useState('ready');
  const [posCartQuantities, setPosCartQuantities] = useState({});
  const posScanProcessorRef = useRef(null);
  const phoneSeqRef = useRef(1);
  const syncBridgeRef = useRef(null);
  const phoneScanActionRef = useRef(null);

  const isEn = lang === 'en';

  const ownLocation = role === 'online' ? 'الأونلاين' : 'الميدان';
  const canPublish = role !== 'branch';
  const currentLocation = canPublish ? locationFilter : ownLocation;
  const selected = catalogCards.find((card) => card.id === selectedId) || catalogCards[0];
  const detailImages = selected
    ? [
        { label: isEn ? 'Product photo' : 'صورة الصنف', src: prototypePhoto(selected) },
        ...(selected.marketingScene ? [{ label: isEn ? 'Approved scene' : 'المشهد المعتمد', src: selected.marketingScene }] : []),
      ]
    : [];
  const activeDetailImageIndex = detailImageSelection.productId === selectedId ? detailImageSelection.index : 0;
  const categoryOf = (card) => (card.family === 'mosaic-box' ? 'خشب مطعّم' : card.family === 'glass-vase' ? 'زجاج منفوخ' : 'نحاسيات');
  const physical = (card, site = currentLocation) => (
    site ? card.stockByLocation[site] || 0 : Object.values(card.stockByLocation).reduce((a, b) => a + b, 0)
  );

  const posBranchProducts = useMemo(
    () => catalogCards
      .filter((card) => card.locations?.includes('الميدان') || (card.stockByLocation['الميدان'] || 0) > 0)
      .map((card) => {
        const phys = card.stockByLocation['الميدان'] || 0;
        const res = transfers
          .filter((item) => item.productId === card.id && item.sender === 'الميدان' && ['in_transit', 'shortage'].includes(item.status))
          .reduce((total, item) => total + item.sentQuantity - item.receivedQuantity, 0);
        return {
          ...card,
          category: displayCategory(card, lang),
          stock: Math.max(0, phys - res),
          image: prototypePhoto(card),
        };
      }),
    [catalogCards, transfers, lang],
  );

  const effectiveLaptopReadiness = laptopLoggedOut
    ? 'logged_out'
    : section !== 'pos'
      ? 'away'
      : posReadiness;

  const pairingSecondsLeft = pairingSession && pairingSession.status === 'active'
    ? Math.max(0, Math.ceil((pairingSession.expiresAt - nowMs) / 1000))
    : 0;

  useEffect(() => {
    const intervalMs = pairModalOpen ? 500 : 5000;
    const timer = setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [pairModalOpen]);

  const handlePosBridgeChange = useCallback(({ posReadiness: nextReadiness, cartQuantities, processPhoneScan }) => {
    setPosReadiness(nextReadiness);
    setPosCartQuantities(cartQuantities);
    posScanProcessorRef.current = processPhoneScan;
  }, []);

  function startNewPairingSession() {
    const now = Date.now();
    setNowMs(now);
    setPairingSession({
      token: generatePairingToken(),
      expiresAt: now + PAIRING_QR_TTL_SECONDS * 1000,
      status: 'active',
    });
  }

  function openPairModal() {
    if (pairedPhones.length < MAX_PAIRED_PHONES) {
      startNewPairingSession();
    }
    setPairModalOpen(true);
  }

  function handleSimulatePair({ autoName, nickname }) {
    if (pairedPhones.length >= MAX_PAIRED_PHONES) return null;
    const now = Date.now();
    const id = `phone-${phoneSeqRef.current}`;
    phoneSeqRef.current += 1;
    const created = {
      id,
      autoName,
      nickname: nickname || '',
      pairedAt: now,
      expiresAt: now + PAIRING_VALIDITY_DAYS * 24 * 60 * 60 * 1000,
      lastScanAt: null,
      scanCount: 0,
      cameraPaused: false,
      pauseReason: 'manual',
    };
    setPairedPhones((prev) => [...prev, created]);
    setActivePreviewPhoneId(id);
    setPairingSession((prev) => (prev ? { ...prev, status: 'consumed' } : prev));
    return created;
  }

  function handleRenamePhone(phoneId, nickname) {
    setPairedPhones((prev) => prev.map((phone) => (phone.id === phoneId ? { ...phone, nickname } : phone)));
  }

  function handleDisconnectPhone(phoneId) {
    setPairedPhones((prev) => {
      const next = prev.filter((phone) => phone.id !== phoneId);
      setActivePreviewPhoneId((cur) => (cur === phoneId ? (next[0]?.id || null) : cur));
      return next;
    });
  }

  function handleDisconnectAllPhones() {
    setPairedPhones([]);
    setActivePreviewPhoneId(null);
  }

  function handleTogglePhoneCameraPause(phoneId, paused, reason = 'manual') {
    setPairedPhones((prev) => prev.map((phone) => (
      phone.id === phoneId ? { ...phone, cameraPaused: paused, pauseReason: reason } : phone
    )));
  }

  function handleSwitchPreviewMode(nextMode) {
    setPreviewMode(nextMode);
    if (nextMode === 'split') {
      setCollapsed(true);
    }
  }

  function handleOpenPhonePreview(phoneId) {
    if (phoneId) setActivePreviewPhoneId(phoneId);
    handleSwitchPreviewMode('split');
  }

  function handleScanFromPhone(phoneId, rawCode) {
    const phone = pairedPhones.find((p) => p.id === phoneId);
    if (!phone) return { status: 'not_ready', readiness: 'away' };
    if (effectiveLaptopReadiness !== 'ready') {
      return { status: 'not_ready', readiness: effectiveLaptopReadiness };
    }
    const result = posScanProcessorRef.current?.(displayPhoneLabel(phone), rawCode);
    if (!result) return { status: 'not_ready', readiness: effectiveLaptopReadiness };
    if (result.status === 'added' || result.status === 'incremented') {
      const now = Date.now();
      setNowMs(now);
      setPairedPhones((prev) => prev.map((entry) => (
        entry.id === phoneId
          ? { ...entry, lastScanAt: now, scanCount: entry.scanCount + 1 }
          : entry
      )));
    }
    return result;
  }

  useEffect(() => {
    phoneScanActionRef.current = {
      handleScanFromPhone,
      handleTogglePhoneCameraPause,
      handleDisconnectPhone,
    };
  });

  useEffect(() => {
    const bridge = createSyncBridge((msg) => {
      if (msg?.type === 'phone_scan') {
        phoneScanActionRef.current?.handleScanFromPhone(msg.phoneId, msg.code);
      } else if (msg?.type === 'phone_pause') {
        phoneScanActionRef.current?.handleTogglePhoneCameraPause(msg.phoneId, msg.paused, msg.reason);
      } else if (msg?.type === 'phone_unpair') {
        phoneScanActionRef.current?.handleDisconnectPhone(msg.phoneId);
      }
    });
    syncBridgeRef.current = bridge;
    return () => bridge.close();
  }, []);

  useEffect(() => {
    const snapshot = {
      products: posBranchProducts.map(({ id, name, stock }) => ({ id, name, stock })),
      pairedPhones,
      activePreviewPhoneId,
      laptopReadiness: effectiveLaptopReadiness,
      cartQuantities: posCartQuantities,
    };
    syncBridgeRef.current?.saveSnapshot(snapshot);
    syncBridgeRef.current?.post({ type: 'snapshot', payload: snapshot });
  }, [posBranchProducts, pairedPhones, activePreviewPhoneId, effectiveLaptopReadiness, posCartQuantities]);

  const phonePairingProp = useMemo(() => ({
    pairedPhones,
    onOpenPairModal: openPairModal,
    onOpenManageModal: () => setManageModalOpen(true),
    onPosBridgeChange: handlePosBridgeChange,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [pairedPhones, handlePosBridgeChange]);

  const filtered = catalogCards.filter((card) => {
    const stock = physical(card);
    const member = canPublish
      ? (!locationFilter || card.locations?.includes(locationFilter) || stock > 0)
      : card.locations?.includes(ownLocation) || stock > 0;
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || `${card.name} ${displayName(card, 'en')} ${card.id} ${qrCodeFor(card.id)} ${card.details}`.toLowerCase().includes(q);
    return (
      member
      && matchesSearch
      && (!category || categoryOf(card) === category)
      && (!status || (status === 'active' ? stock > 0 : stock === 0))
      && (!price || (price === 'low' ? card.price < 200 : card.price >= 200))
    );
  });

  // Label Queue helpers
  const queuedItems = catalogCards
    .filter((card) => (labelQueue[card.id] || 0) > 0)
    .map((card) => ({ card, qty: labelQueue[card.id] }));
  const totalQueuedLabels = queuedItems.reduce((sum, item) => sum + item.qty, 0);

  function setQueuedQty(productId, qty) {
    const safe = Math.max(0, Math.min(200, Number(qty) || 0));
    setLabelQueue((current) => {
      const next = { ...current };
      if (safe <= 0) delete next[productId];
      else next[productId] = safe;
      return next;
    });
  }

  function toggleRowSelection(productId) {
    setLabelQueue((current) => {
      const next = { ...current };
      if (next[productId]) delete next[productId];
      else next[productId] = 2;
      return next;
    });
  }

  function openSingleLabelAction(card) {
    setSinglePrintProduct(card);
    setSinglePrintQty(Math.max(1, physical(card) || 2));
  }

  function handleDownloadPdf(itemsToPrint, format = labelFormat) {
    const result = downloadLabelsPdf({ items: itemsToPrint, format, lang });
    if (result.count > 0) {
      setNotice(
        isEn
          ? `Downloaded print-shop PDF (${result.count} QR ${result.count === 1 ? 'label' : 'labels'} across ${result.pages} ${result.pages === 1 ? 'page' : 'pages'}, format: ${format.toUpperCase()}).`
          : `تم تنزيل ملف PDF للمطبعة (${displayCount(result.count, lang)} ملصقاً على ${displayCount(result.pages, lang)} صفحة — ${format === 'thermal' ? 'حراري 50×30 مم' : 'ورقة A4'}).`,
      );
    }
  }

  function openIntake(card, kind = 'existing') {
    setSelectedId(card?.id || selectedId);
    setDraft({ ...freshDraft(card?.id), kind });
    setIntakeOpen(true);
    setNotice('');
  }
  function openEdit(card) {
    setSelectedId(card.id);
    setProposal({
      name: displayName(card, lang),
      details: displayDetails(card, lang),
      price: String(card.price),
      image: card.image || prototypePhoto(card),
      sceneImage: '',
      includeMarketingScene: false,
    });
    setEditOpen(true);
  }
  function openDetails(card) {
    setSelectedId(card.id);
    setDetailImageSelection({ productId: card.id, index: 0 });
    setDetailOpen(true);
  }
  function openTransfer(card) {
    setSelectedId(card.id);
    setSection('transfers');
    setTransferDraft((current) => ({ ...current, productId: card.id }));
    setTransferOpen(true);
  }
  function openRefill(card) {
    setSelectedId(card.id);
    setRefillDraft({ items: [{ productId: card.id, qty: '' }], notice: '', openModal: true });
    setSection('inventory');
  }

  function actions(card) {
    return [
      { label: isEn ? 'View Product' : 'عرض الصنف', icon: Eye, onClick: () => openDetails(card) },
      { label: isEn ? 'Print QR Labels' : 'طباعة ملصقات QR', icon: QrCode, onClick: () => openSingleLabelAction(card) },
      { label: isEn ? 'Add Batch' : 'إضافة دفعة', icon: Plus, onClick: () => openIntake(card) },
      ...(role !== 'stores' ? [{ label: isEn ? 'Refill Request' : 'طلب تعبئة', icon: Package, onClick: () => openRefill(card) }] : []),
      { label: isEn ? 'Request Edit' : 'طلب تعديل', icon: Pencil, onClick: () => openEdit(card) },
      { label: isEn ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => openTransfer(card) },
    ];
  }

  function returnToProducts() {
    setSection('products');
    setNotice(isEn ? 'Returned to products with your filters preserved.' : 'رجعت لنفس البحث والفلاتر.');
  }

  function changeRole(value) {
    setRole(value);
    setSection('products');
    setIntakeOpen(false);
    setEditOpen(false);
    setDetailOpen(false);
    setRefillDraft({ items: [], notice: '' });
    setBatchReviewOpen(false);
    setSinglePrintProduct(null);
    setTransferOpen(false);
    setNotice('');
    setLocationFilter('');
  }

  function jumpToPos() {
    if (role !== 'branch') setRole('branch');
    setSection('pos');
    setNotice('');
  }

  function submit(event) {
    event.preventDefault();
    const id = submitIntake(draft, role);
    const qrSuffix = draft.enableQr
      ? (isEn ? ` Shared QR enabled (${qrCodeFor(draft.productId || 'DA-601')}).` : ` مع تفعيل رمز QR المشترك (${qrCodeFor(draft.productId || 'DA-601')}).`)
      : (isEn ? ' QR skipped.' : ' بدون رمز QR.');
    if (draft.enableQr && draft.productId) {
      setQueuedQty(draft.productId, Number(draft.qrLabelQty || draft.quantity || 1));
    }
    setNotice(
      (role === 'branch'
        ? (isEn ? `Request ${id} sent for review.` : `انرسل الطلب ${id} للمراجعة، الرصيد ما تغيّر بعد.`)
        : (isEn ? `Added ${draft.quantity} unit(s) to selected location.` : `انضافت ${quantityLabel(draft.quantity)} للموقع المحدد.`)) + qrSuffix,
    );
    setIntakeOpen(false);
  }

  function submitEdit(event) {
    event.preventDefault();
    const id = submitModification(selected.id, proposal, role);
    setEditOpen(false);
    setNotice(
      isEn
        ? `Edit request ${id} submitted. Price and photos update after approval.`
        : `انرسل طلب التعديل ${id}. السعر والصور المشتركة بيتغيّروا بعد الاعتماد.`,
    );
  }

  function publicationControls(card) {
    return (
      <div className={styles.visibilityList}>
        {sites.map((site) => {
          const storeVisible = storePublished[site] !== false;
          const key = `${card.id}:${site}`;
          const productVisible = productPublished[card.id] !== false;
          return (
            <VisibilitySwitch
              key={site}
              lang={lang}
              label={displaySite(site, lang)}
              name={isEn
                ? `Online visibility of ${displayName(card, lang)} from ${displaySite(site, lang)}`
                : `ظهور ${displayName(card, lang)} من ${displaySite(site, lang)} أونلاين`}
              checked={productVisible && storeVisible && published[key] !== false}
              disabled={!productVisible || !storeVisible}
              disabledText={!productVisible
                ? (isEn ? 'Product hidden' : 'الصنف مخفي بالكامل')
                : (isEn ? 'Store hidden' : 'المتجر مخفي بالكامل')}
              onChange={() => setPublished((current) => ({ ...current, [key]: current[key] === false }))}
            />
          );
        })}
      </div>
    );
  }

  function productVisibilityControl(card, iconOnly = false) {
    const visible = productPublished[card.id] !== false;
    return (
      <VisibilitySwitch
        lang={lang}
        iconOnly={iconOnly}
        label={visible ? (isEn ? 'Hide Product' : 'إخفاء المنتج') : (isEn ? 'Show Product' : 'إظهار المنتج')}
        name={isEn ? `Online visibility of ${displayName(card, lang)}` : `ظهور ${displayName(card, lang)} أونلاين`}
        checked={visible}
        onChange={() => setProductPublished((current) => ({ ...current, [card.id]: current[card.id] === false }))}
      />
    );
  }

  const navEnLabels = {
    dashboard: 'Dashboard',
    products: 'Products',
    pos: 'In-Store POS',
    inventory: 'Inventory',
    orders: 'Orders',
    reports: 'Reports',
    reviews: 'Reviews',
    'marketing-scene': 'Marketing Scene',
    notifications: 'Notifications',
    messages: 'Messages',
    profile: 'Profile',
  };
  const nav = [
    ...menuItems.slice(0, 2),
    { id: 'pos', icon: 'orders', label: 'بيع حضوري' },
    ...menuItems.slice(2),
  ]
    .filter((item) => (role !== 'branch' || item.id !== 'inventory') && !(role === 'branch' && item.id === 'marketing-scene'))
    .map((item) => ({ ...item, label: isEn ? (navEnLabels[item.id] || item.label) : item.label }));

  const sectionLinks =
    role === 'branch'
      ? [
          ['products', isEn ? 'Products' : 'المنتجات'],
          ['inventory', isEn ? 'Inventory' : 'المخزون'],
          ['transfers', isEn ? 'Transfers' : 'التحويلات'],
          ['myRequests', isEn ? 'My Requests' : 'طلباتي'],
        ]
      : role === 'online'
      ? [
          ['products', isEn ? 'Products' : 'المنتجات'],
          ['inventory', isEn ? 'Inventory' : 'المخزون'],
          ['transfers', isEn ? 'Transfers' : 'التحويلات'],
          ['requests', isEn ? 'Review Requests' : 'مراجعة الطلبات'],
          ['myRequests', isEn ? 'My Requests' : 'طلباتي'],
        ]
      : [
          ['products', isEn ? 'Products' : 'المنتجات'],
          ['inventory', isEn ? 'Inventory & Warehouse' : 'المخزون والمستودع'],
          ['transfers', isEn ? 'Transfers' : 'التحويلات'],
          ['requests', isEn ? 'Review Requests' : 'مراجعة الطلبات'],
        ];

  const headers = [
    { key: 'image', label: isEn ? 'Photo' : 'الصورة', render: (_, card) => <img className={styles.thumb} src={prototypePhoto(card)} alt={displayName(card, lang)} /> },
    {
      key: 'name',
      label: isEn ? 'Product' : 'اسم المنتج',
      render: (_, card) => (
        <button className={styles.productName} onClick={() => { setSelectedId(card.id); setDetailOpen(true); }}>
          <strong>{displayName(card, lang)}</strong>
          <small dir="ltr">{card.id} · {qrCodeFor(card.id)}</small>
        </button>
      ),
    },
    ...(canPublish
      ? [
          {
            key: 'store',
            label: isEn ? 'Store' : 'المتجر',
            render: (_, card) => currentLocation
              ? displaySite(currentLocation, lang)
              : (
                  <div className={styles.siteList}>
                    {sites
                      .filter((site) => card.locations?.includes(site) || card.stockByLocation[site] > 0)
                      .map((site) => (
                        <span key={site}>
                          <span>{displaySite(site, lang)}</span>
                          <b>{displayCount(card.stockByLocation[site] || 0, lang)}</b>
                        </span>
                      ))}
                  </div>
                ),
          },
        ]
      : []),
    { key: 'category', label: isEn ? 'Category' : 'التصنيف', render: (_, card) => <Badge text={displayCategory(card, lang)} variant="gold" /> },
    { key: 'price', label: isEn ? 'Price' : 'السعر', render: (value) => displayMoney(value, lang) },
    {
      key: 'stock',
      label: isEn ? 'Stock' : 'المخزون',
      render: (_, card) => (isEn ? `${physical(card)} pcs` : quantityLabel(physical(card))),
    },
    {
      key: 'status',
      label: isEn ? 'Status' : 'الحالة',
      render: (_, card) => (
        <Badge
          text={physical(card) > 0 ? (isEn ? 'Active' : 'نشط') : (isEn ? 'Out of stock' : 'نافد المخزون')}
          variant={physical(card) > 0 ? 'success' : 'danger'}
        />
      ),
    },
    ...(canPublish ? [{ key: 'publication', label: isEn ? 'Online' : 'الظهور أونلاين', render: (_, card) => productVisibilityControl(card, true) }] : []),
    {
      key: 'actions',
      label: isEn ? 'Actions' : 'إجراءات',
      render: (_, card) => (
        <div className={qrStyles.rowActionsCluster}>
          <button
            type="button"
            className={`${qrStyles.quickQrIconBtn} ${labelQueue[card.id] ? qrStyles.quickQrIconBtnActive : ''}`}
            aria-pressed={Boolean(labelQueue[card.id])}
            title={labelQueue[card.id]
              ? (isEn ? 'Selected for QR printing (click to remove)' : 'محدّد لطباعة QR (اضغط للإلغاء)')
              : (isEn ? 'Select for QR label printing' : 'تحديد لطباعة ملصقات QR')}
            aria-label={(isEn ? 'Toggle QR print selection for ' : 'تحديد طباعة QR لـ ') + displayName(card, lang)}
            onClick={() => toggleRowSelection(card.id)}
          >
            <QrCode size={16} aria-hidden="true" />
          </button>
          <ActionMenu actions={actions(card)} lang={lang} />
        </div>
      ),
    },
  ];

  const resetFilters = () => {
    setSearch('');
    setCategory('');
    setStatus('');
    setPrice('');
    setLocationFilter('');
  };

  return (
    <div className={`${shell.layout} ${qrStyles.prototypeRoot}`} data-theme={theme} dir={isEn ? 'ltr' : 'rtl'}>
      <Sidebar
        activePage={section === 'pos' ? 'pos' : section === 'inventory' ? 'inventory' : 'products'}
        lang={lang}
        prototypeItems={nav}
        onNavigate={(key) => {
          setMobile(false);
          if (key === 'pos') jumpToPos();
          else if (key === 'products' || key === 'inventory') setSection(key);
          else setNotice(isEn ? 'This section is outside the Products, Restock & Review prototype scope.' : 'هالقسم خارج نطاق نموذج إدارة المنتجات وطلبات التعبئة ومراجعة الطلبات.');
        }}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        mobileOpen={mobile}
        onMobileClose={() => setMobile(false)}
      />

      <div className={shell.body}>
        <header className={styles.topbar}>
          <button className={styles.mobileMenu} aria-label={isEn ? 'Open menu' : 'فتح القائمة'} onClick={() => setMobile(true)}>
            <Menu size={22} />
          </button>
          <strong>{section === 'pos' ? (isEn ? 'In-Store Sale (POS A)' : 'البيع الحضوري A') : (isEn ? 'Products Management A' : 'إدارة المنتجات A')}</strong>
          <div className={qrStyles.topbarControls}>
            <div className={qrStyles.roleSelectWrap}>
              <select
                className={qrStyles.roleSelect}
                aria-label={isEn ? 'Current role' : 'الدور الحالي'}
                value={role}
                onChange={(event) => changeRole(event.target.value)}
              >
                {Object.entries(ROLE_LABELS[lang]).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              <ChevronDown size={14} className={qrStyles.roleSelectChevron} aria-hidden="true" />
            </div>
            <button
              type="button"
              className={qrStyles.controlPill}
              onClick={() => setLang((current) => (current === 'ar' ? 'en' : 'ar'))}
              aria-label={isEn ? 'Switch language to Arabic' : 'التبديل إلى الإنكليزية'}
            >
              <Globe size={14} aria-hidden="true" />
              <span>{isEn ? 'العربية' : 'English'}</span>
            </button>
            <button
              type="button"
              className={qrStyles.controlPill}
              onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
              aria-label={isEn ? 'Toggle light/dark theme' : 'تبديل المظهر الفاتح والداكن'}
            >
              {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
              <span>{theme === 'dark' ? (isEn ? 'Light' : 'فاتح') : (isEn ? 'Dark' : 'داكن')}</span>
            </button>
            <span>{isEn ? 'Damascene Art' : 'الفن الدمشقي'}</span>
          </div>
        </header>

        <main id="main-content" className={`${shell.content} ${styles.content}`}>
          {/* Prototype Dual-Experience Switcher Bar (Laptop POS A / Split Live / 390x844 Phone) */}
          <div className={pairStyles.prototypePreviewBar} role="region" aria-label={isEn ? 'Phone pairing prototype preview controls' : 'أدوات معاينة نموذج ربط هواتف الموظفين'}>
            <div className={pairStyles.previewModeGroup} role="group" aria-label={isEn ? 'Preview mode' : 'وضع المعاينة'}>
              <button
                type="button"
                className={pairStyles.previewModeBtn}
                aria-pressed={previewMode === 'laptop'}
                onClick={() => handleSwitchPreviewMode('laptop')}
              >
                <Monitor size={14} aria-hidden="true" />
                <span>{isEn ? 'Laptop POS A' : 'شاشة اللابتوب'}</span>
              </button>
              <button
                type="button"
                className={pairStyles.previewModeBtn}
                aria-pressed={previewMode === 'split'}
                onClick={() => handleSwitchPreviewMode('split')}
              >
                <Columns2 size={14} aria-hidden="true" />
                <span>{isEn ? 'Live Split: Laptop + Phone' : 'معاينة مشتركة: لابتوب + هاتف'}</span>
              </button>
              <button
                type="button"
                className={pairStyles.previewModeBtn}
                aria-pressed={previewMode === 'phone'}
                onClick={() => handleSwitchPreviewMode('phone')}
              >
                <Smartphone size={14} aria-hidden="true" />
                <span>{isEn ? 'Phone Scanner (390×844)' : 'شاشة الهاتف (390×844)'}</span>
              </button>
            </div>

            <div className={pairStyles.previewSimTools}>
              <button
                type="button"
                className={`${pairStyles.simToggleChip} ${laptopLoggedOut ? pairStyles.simToggleChipActive : ''}`}
                aria-pressed={laptopLoggedOut}
                onClick={() => setLaptopLoggedOut((prev) => !prev)}
              >
                {laptopLoggedOut ? <LogIn size={13} aria-hidden="true" /> : <LogOut size={13} aria-hidden="true" />}
                <span>
                  {laptopLoggedOut
                    ? (isEn ? 'Sign Back In (Laptop)' : 'إعادة تسجيل الدخول')
                    : (isEn ? 'Simulate Daily Logout' : 'محاكاة تسجيل خروج يومي')}
                </span>
              </button>
              <a
                href={`/?prototype=qr-phone-scanner&lang=${lang}&theme=${theme}`}
                target="_blank"
                rel="noreferrer"
                className={pairStyles.simToggleChip}
                style={{ textDecoration: 'none' }}
              >
                <Smartphone size={13} aria-hidden="true" />
                <span>{isEn ? 'Open Phone Tab' : 'فتح الهاتف بتبويب مستقل'}</span>
              </a>
            </div>
          </div>

          {laptopLoggedOut && previewMode !== 'phone' && (
            <div className={pairStyles.loggedOutBanner} role="status">
              <div className={pairStyles.loggedOutBannerMain}>
                <LogOut size={18} aria-hidden="true" />
                <div>
                  <strong>{isEn ? 'Laptop daily logout simulated' : 'تمت محاكاة تسجيل الخروج اليومي من اللابتوب'}</strong>
                  <p>
                    {isEn
                      ? `All ${pairedPhones.length} paired phone(s) keep their 7-day pairing saved, while incoming scans are safely rejected until the manager signs back in and opens POS A.`
                      : `يبقى الربط الأسبوعي (7 أيام) محفوظاً للهواتف المقترنة (${pairedPhones.length})، وتُرفض المسوحات بأمان حتى يعود المدير ويدخل إلى «البيع الحضوري».`}
                  </p>
                </div>
              </div>
              <Button size="sm" icon={LogIn} onClick={() => setLaptopLoggedOut(false)}>
                {isEn ? 'Sign Back In' : 'إعادة الدخول للوحة'}
              </Button>
            </div>
          )}

          {previewMode === 'phone' ? (
            <div className={pairStyles.phoneOnlyStage}>
              <EmployeePhoneScannerPrototype
                lang={lang}
                locationName={displaySite('الميدان', lang)}
                products={posBranchProducts}
                pairedPhones={pairedPhones}
                activePhoneId={activePreviewPhoneId}
                onSelectPhone={setActivePreviewPhoneId}
                laptopReadiness={effectiveLaptopReadiness}
                onScanFromPhone={handleScanFromPhone}
                onToggleCameraPause={handleTogglePhoneCameraPause}
                onEndPairing={handleDisconnectPhone}
                onRequestPairFromLaptop={() => {
                  handleSwitchPreviewMode('split');
                  setSection('pos');
                  openPairModal();
                }}
                cartQuantities={posCartQuantities}
              />
            </div>
          ) : null}

          <div className={previewMode === 'split' ? pairStyles.splitWorkbench : undefined} hidden={previewMode === 'phone'}>
          <div className={previewMode === 'split' ? pairStyles.splitLaptopPane : undefined}>
          <header className={original.pageHeader}>
            <div className={original.headerTitleBlock}>
              <div className={original.headerIcon}>
                {section === 'pos' ? <ScanLine size={32} /> : <Package size={32} />}
              </div>
              <div>
                <h1 className={original.pageTitle}>
                  {section === 'pos' ? (isEn ? 'In-Store Sale (POS)' : 'البيع الحضوري') : (isEn ? 'Products Management' : 'إدارة المنتجات')}
                </h1>
                <p className={original.pageSubtitle}>
                  {section === 'pos'
                    ? (isEn ? 'In-store cash sale, physical QR scanner & mobile camera' : 'تسجيل البيع الحضوري ومسح QR وإصدار الفاتورة')
                    : canPublish
                    ? (isEn ? 'Manage products, shared QR labels & stock across all stores' : 'عرض وتتبع منتجات كل المتاجر والمستودع وملصقات QR')
                    : (isEn ? `Manage products & QR labels for ${displaySite(ownLocation, lang)}` : `عرض وتتبع منتجات ${displaySite(ownLocation, lang)} وملصقات QR`)}
                </p>
              </div>
            </div>
            {section === 'products' && (
              <div className={original.headerActions}>
                <div className={original.viewToggle}>
                  <Button size="sm" variant={view === 'table' ? 'primary' : 'ghost'} icon={List} aria-label={isEn ? 'Table view' : 'عرض الجدول'} onClick={() => setView('table')} />
                  <Button size="sm" variant={view === 'grid' ? 'primary' : 'ghost'} icon={Grid2X2} aria-label={isEn ? 'Grid view' : 'عرض الشبكة'} onClick={() => setView('grid')} />
                </div>
                <Button icon={Plus} onClick={() => openIntake(null, 'new')}>
                  {isEn ? 'Add Product' : 'إضافة منتج'}
                </Button>
              </div>
            )}
            {section === 'pos' && (
              <div className={original.headerActions}>
                <Button variant="outline" icon={isEn ? ArrowLeft : ArrowRight} onClick={returnToProducts}>
                  {isEn ? 'Back to Products' : 'رجوع للمنتجات'}
                </Button>
              </div>
            )}
          </header>

          {section !== 'pos' && (
            <nav className={styles.workbench} aria-label={isEn ? 'Products workspace tabs' : 'أقسام إدارة المنتجات'}>
              {sectionLinks.map(([key, label]) => {
                const Icon = ({ products: Package, labels: QrCode, requests: ClipboardList, myRequests: ClipboardList, transfers: Truck, inventory: Package })[key] || Package;
                return (
                  <button key={key} type="button" aria-current={section === key ? 'page' : undefined} onClick={() => setSection(key)}>
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </nav>
          )}

          {notice && <p className={styles.notice} role="status">{notice}</p>}

          {/* Products Section */}
          <div hidden={section !== 'products'}>
            <FilterBar
              lang={lang}
              resetIcon={RotateCcw}
              className={`${styles.filters} ${!canPublish ? styles.ownSiteFilters : ''}`}
              filters={[
                { type: 'search', label: isEn ? 'Search' : 'البحث', placeholder: isEn ? 'Search name or QR...' : 'بحث عن منتج أو رمز QR...', value: search, onChange: setSearch },
                ...(canPublish
                  ? [{ type: 'select', label: isEn ? 'Store' : 'المتجر', value: locationFilter, onChange: setLocationFilter, options: sites.map((name) => ({ value: name, label: displaySite(name, lang) })) }]
                  : []),
                {
                  type: 'select',
                  label: isEn ? 'Category' : 'التصنيف',
                  value: category,
                  onChange: setCategory,
                  options: [
                    { value: 'خشب مطعّم', label: isEn ? 'Inlaid Wood' : 'خشب مطعّم' },
                    { value: 'نحاسيات', label: isEn ? 'Brassware' : 'نحاسيات' },
                    { value: 'زجاج منفوخ', label: isEn ? 'Blown Glass' : 'زجاج منفوخ' },
                  ],
                },
                {
                  type: 'select',
                  label: isEn ? 'Status' : 'الحالة',
                  value: status,
                  onChange: setStatus,
                  options: [
                    { value: 'active', label: isEn ? 'Active' : 'نشط' },
                    { value: 'empty', label: isEn ? 'Out of stock' : 'نافد المخزون' },
                  ],
                },
                {
                  type: 'select',
                  label: isEn ? 'Price' : 'السعر',
                  value: price,
                  onChange: setPrice,
                  options: [
                    { value: 'low', label: isEn ? 'Under $200' : 'أقل من 200 $' },
                    { value: 'high', label: isEn ? '$200+' : '200 $ وأكثر' },
                  ],
                },
              ]}
              onReset={resetFilters}
              activeCount={[search, category, status, price, locationFilter].filter(Boolean).length}
            />

            {/* Minimal 1-Line Selection Bar — count on start, Review/Print popup button + Clear X on end */}
            {queuedItems.length > 0 && (
              <section className={qrStyles.selectionBarSlim} aria-label={isEn ? 'Selected products for QR label printing' : 'الأصناف المحدّدة لطباعة ملصقات QR'}>
                <div className={qrStyles.selectionBarSummary}>
                  <QrCode size={18} color="#C8A45A" aria-hidden="true" />
                  <strong>
                    {isEn
                      ? `${pluralProducts(queuedItems.length, 'en')} selected for QR labels`
                      : `محدّد ${pluralProducts(queuedItems.length, 'ar')} لطباعة ملصقات QR`}
                  </strong>
                </div>
                <div className={qrStyles.selectionBarActions}>
                  <Button size="sm" icon={Printer} onClick={() => setBatchReviewOpen(true)}>
                    {isEn ? `Review & Print (${queuedItems.length})` : `مراجعة وطباعة (${displayCount(queuedItems.length, lang)})`}
                  </Button>
                  <button
                    type="button"
                    className={qrStyles.selectionClearBtn}
                    title={isEn ? 'Clear all selected products' : 'إلغاء تحديد جميع المنتجات'}
                    aria-label={isEn ? 'Clear all selected products' : 'إلغاء تحديد جميع المنتجات'}
                    onClick={() => setLabelQueue({})}
                  >
                    <X size={15} />
                  </button>
                </div>
              </section>
            )}

            <div className={`${original.tableCard} ${styles.catalogTable}`}>
              {view === 'table' ? (
                <DataTable
                  lang={lang}
                  headers={headers}
                  rows={filtered}
                  pagination={{ page: 1, pageSize: 10, total: filtered.length, onPageChange: () => {}, onPageSizeChange: () => {} }}
                />
              ) : (
                <div className={original.productGrid}>
                  {filtered.map((card) => (
                    <article className={`${original.productCard} ${selectedId === card.id ? styles.selectedCard : ''}`} key={card.id}>
                      <button className={styles.cardPhoto} aria-label={displayName(card, lang)} onClick={() => { setSelectedId(card.id); setDetailOpen(true); }}>
                        <img src={prototypePhoto(card)} alt={displayName(card, lang)} />
                        <Badge
                          text={physical(card) > 0 ? (isEn ? 'Active' : 'نشط') : (isEn ? 'Out of stock' : 'نافد المخزون')}
                          variant={physical(card) > 0 ? 'success' : 'danger'}
                        />
                      </button>
                      <div className={original.cardContent}>
                        <h3 className={original.cardName}>{displayName(card, lang)}</h3>
                        <div className={original.cardMeta}>
                          <Badge text={displayCategory(card, lang)} variant="gold" />
                          <strong>{displayMoney(card.price, lang)}</strong>
                        </div>
                        <div className={original.cardFooter}>
                          <span>{isEn ? `Stock: ${physical(card)}` : `المخزون: ${quantityLabel(physical(card))}`}</span>
                          <div className={qrStyles.rowActionsCluster}>
                            <button
                              type="button"
                              className={`${qrStyles.quickQrIconBtn} ${labelQueue[card.id] ? qrStyles.quickQrIconBtnActive : ''}`}
                              aria-pressed={Boolean(labelQueue[card.id])}
                              aria-label={(isEn ? 'Toggle QR print selection for ' : 'تحديد طباعة QR لـ ') + displayName(card, lang)}
                              title={labelQueue[card.id]
                                ? (isEn ? 'Selected for QR printing (click to remove)' : 'محدّد لطباعة QR (اضغط للإلغاء)')
                                : (isEn ? 'Select for QR label printing' : 'تحديد لطباعة ملصقات QR')}
                              onClick={() => toggleRowSelection(card.id)}
                            >
                              <QrCode size={16} aria-hidden="true" />
                            </button>
                            <ActionMenu actions={actions(card)} lang={lang} />
                          </div>
                        </div>
                        {canPublish && (
                          <section className={styles.cardPublication} aria-label={displayName(card, lang)}>
                            <h4>{isEn ? 'Online Visibility' : 'الظهور أونلاين'}</h4>
                            {productVisibilityControl(card)}
                          </section>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {canPublish && (
              <section className={styles.publication} aria-label={isEn ? 'Store online visibility' : 'ظهور منتجات المتاجر أونلاين'}>
                <div className={styles.publicationHeading}>
                  <div>
                    <h2>{isEn ? 'Store Online Visibility' : 'ظهور منتجات المتاجر أونلاين'}</h2>
                    <p>{isEn ? 'Hiding a store hides all its products online while preserving per-item settings.' : 'إخفاء متجر هون بيخفي كل منتجاته أونلاين، وبيحافظ على إعدادات كل صنف.'}</p>
                  </div>
                  <Eye size={22} aria-hidden="true" />
                </div>
                <div className={styles.storeSwitches}>
                  {sites.map((site) => (
                    <VisibilitySwitch
                      key={site}
                      lang={lang}
                      label={displaySite(site, lang)}
                      name={isEn
                        ? `Online visibility for all ${displaySite(site, lang)} products`
                        : `ظهور كل منتجات ${displaySite(site, lang)} أونلاين`}
                      checked={storePublished[site] !== false}
                      onChange={() => setStorePublished((current) => ({ ...current, [site]: current[site] === false }))}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Other preserved workbench tabs */}
          <div hidden={section !== 'requests'}>{review}</div>
          <div hidden={section !== 'myRequests'}>{myRequestsView}</div>

          <div hidden={section !== 'transfers'}>
            <StockTransfersPrototype
              lang={lang}
              creationDraft={transferDraft}
              onCreationDraftChange={setTransferDraft}
              creationOpen={transferOpen}
              onCreationOpenChange={setTransferOpen}
              role={role}
              catalogCards={catalogCards}
              updateLocationStock={updateLocationStock}
              sharedTransfers={transfers}
              onTransfersChange={setTransfers}
              onReceiptConfirmed={recordTransferReceipt}
              allocateTransferId={allocateTransferId}
              onResetCatalog={resetCatalog}
            />
          </div>

          <div hidden={section !== 'pos'}>
            <PosPrototypePage
              active={section === 'pos'}
              lang={lang}
              products={posBranchProducts}
              locationName={displaySite('الميدان', lang)}
              phonePairing={phonePairingProp}
              onSale={(lines) => {
                for (const line of lines) {
                  const card = catalogCards.find((c) => c.id === line.productId);
                  if (card) {
                    updateLocationStock(card.id, { ...card.stockByLocation, الميدان: card.stockByLocation.الميدان - line.quantity });
                  }
                }
              }}
            />
          </div>

          <BranchInventoryPrototype
            active={section === 'inventory'}
            role={role}
            lang={lang}
            cards={catalogCards}
            location={ownLocation}
            refillDraft={refillDraft}
            setRefillDraft={setRefillDraft}
            onSubmitRestock={submitRestock}
            onOpenMyRequests={() => setSection('myRequests')}
            openProduct={(card) => { setSelectedId(card.id); setDetailOpen(true); }}
          />

          {/* Add Product Dialog with Approved Optional Shared QR */}
          <ProductIntakeDialogPrototype
            open={intakeOpen}
            setOpen={setIntakeOpen}
            draft={draft}
            setDraft={setDraft}
            selected={catalogCards.find((card) => card.id === draft.productId)}
            role={role}
            submit={submit}
            lang={lang}
          />

          {/* Single-Product Quick Print Modal */}
          <Modal
            isOpen={Boolean(singlePrintProduct)}
            onClose={() => setSinglePrintProduct(null)}
            title={isEn ? 'Print Single-Product QR Labels' : 'طباعة ملصقات QR لصنف واحد'}
            size="md"
            footer={singlePrintProduct && (
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', width: '100%' }}>
                <Button variant="outline" icon={Printer} onClick={() => printLabelsSheet({ items: [{ card: singlePrintProduct, qty: singlePrintQty }], format: labelFormat, lang })}>{isEn ? 'Print' : 'طباعة'}</Button>
                <Button icon={Download} onClick={() => { handleDownloadPdf([{ card: singlePrintProduct, qty: singlePrintQty }]); setSinglePrintProduct(null); }}>
                  {isEn ? 'Download PDF' : 'تنزيل PDF للمطبعة'}
                </Button>
              </div>
            )}
          >
            {singlePrintProduct && (
              <div style={{ display: 'grid', gap: '16px' }}>
                <div className={qrStyles.qrTabPreviewCard}>
                  <QrCodeSvg value={qrCodeFor(singlePrintProduct.id)} size={86} />
                  <div className={qrStyles.inlineQrMeta}>
                    <div className={qrStyles.inlineQrTitleRow}>
                      <strong>{displayName(singlePrintProduct, lang)}</strong>
                      <span className={qrStyles.qrCodeBadge} dir="ltr">{qrCodeFor(singlePrintProduct.id)}</span>
                    </div>
                    <strong>{displayMoney(singlePrintProduct.price, lang)}</strong>
                    <small style={{ color: 'var(--color-text-secondary)' }}>{isEn ? 'Shared QR across all units of this item' : 'رمز QR واحد مشترك لكل وحدات هذا الصنف'}</small>
                  </div>
                </div>
                <div className={qrStyles.sheetToolbar}>
                  <div
                    role="group"
                    aria-label={isEn ? 'Number of labels' : 'عدد الملصقات'}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 600 }}
                  >
                    <span>{isEn ? 'Number of labels:' : 'عدد الملصقات:'}</span>
                    <div className={qrStyles.miniStepper}>
                      <button
                        type="button"
                        aria-label={isEn ? 'Decrease label count' : 'إنقاص عدد الملصقات'}
                        onClick={() => setSinglePrintQty((q) => Math.max(1, q - 1))}
                      >
                        <Minus size={14} aria-hidden="true" />
                      </button>
                      <span>{displayCount(singlePrintQty, lang)}</span>
                      <button
                        type="button"
                        aria-label={isEn ? 'Increase label count' : 'زيادة عدد الملصقات'}
                        onClick={() => setSinglePrintQty((q) => Math.min(200, q + 1))}
                      >
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className={qrStyles.formatPills}>
                    <button type="button" aria-pressed={labelFormat === 'a4'} onClick={() => setLabelFormat('a4')}>A4</button>
                    <button type="button" aria-pressed={labelFormat === 'thermal'} onClick={() => setLabelFormat('thermal')}>{isEn ? 'Thermal' : 'حراري'}</button>
                  </div>
                </div>
              </div>
            )}
          </Modal>

          {/* Batch Multi-Product Review & Print Modal (opened from slim bar in Variant A) */}
          <Modal
            isOpen={batchReviewOpen}
            onClose={() => setBatchReviewOpen(false)}
            title={isEn ? `Print Batch QR Labels (${totalQueuedLabels})` : `طباعة ملصقات QR لعدة أصناف (${displayCount(totalQueuedLabels, lang)} ملصق)`}
            size="md"
            footer={(
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap' }}>
                <div className={qrStyles.formatPills}>
                  <button type="button" aria-pressed={labelFormat === 'a4'} onClick={() => setLabelFormat('a4')}>A4</button>
                  <button type="button" aria-pressed={labelFormat === 'thermal'} onClick={() => setLabelFormat('thermal')}>{isEn ? 'Thermal 50×30' : 'حراري 50×30'}</button>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <Button variant="outline" icon={Printer} disabled={!queuedItems.length} onClick={() => printLabelsSheet({ items: queuedItems, format: labelFormat, lang })}>
                    {isEn ? 'Print' : 'طباعة'}
                  </Button>
                  <Button icon={Download} disabled={!queuedItems.length} onClick={() => { handleDownloadPdf(queuedItems); setBatchReviewOpen(false); }}>
                    {isEn ? 'Download Print PDF' : 'تنزيل PDF للمطبعة'}
                  </Button>
                </div>
              </div>
            )}
          >
            <div className={qrStyles.pickerList} style={{ maxHeight: '52vh', overflowY: 'auto' }}>
              {queuedItems.map(({ card, qty }) => (
                <div key={card.id} className={qrStyles.pickerRow}>
                  <div className={qrStyles.pickerRowInfo}>
                    <QrCodeSvg value={qrCodeFor(card.id)} size={48} />
                    <div className={qrStyles.inlineQrMeta} style={{ minWidth: 0, gap: '4px' }}>
                      <div className={qrStyles.inlineQrTitleRow}>
                        <strong>{displayName(card, lang)}</strong>
                        <span className={qrStyles.qrCodeBadge} dir="ltr">{qrCodeFor(card.id)}</span>
                      </div>
                      <small style={{ color: 'var(--color-text-secondary)' }}>{displayMoney(card.price, lang)}</small>
                    </div>
                  </div>
                  <div className={qrStyles.miniStepper}>
                    <button
                      type="button"
                      aria-label={isEn ? `Decrease label count for ${displayName(card, lang)}` : `إنقاص عدد الملصقات لـ ${displayName(card, lang)}`}
                      onClick={() => setQueuedQty(card.id, qty - 1)}
                    >
                      <Minus size={14} aria-hidden="true" />
                    </button>
                    <span>{displayCount(qty, lang)}</span>
                    <button
                      type="button"
                      aria-label={isEn ? `Increase label count for ${displayName(card, lang)}` : `زيادة عدد الملصقات لـ ${displayName(card, lang)}`}
                      onClick={() => setQueuedQty(card.id, qty + 1)}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
              {!queuedItems.length && (
                <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', padding: '16px' }}>
                  {isEn ? 'No products selected for label printing.' : 'لا توجد أصناف محدّدة حالياً للطباعة.'}
                </p>
              )}
            </div>
          </Modal>

          {/* Product Details Modal */}
          <Modal isOpen={detailOpen} onClose={() => setDetailOpen(false)} title={displayName(selected, lang)} size={canPublish ? 'xl' : 'lg'}>
            <div className={styles.detail}>
              <div className={styles.detailPhoto}>
                <img src={detailImages[activeDetailImageIndex]?.src || prototypePhoto(selected)} alt={displayName(selected, lang)} />
                {detailImages.length > 1 && (
                  <div className={styles.detailGallery} aria-label={isEn ? 'Product photo gallery' : 'معرض صور الصنف'}>
                    {detailImages.map((image, index) => (
                      <button key={image.label} type="button" aria-pressed={activeDetailImageIndex === index} onClick={() => setDetailImageSelection({ productId: selected.id, index })}>
                        {image.label}
                      </button>
                    ))}
                  </div>
                )}
                <span dir="ltr">{selected?.id} · {qrCodeFor(selected?.id)}</span>
              </div>
              <div className={styles.detailInfo}>
                <Badge text={displayCategory(selected, lang)} variant="gold" />
                <p className={styles.detailDescription}>{displayDetails(selected, lang)}</p>
                <div className={styles.detailPrice}>
                  <span>{isEn ? 'Base Price' : 'السعر الأساسي'}</span>
                  <strong>{displayMoney(selected?.price, lang)}</strong>
                </div>
                <section className={styles.detailStock}>
                  <h3>{canPublish ? (isEn ? 'Stock by Store' : 'الأرصدة حسب المتجر') : (isEn ? 'Branch Stock' : 'رصيد الفرع')}</h3>
                  <dl>
                    {(canPublish ? sites : [ownLocation]).map((site) => (
                      <div key={site}>
                        <dt>{displaySite(site, lang)}</dt>
                        <dd>{isEn ? `${selected.stockByLocation[site] || 0} pcs` : quantityLabel(selected.stockByLocation[site] || 0)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                {canPublish && (
                  <section className={styles.detailPublication}>
                    <h3>{isEn ? 'Online Visibility by Store' : 'ظهور المنتج أونلاين حسب المتجر'}</h3>
                    {publicationControls(selected)}
                  </section>
                )}
              </div>
            </div>
            <div className={styles.detailActions}>
              {actions(selected).slice(1).map((action) => (
                <Button key={action.label} variant="outline" icon={action.icon} onClick={() => { setDetailOpen(false); action.onClick(); }}>
                  {action.label}
                </Button>
              ))}
              {canPublish && <div className={styles.detailGlobalVisibility}>{productVisibilityControl(selected)}</div>}
            </div>
          </Modal>

          {/* Edit Request Modal */}
          <Modal
            isOpen={editOpen}
            onClose={() => setEditOpen(false)}
            title={`${isEn ? 'Request Edit' : 'طلب تعديل'}: ${displayName(selected, lang)}`}
            size="lg"
            footer={(
              <div className={intakeStyles.formFooter}>
                <span>
                  {proposal.sceneImage && proposal.includeMarketingScene
                    ? (isEn ? 'The scene will appear in the product gallery after approval.' : 'سيظهر المشهد في معرض الصنف بعد اعتماد التعديل.')
                    : (isEn ? 'Edits are reviewed before updating the shared product card.' : 'تُراجع التعديلات قبل تحديث الصنف.')}
                </span>
                <Button type="submit" form="product-image-edit-form" icon={Send}>{isEn ? 'Submit Edit Request' : 'إرسال طلب التعديل'}</Button>
              </div>
            )}
          >
            <form id="product-image-edit-form" className={`${styles.editForm} ${intakeStyles.form}`} onSubmit={submitEdit}>
              <PrototypePhotoUpload
                lang={lang}
                image={proposal.image}
                label={isEn ? 'Proposed Photo' : 'صورة مقترحة'}
                emptyTitle={isEn ? 'Upload a new product photo' : 'ارفع صورة جديدة للصنف'}
                onChange={(image) => setProposal((current) => ({ ...current, image, sceneImage: '', includeMarketingScene: false }))}
              />
              <MarketingSceneDraftPrototype
                lang={lang}
                sourceImage={proposal.image}
                sceneImage={proposal.sceneImage}
                sampleScene={selected?.family === 'mosaic-box' ? mosaicScene : vaseScene}
                includeScene={proposal.includeMarketingScene}
                onSceneImageChange={(sceneImage) => setProposal((current) => ({ ...current, sceneImage }))}
                onIncludeSceneChange={(includeMarketingScene) => setProposal((current) => ({ ...current, includeMarketingScene }))}
              />
              <label>{isEn ? 'Product Name' : 'اسم الصنف'}<input required value={proposal.name || ''} onChange={(event) => setProposal({ ...proposal, name: event.target.value })} /></label>
              <label>{isEn ? 'Specifications' : 'المواصفات'}<textarea required value={proposal.details || ''} onChange={(event) => setProposal({ ...proposal, details: event.target.value })} /></label>
              <label>{isEn ? 'Proposed Price' : 'السعر المقترح'}<input required type="number" min="1" value={proposal.price || ''} onChange={(event) => setProposal({ ...proposal, price: event.target.value })} /></label>
            </form>
          </Modal>
          </div>

          {previewMode === 'split' && (
            <aside className={pairStyles.splitPhonePane} aria-label={isEn ? 'Employee Phone Scanner Simulator' : 'معاينة شاشة المسح على هاتف الموظف'}>
              <EmployeePhoneScannerPrototype
                lang={lang}
                locationName={displaySite('الميدان', lang)}
                products={posBranchProducts}
                pairedPhones={pairedPhones}
                activePhoneId={activePreviewPhoneId}
                onSelectPhone={setActivePreviewPhoneId}
                laptopReadiness={effectiveLaptopReadiness}
                onScanFromPhone={handleScanFromPhone}
                onToggleCameraPause={handleTogglePhoneCameraPause}
                onEndPairing={handleDisconnectPhone}
                onRequestPairFromLaptop={() => {
                  setSection('pos');
                  openPairModal();
                }}
                cartQuantities={posCartQuantities}
              />
            </aside>
          )}
          </div>

          {/* Centered Popup Modals for Phone QR Pairing & Device Management (Issue #90) */}
          <PairingQrModal
            isOpen={pairModalOpen}
            onClose={() => setPairModalOpen(false)}
            lang={lang}
            locationName={displaySite('الميدان', lang)}
            pairedPhones={pairedPhones}
            pairingSession={pairingSession}
            secondsLeft={pairingSecondsLeft}
            onRegenerate={startNewPairingSession}
            onSimulateExpire={() => setPairingSession((prev) => (prev ? { ...prev, status: 'expired', expiresAt: Date.now() - 1000 } : prev))}
            onSimulatePair={handleSimulatePair}
            onOpenManage={() => setManageModalOpen(true)}
            onOpenPhonePreview={handleOpenPhonePreview}
          />

          <PairedPhonesModal
            isOpen={manageModalOpen}
            onClose={() => setManageModalOpen(false)}
            lang={lang}
            locationName={displaySite('الميدان', lang)}
            pairedPhones={pairedPhones}
            activePreviewPhoneId={activePreviewPhoneId}
            nowMs={nowMs}
            onRenamePhone={handleRenamePhone}
            onDisconnectPhone={handleDisconnectPhone}
            onDisconnectAll={handleDisconnectAllPhones}
            onOpenPairNew={openPairModal}
            onOpenPhonePreview={handleOpenPhonePreview}
          />
        </main>
      </div>
    </div>
  );
}
