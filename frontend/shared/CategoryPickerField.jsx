import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { displayCategoryName } from './displayCategoryName.mjs';
import { inactiveCategoryLabel } from './inactiveCategoryLabel.mjs';
import styles from './CategoryPickerField.module.css';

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

function CategoryPickerSearchable({
  id,
  categories,
  value,
  onChange,
  english,
  disabled,
  theme,
  hintId,
  invalid,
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
        inactive: item.is_active === false,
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
  const inactiveLabel = inactiveCategoryLabel(english);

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
        aria-invalid={invalid}
        disabled={disabled}
        className={`${styles.comboTrigger} ${selectedCategory && !disabled ? styles.comboTriggerClearable : ''}`}
        data-testid="category-picker-searchable"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <span className={styles.comboValue}>
          <span className={selectedCategory ? styles.comboValueText : styles.comboValueMuted}>
            <bdi>{displayCategoryName(selectedCategory, english)}</bdi>
          </span>
          {selectedCategory?.is_active === false ? <span className={styles.inactiveLabel}>{inactiveLabel}</span> : null}
        </span>
        <span className={styles.comboIcons}>
          <ChevronDown
            size={16}
            className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {selectedCategory && !disabled ? (
        <button
          type="button"
          className={styles.clearBtn}
          aria-label={english ? 'Clear category selection' : 'إلغاء اختيار التصنيف'}
          onClick={() => {
            onChange('');
            triggerRef.current?.focus();
          }}
        >
          <X size={13} aria-hidden="true" />
        </button>
      ) : null}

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
                placeholder=" "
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
                        <bdi>{option.primary}</bdi>{option.inactive ? ` ${inactiveLabel}` : null}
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

export default function CategoryPickerField({
  categories = [],
  value = '',
  onChange,
  english = false,
  theme,
  disabled = false,
  error = null,
  // Optional content on the hint's row, before it; the hint then sits at the row's end.
  hintAside = null,
}) {
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const hint = english
    ? 'Leave as Uncategorized if this product does not belong to a category yet.'
    : 'اتركه «غير مصنف» إذا لم يُحدّد لهذا المنتج تصنيف بعد.';

  return (
    <div className={styles.wrapper} data-testid="category-picker-field">
      <label htmlFor={fieldId} className={styles.label}>
        {english ? 'Category (optional)' : 'التصنيف (اختياري)'}
      </label>

      <CategoryPickerSearchable
        id={fieldId}
        categories={categories}
        value={value}
        onChange={onChange}
        english={english}
        disabled={disabled}
        theme={theme}
        hintId={error ? `${hintId} ${errorId}` : hintId}
        invalid={Boolean(error)}
      />

      {hintAside ? (
        <div className={styles.hintRow}>
          {hintAside}
          <p id={hintId} className={`${styles.hint} ${styles.hintEnd}`}>{hint}</p>
        </div>
      ) : <p id={hintId} className={styles.hint}>{hint}</p>}

      {error ? <span id={errorId} role="alert" className={styles.error}>{error}</span> : null}
    </div>
  );
}
