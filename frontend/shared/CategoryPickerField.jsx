import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import styles from './CategoryPickerField.module.css';

function displayCategoryName(category, english) {
  if (!category) return english ? 'Uncategorized' : 'غير مصنف';
  if (english && category.name_en && category.name_en.trim()) {
    return category.name_en.trim();
  }
  return category.name;
}

function formatLatinCount(count) {
  return Number(count || 0).toLocaleString('en-US');
}

function resolveTheme(explicitTheme) {
  if (explicitTheme === 'dark' || explicitTheme === 'light') return explicitTheme;
  if (typeof document !== 'undefined') {
    const bodyTheme = document.body.dataset.authTheme;
    if (bodyTheme === 'dark' || bodyTheme === 'light') return bodyTheme;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function readPickerVariantFromUrl() {
  if (typeof window === 'undefined') return '1';
  const raw = new URLSearchParams(window.location.search).get('picker');
  return raw === '2' ? '2' : '1';
}

export function writePickerVariantToUrl(nextVariant) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('picker', nextVariant === '2' ? '2' : '1');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

/**
 * Picker Variant 1 («قائمة منسدلة قياسية»): standard styled native select list
 * using the app's approved selectLists.css styling and ProductForm input dimensions.
 */
function CategoryPickerStandard({
  id,
  categories,
  value,
  onChange,
  english,
  disabled,
  hintId,
}) {
  return (
    <select
      id={id}
      name="category_id"
      className={styles.selectControl}
      value={value}
      disabled={disabled}
      aria-describedby={hintId}
      data-testid="category-picker-standard"
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{english ? 'Uncategorized' : 'غير مصنف'}</option>
      {categories.map((category) => (
        <option key={category.id} value={String(category.id)}>
          {displayCategoryName(category, english)}
          {category.products_count !== undefined ? ` (${formatLatinCount(category.products_count)})` : ''}
        </option>
      ))}
    </select>
  );
}

/**
 * Picker Variant 2 («قائمة قابلة للبحث»): searchable combobox with viewport-anchored
 * portal listbox, Arabic/English search, product counts, quick clear, and full keyboard support.
 */
function CategoryPickerSearchable({
  id,
  categories,
  value,
  onChange,
  english,
  disabled,
  theme,
  hintId,
}) {
  const listboxId = useId();
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const searchInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 320 });

  const selectedCategory = useMemo(
    () => categories.find((item) => String(item.id) === String(value)) ?? null,
    [categories, value],
  );

  const normalizedQuery = query.trim().toLocaleLowerCase(english ? 'en' : 'ar');
  const options = useMemo(() => {
    const uncatOption = {
      id: '',
      isUncategorized: true,
      primary: english ? 'Uncategorized' : 'غير مصنف',
      secondary: english ? 'Leave product without a category' : 'ترك المنتج بدون تصنيف',
      count: null,
    };
    const matched = categories
      .filter((item) => {
        if (!normalizedQuery) return true;
        return `${item.name} ${item.name_en ?? ''}`
          .toLocaleLowerCase(english ? 'en' : 'ar')
          .includes(normalizedQuery);
      })
      .map((item) => ({
        id: String(item.id),
        isUncategorized: false,
        primary: displayCategoryName(item, english),
        secondary: english
          ? (item.name_en ? item.name : null)
          : (item.name_en || null),
        secondaryDir: english ? 'rtl' : 'ltr',
        count: item.products_count,
      }));
    const includeUncat = !normalizedQuery
      || uncatOption.primary.toLocaleLowerCase(english ? 'en' : 'ar').includes(normalizedQuery);
    return includeUncat ? [uncatOption, ...matched] : matched;
  }, [categories, english, normalizedQuery]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = 310;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    setCoords({
      top: placeAbove ? Math.max(12, rect.top - estimatedHeight - 6) : rect.bottom + 6,
      left: Math.max(12, Math.min(rect.left, window.innerWidth - rect.width - 12)),
      width: rect.width,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    updatePosition();
    const handleReposition = () => updatePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const raf = requestAnimationFrame(() => searchInputRef.current?.focus());
    const handleOutside = (event) => {
      if (triggerRef.current?.contains(event.target) || popoverRef.current?.contains(event.target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleOutside, true);
    };
  }, [open]);

  function openMenu() {
    if (disabled) return;
    setQuery('');
    const currentIdx = categories.findIndex((item) => String(item.id) === String(value));
    setActiveIndex(currentIdx >= 0 ? currentIdx + 1 : 0);
    setOpen(true);
  }

  function selectOption(optionValue) {
    onChange(optionValue);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

  function handleKeyDown(event) {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (options.length ? (prev + 1) % options.length : 0));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (options.length ? (prev - 1 + options.length) % options.length : 0));
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
      return;
    }

    if (event.key === 'Enter' && options[activeIndex]) {
      event.preventDefault();
      selectOption(options[activeIndex].id);
    }
  }

  const effectiveTheme = resolveTheme(theme);

  return (
    <div className={styles.comboTriggerWrap}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-describedby={hintId}
        disabled={disabled}
        className={styles.comboTrigger}
        data-testid="category-picker-searchable"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <span className={styles.comboValue}>
          <span className={selectedCategory ? styles.comboValueText : styles.comboValueMuted}>
            <bdi>{displayCategoryName(selectedCategory, english)}</bdi>
          </span>
        </span>
        <span className={styles.comboIcons}>
          {selectedCategory && !disabled ? (
            <span
              role="button"
              tabIndex={-1}
              className={styles.clearBtn}
              aria-label={english ? 'Clear category selection' : 'إلغاء اختيار التصنيف'}
              onClick={(event) => {
                event.stopPropagation();
                onChange('');
              }}
            >
              <X size={13} aria-hidden="true" />
            </span>
          ) : null}
          <ChevronDown
            size={16}
            className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && typeof document !== 'undefined' ? createPortal(
        <div
          className={styles.popoverScope}
          data-theme={effectiveTheme}
          dir={english ? 'ltr' : 'rtl'}
          lang={english ? 'en' : 'ar'}
        >
          <div
            ref={popoverRef}
            className={styles.popover}
            style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: `${coords.width}px` }}
            data-testid="category-picker-popover"
            onKeyDown={handleKeyDown}
          >
            <div className={styles.popoverSearchWrap}>
              <Search size={15} className={styles.popoverSearchIcon} aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                name="category_picker_search"
                dir="auto"
                autoComplete="off"
                className={styles.popoverSearchInput}
                aria-label={english ? 'Search categories' : 'ابحث في التصنيفات'}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
              />
            </div>

            <div id={listboxId} role="listbox" className={styles.listbox}>
              {options.length > 0 ? options.map((option, idx) => {
                const isSelected = String(value || '') === option.id;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={option.id || '__uncategorized__'}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={[
                      styles.option,
                      isActive ? styles.optionActive : '',
                      isSelected ? styles.optionSelected : '',
                    ].filter(Boolean).join(' ')}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectOption(option.id)}
                  >
                    <span className={styles.optionCopy}>
                      <span className={styles.optionTitle}>
                        <bdi>{option.primary}</bdi>
                      </span>
                      {option.secondary ? (
                        <span className={styles.optionSub}>
                          <bdi dir={option.secondaryDir}>{option.secondary}</bdi>
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.optionMeta}>
                      {option.count !== null && option.count !== undefined ? (
                        <span className={styles.optionCount}>{formatLatinCount(option.count)}</span>
                      ) : null}
                      {isSelected ? <Check size={15} className={styles.checkIcon} aria-hidden="true" /> : null}
                    </span>
                  </button>
                );
              }) : (
                <div className={styles.emptySearch}>
                  {english
                    ? <>No category matches “<bdi>{query}</bdi>”.</>
                    : <>لا يوجد تصنيف مطابق لـ «<bdi>{query}</bdi>».</>}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

/**
 * Shared Category Picker field for staff product add/edit forms (#278).
 * Supports two structurally different prototype variants switched via ?picker=1|2.
 */
export default function CategoryPickerField({
  categories = [],
  value = '',
  onChange,
  english = false,
  theme,
  disabled = false,
  error = null,
  pickerVariant: controlledVariant,
  onPickerVariantChange,
}) {
  const fieldId = useId();
  const hintId = useId();
  const [localVariant, setLocalVariant] = useState(readPickerVariantFromUrl);
  const variant = controlledVariant === '2' || controlledVariant === '1' ? controlledVariant : localVariant;

  const switchVariant = (next) => {
    setLocalVariant(next);
    writePickerVariantToUrl(next);
    onPickerVariantChange?.(next);
  };

  return (
    <div className={styles.wrapper} data-testid="category-picker-field" data-picker-variant={variant}>
      <div className={styles.labelRow}>
        <label htmlFor={fieldId} className={styles.label}>
          {english ? 'Category (optional)' : 'التصنيف (اختياري)'}
        </label>

        {/* Development-only prototype picker switcher (#278) */}
        <div
          className={styles.variantSwitch}
          role="group"
          aria-label={english ? 'Switch category picker prototype variant' : 'تبديل تصميم اختيار التصنيف'}
          data-prototype-switcher="278-picker"
        >
          <button
            type="button"
            className={`${styles.variantBtn} ${variant === '1' ? styles.variantBtnActive : ''}`}
            aria-pressed={variant === '1'}
            onClick={() => switchVariant('1')}
          >
            {english ? '1 · Select' : '1 · قائمة منسدلة'}
          </button>
          <button
            type="button"
            className={`${styles.variantBtn} ${variant === '2' ? styles.variantBtnActive : ''}`}
            aria-pressed={variant === '2'}
            onClick={() => switchVariant('2')}
          >
            {english ? '2 · Searchable' : '2 · قائمة بالبحث'}
          </button>
        </div>
      </div>

      {variant === '2' ? (
        <CategoryPickerSearchable
          id={fieldId}
          categories={categories}
          value={value}
          onChange={onChange}
          english={english}
          disabled={disabled}
          theme={theme}
          hintId={hintId}
        />
      ) : (
        <CategoryPickerStandard
          id={fieldId}
          categories={categories}
          value={value}
          onChange={onChange}
          english={english}
          disabled={disabled}
          hintId={hintId}
        />
      )}

      <p id={hintId} className={styles.hint}>
        {english
          ? 'Leave as Uncategorized if this product does not belong to a category yet.'
          : 'اتركه «غير مصنف» إذا لم يُحدّد لهذا الصنف تصنيف بعد.'}
      </p>

      {error ? <span role="alert" className={styles.error}>{error}</span> : null}
    </div>
  );
}
