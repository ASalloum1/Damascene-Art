import { Loader2, AlertCircle, RefreshCw, Check } from 'lucide-react';
import styles from './ThemeStrip.module.css';

// Visual swatches keyed by the seven canonical theme ids documented in
// `docs/scene-generation-integration.md` §2.3. The live list of themes comes
// from GET /api/scene/themes — these gradients are decorative only and exist
// so each card renders something representative while the user picks.
//
// The gradient palettes mirror the language each theme's prompt uses in
// `SCENE_GENERATION_BUILD_SPEC.md` §6: warm beige + walnut for old Damascus,
// cream + linen, white + gray marble, brass + amber, walnut + oxblood,
// cobalt + terracotta, and charcoal-on-charcoal for the gallery spotlight.
const THEME_VISUAL_MAP = {
  old_damascus_wall: {
    background:
      'linear-gradient(135deg, #C9A57A 0%, #8E6A45 55%, #4F3722 100%)',
    accentColor: '#E2C28F',
  },
  linen_and_daylight: {
    background:
      'linear-gradient(135deg, #FBF6EC 0%, #EFE3CE 55%, #C9BCA5 100%)',
    accentColor: '#8B7E68',
  },
  polished_marble: {
    background:
      'linear-gradient(135deg, #FFFFFF 0%, #ECECEC 55%, #B7B7B7 100%)',
    accentColor: '#5C5C5C',
  },
  ottoman_brass_tray: {
    background:
      'linear-gradient(135deg, #E8C075 0%, #B07F2A 55%, #5A3A12 100%)',
    accentColor: '#F1D38A',
  },
  walnut_library_shelf: {
    background:
      'linear-gradient(135deg, #6B4530 0%, #4A2D1E 55%, #2A170E 100%)',
    accentColor: '#D7A86E',
  },
  andalusian_tile_floor: {
    background:
      'linear-gradient(135deg, #2A6BA8 0%, #1B4778 50%, #C97247 100%)',
    accentColor: '#F2E6D6',
  },
  gallery_spotlight: {
    background:
      'radial-gradient(circle at 50% 35%, #D9B978 0%, #4A4339 35%, #15130F 75%)',
    accentColor: '#E5C57F',
  },
};

function VisualSwatch({ themeId }) {
  const visual = THEME_VISUAL_MAP[themeId] || {
    background:
      'linear-gradient(135deg, #DCD2BD 0%, #B5A982 55%, #807454 100%)',
    accentColor: '#FFF',
  };
  return (
    <div
      className={styles.swatch}
      style={{ background: visual.background }}
      aria-hidden="true"
    >
      <span
        className={styles.swatchHighlight}
        style={{ background: visual.accentColor }}
      />
    </div>
  );
}

function ThemeCard({ theme, selected, onSelect, english }) {
  return (
    <button
      type="button"
      className={`${styles.card} ${selected ? styles.cardSelected : ''}`}
      onClick={() => onSelect(theme.id)}
      aria-pressed={selected}
      aria-label={english ? `Choose theme: ${theme.name_en}` : `اختيار النمط: ${theme.name_ar}`}
    >
      <VisualSwatch themeId={theme.id} />
      <span className={styles.cardLabel}>
        <span className={styles.cardLabelMain}>{english ? theme.name_en : theme.name_ar}</span>
        <span className={styles.cardLabelAlt} lang={english ? 'ar' : 'en'} dir={english ? 'rtl' : 'ltr'}>
          {english ? theme.name_ar : theme.name_en}
        </span>
      </span>
      {selected ? (
        <span className={styles.checkBadge} aria-hidden="true">
          <Check size={14} strokeWidth={2.4} />
        </span>
      ) : null}
    </button>
  );
}

function SkeletonCard() {
  return (
    <div className={styles.skeletonCard} aria-hidden="true">
      <div className={styles.skeletonSwatch} />
      <div className={styles.skeletonLabel} />
      <div className={styles.skeletonLabelSm} />
    </div>
  );
}

/**
 * ThemeStrip — grid of theme tiles (swatch above, name in the interface language below).
 *
 * Three render states:
 *   - loading: 7 skeleton cards
 *   - error:   inline message with a retry button
 *   - ready:   the live theme list as a wrapping grid, no horizontal scroll
 *
 * Props:
 *   themes           — array of { id, name_en, name_ar } from /api/scene/themes
 *   loading          — boolean, while fetching
 *   error            — string or null, last fetch error message
 *   selectedThemeId  — currently selected id (or null)
 *   onSelect         — (themeId: string) => void
 *   onRetry          — () => void; called when error → retry button is clicked
 *   english          — staff language preference (labels and messages)
 */
export default function ThemeStrip({
  themes,
  loading,
  error,
  selectedThemeId,
  onSelect,
  onRetry,
  english = false,
}) {
  if (loading) {
    return (
      <div
        className={styles.stripLoading}
        role="status"
        aria-live="polite"
        aria-label={english ? 'Loading themes' : 'جاري تحميل الأنماط'}
      >
        <span className={styles.loadingHint}>
          <Loader2 size={16} className={styles.spinner} />
          <span>{english ? 'Loading themes...' : 'جاري تحميل الأنماط...'}</span>
        </span>
        <div className={styles.strip}>
          {Array.from({ length: 7 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.errorBox} role="alert">
        <AlertCircle size={18} />
        <span className={styles.errorMessage}>{error}</span>
        <button
          type="button"
          className={styles.retryButton}
          onClick={onRetry}
        >
          <RefreshCw size={14} />
          {english ? 'Try again' : 'إعادة المحاولة'}
        </button>
      </div>
    );
  }

  if (!Array.isArray(themes) || themes.length === 0) {
    return (
      <div className={styles.errorBox} role="status">
        <AlertCircle size={18} />
        <span className={styles.errorMessage}>
          {english ? 'No themes are available right now' : 'لا توجد أنماط متاحة حالياً'}
        </span>
      </div>
    );
  }

  return (
    <div
      className={styles.strip}
      role="radiogroup"
      aria-label={english ? 'Themes' : 'قائمة الأنماط'}
    >
      {themes.map((theme) => (
        <ThemeCard
          key={theme.id}
          theme={theme}
          selected={theme.id === selectedThemeId}
          onSelect={onSelect}
          english={english}
        />
      ))}
    </div>
  );
}
