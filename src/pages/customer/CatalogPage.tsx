import { useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import { useCatalog, categoryLabels, money } from '../../components/shared/useCatalog';
import { useBuyerCart } from '../../components/shared/useBuyerCart';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { productRatings } from '../../mocks/productRatings';
import { StoreProductCard } from './StoreProductCard';
import { matchesCertificationFilter } from './certifications';
import { LucideIcon } from '../../components/shared/LucideIcon';
import {
  DISTANCE_OPTIONS,
  PRICE_SLIDER_MAX,
  PRICE_SLIDER_STEP,
  RIPENESS_OPTIONS,
  distanceFilterLabel,
  matchesDistanceFilter,
  matchesFlexiblePrice,
  matchesRipenessFilter,
  ripenessFilterLabel,
} from './catalogFilterUtils';

const catalogContainerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.03,
    },
  },
};

const catalogItemVariants: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.98 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      damping: 24,
      stiffness: 300,
    },
  },
};

export function CatalogPage() {
  const { products, loading, error, retry } = useCatalog();
  const cart = useBuyerCart();
  const prefersReducedMotion = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);

  const setFilters = (values: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    setParams(next);
  };
  const setFilter = (key: string, value: string) => setFilters({ [key]: value });

  const sort = params.get('sort') || 'name';
  const setSort = (value: string) => setFilter('sort', value === 'name' ? '' : value);
  const supplier = params.get('supplier') || '';
  const setSupplier = (value: string) => setFilter('supplier', value);
  const distance = params.get('distance') || '';
  const setDistance = (value: string) => setFilter('distance', value);
  const rating = params.get('rating') || '';
  const setRating = (value: string) => setFilter('rating', value);
  const ripeness = params.get('ripeness') || '';
  const setRipeness = (value: string) => setFilter('ripeness', value);
  const priceMin = params.get('priceMin') || '';
  const setPriceMin = (value: string) => setFilter('priceMin', value);
  const priceMax = params.get('priceMax') || '';
  const setPriceMax = (value: string) => setFilter('priceMax', value);
  const area = params.get('area') || '';
  const setArea = (value: string) => setFilter('area', value);
  const category = params.get('category') || '';
  const query = params.get('q') || '';
  const use = params.get('use') || '';
  const cert = params.get('cert') || '';

  const suppliers = useMemo(
    () => [...new Map(products.map(product => [product.supplier.id, product.supplier])).values()],
    [products]
  );
  const areas = useMemo(
    () => [...new Set(products.map(product => product.supplier.regionLabel).filter((v): v is string => Boolean(v)))],
    [products]
  );

  const activeAdvancedCount = [area, rating, ripeness, distance, priceMin || priceMax ? 'price' : ''].filter(Boolean).length;
  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (category) activeChips.push({ key: 'category', label: category === 'FRESH_FRUIT' ? 'Trái cây tươi' : 'Rau củ quả', onClear: () => setFilter('category', '') });
  if (cert) activeChips.push({ key: 'cert', label: cert === 'vietgap' ? 'Chuẩn VietGAP' : cert === 'ocop' ? 'OCOP' : cert, onClear: () => setFilter('cert', '') });
  if (supplier) {
    const supName = suppliers.find(s => s.id === supplier)?.name || supplier;
    activeChips.push({ key: 'supplier', label: `HTX: ${supName}`, onClear: () => setFilter('supplier', '') });
  }
  if (area) activeChips.push({ key: 'area', label: `Khu vực: ${area}`, onClear: () => setFilter('area', '') });
  if (rating) activeChips.push({ key: 'rating', label: `Từ ${rating} sao`, onClear: () => setFilter('rating', '') });
  if (ripeness) activeChips.push({ key: 'ripeness', label: `Độ chín: ${RIPENESS_OPTIONS.find(o => o.value === ripeness)?.label || ripeness}`, onClear: () => setFilter('ripeness', '') });
  if (distance) activeChips.push({ key: 'distance', label: `Khoảng cách: ${DISTANCE_OPTIONS.find(o => o.value === distance)?.label || distance}`, onClear: () => setFilter('distance', '') });
  if (priceMin || priceMax) activeChips.push({ key: 'price', label: `Giá: ${priceMin ? money(Number(priceMin)) : '0đ'} - ${priceMax ? money(Number(priceMax)) : 'không giới hạn'}`, onClear: () => setFilters({ priceMin: '', priceMax: '' }) });
  if (query) activeChips.push({ key: 'q', label: `Tìm: "${query}"`, onClear: () => setFilter('q', '') });

  const hasActiveFilters = Boolean(
    category || supplier || rating || ripeness || priceMin || priceMax || area || distance || use || cert || query
  );

  const handleResetFilters = () => {
    setParams({});
  };

  const sliderMaxVal = priceMax ? Math.min(PRICE_SLIDER_MAX, Number(priceMax) || PRICE_SLIDER_MAX) : PRICE_SLIDER_MAX;

  const visible = useMemo(() => {
    return products
      .filter(product => {
        if (category && product.category !== category) return false;
        if (supplier && product.supplierId !== supplier) return false;
        if (rating) {
          const score = (productRatings[product.id] ?? productRatings[product.commodityId])?.score ?? 0;
          if (score < Number(rating)) return false;
        }
        if (!matchesRipenessFilter(product, ripeness)) return false;
        if (!matchesFlexiblePrice(product.publicPricePerKg, priceMin, priceMax)) return false;
        if (area && product.supplier.regionLabel !== area) return false;
        if (!matchesDistanceFilter(product, distance)) return false;
        if (use) {
          if (use === 'DRINKS' && !product.uses.some(v => ['JUICE', 'SMOOTHIE'].includes(v))) return false;
          if (use !== 'DRINKS' && !product.uses.includes(use as 'JUICE')) return false;
        }
        if (cert && !matchesCertificationFilter(product, cert)) {
          return false;
        }
        if (query) {
          const qText = `${product.name} ${product.supplier.name} ${product.originLabel || ''} ${product.packagingLabel || ''}`.toLocaleLowerCase('vi');
          if (!qText.includes(query.toLocaleLowerCase('vi'))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === 'price-up') return a.publicPricePerKg - b.publicPricePerKg;
        if (sort === 'price-down') return b.publicPricePerKg - a.publicPricePerKg;
        if (sort === 'rating') {
          const scoreA = (productRatings[a.id] ?? productRatings[a.commodityId])?.score ?? 0;
          const scoreB = (productRatings[b.id] ?? productRatings[b.commodityId])?.score ?? 0;
          return scoreB - scoreA;
        }
        return a.name.localeCompare(b.name, 'vi');
      });
  }, [products, category, supplier, rating, ripeness, priceMin, priceMax, area, distance, use, cert, query, sort]);

  return (
    <div className="taste-catalog-container">
      {/* Page Hero Header */}
      <div className="taste-page-heading">
        <div className="heading-content">
          <h1>Danh Mục Nguyên Liệu Nông Sản</h1>
          <p className="heading-sub">
            Khám phá nguồn hàng từ nhà vườn và hợp tác xã. So sánh giá công khai, quy cách và thông tin nguồn cung cho quán F&B.
          </p>
        </div>
        <div className="heading-actions">
          <Link className="taste-cart-cta-btn" to="/customer/checkout">
            <span className="cart-cta-icon" aria-hidden="true">
              <LucideIcon name="shoppingCart" size={18} />
            </span>
            <span className="cart-cta-text">Giỏ hàng F&B</span>
            {cart.items.length > 0 && <span className="cart-cta-badge">{cart.items.length}</span>}
          </Link>
        </div>
      </div>

      {/* Pill Filter Tabs (taste-skill navigation pills) */}
      <nav className="taste-pill-tabs-bar" aria-label="Lọc theo nhóm sản phẩm">
        <div className="taste-pill-tabs-scroll">
          <button 
            type="button" 
            className={`pill-tab-btn ${!category && !use && !cert ? 'is-active' : ''}`}
            onClick={() => { setFilters({category:'',use:'',cert:''}); }}
          >
            <span className="pill-tab-icon"><LucideIcon name="sprout" size={15} /></span> Tất cả mặt hàng ({products.length})
          </button>
          
          <button 
            type="button" 
            className={`pill-tab-btn ${category === 'FRESH_FRUIT' ? 'is-active' : ''}`}
            onClick={() => { setFilters({category:'FRESH_FRUIT',use:'',cert:''}); }}
          >
            <span className="pill-tab-icon"><LucideIcon name="apple" size={15} /></span> Trái cây tươi
          </button>

          <button 
            type="button" 
            className={`pill-tab-btn ${category === 'VEGETABLES' ? 'is-active' : ''}`}
            onClick={() => { setFilters({category:'VEGETABLES',use:'',cert:''}); }}
          >
            <span className="pill-tab-icon"><LucideIcon name="leaf" size={15} /></span> Rau củ quả
          </button>


          <button 
            type="button" 
            className={`pill-tab-btn ${cert === 'vietgap' ? 'is-active' : ''}`}
            onClick={() => { setFilter('cert', cert === 'vietgap' ? '' : 'vietgap'); }}
          >
            <span className="pill-tab-icon"><LucideIcon name="checkCircle" size={15} /></span> Chuẩn VietGAP
          </button>

          <button 
            type="button" 
            className={`pill-tab-btn ${cert === 'ocop' ? 'is-active' : ''}`}
            onClick={() => { setFilter('cert', cert === 'ocop' ? '' : 'ocop'); }}
          >
            <span className="pill-tab-icon"><LucideIcon name="star" size={15} /></span> Nông sản OCOP
          </button>
        </div>
      </nav>

      {/* Main Filter & Search Toolbar */}
      <div className="taste-filter-toolbar">
        <div className="search-pill-wrapper">
          <span className="search-icon" aria-hidden="true">
            <LucideIcon name="search" size={16} />
          </span>
          <input 
            type="search" 
            className="search-pill-input"
            placeholder="Tìm theo tên trái cây, rau củ, HTX cung cấp, vùng trồng..." 
            value={query} 
            onChange={event => setFilter('q', event.target.value)} 
            aria-label="Tìm kiếm sản phẩm sỉ"
          />
          {query && (
            <button 
              type="button" 
              className="search-clear-btn" 
              onClick={() => setFilter('q', '')}
              aria-label="Xóa từ khóa tìm kiếm"
            >
              <LucideIcon name="x" size={14} />
            </button>
          )}
        </div>

        <div className="toolbar-controls-row">
          <div className="select-pill-group">
            <label htmlFor="supplier-select" className="sr-only">Nhà cung cấp</label>
            <select 
              id="supplier-select"
              className="taste-select-pill"
              value={supplier} 
              onChange={event => setSupplier(event.target.value)}
            >
              <option value="">Tất cả HTX ({suppliers.length})</option>
              {suppliers.map(entry => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </select>
          </div>

          <div className="select-pill-group">
            <label htmlFor="sort-select" className="sr-only">Sắp xếp</label>
            <select 
              id="sort-select"
              className="taste-select-pill"
              value={sort} 
              onChange={event => setSort(event.target.value)}
            >
              <option value="name">Tên nông sản (A - Z)</option>
              <option value="price-up">Giá sỉ: Thấp đến Cao</option>
              <option value="price-down">Giá sỉ: Cao đến Thấp</option>
              <option value="rating">Đánh giá cao nhất</option>
            </select>
          </div>

          <button 
            type="button" 
            className={`taste-filter-toggle-btn ${showFilters || activeAdvancedCount > 0 ? 'is-active' : ''}`}
            onClick={() => setShowFilters(prev => !prev)}
            aria-expanded={showFilters}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <LucideIcon name="sliders" size={14} /> Bộ lọc{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
            </span>
            <span className="toggle-indicator">{showFilters ? '▲' : '▼'}</span>
          </button>
        </div>
      </div>

      {activeChips.length > 0 && (
        <div className="catalog-active-chips" role="region" aria-label="Tiêu chí đang lọc">
          {activeChips.map(chip => (
            <button key={chip.key} type="button" className="catalog-filter-chip" onClick={chip.onClear}>
              <span>{chip.label}</span>
              <LucideIcon name="x" size={12} />
            </button>
          ))}
          <button type="button" className="catalog-filter-chip is-reset" onClick={handleResetFilters}>
            Xóa tất cả
          </button>
        </div>
      )}

      {/* Collapsible Advanced Filters Row */}
      {showFilters && (
        <div className="taste-advanced-filters-panel" role="region" aria-label="Bộ lọc nâng cao">
          <div className="advanced-filter-item">
            <span className="filter-label">Khu vực / Tỉnh</span>
            <select 
              aria-label="Khu vực nguồn hàng" value={area} 
              onChange={event => setArea(event.target.value)}
              className="filter-input-select"
            >
              <option value="">Tất cả địa bàn</option>
              {areas.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>

          <div className="advanced-filter-item">
            <span className="filter-label">Chất lượng đánh giá</span>
            <select
              aria-label="Đánh giá" value={rating}
              onChange={event => setRating(event.target.value)}
              className="filter-input-select"
            >
              <option value="">Tất cả đánh giá</option>
              <option value="4">Từ 4.0 sao trở lên</option>
              <option value="4.5">Từ 4.5 sao trở lên</option>
              <option value="4.8">Từ 4.8 sao (Xuất sắc)</option>
            </select>
          </div>

          <div className="advanced-filter-item">
            <span className="filter-label">Độ chín (%)</span>
            <select
              aria-label="Độ chín theo phần trăm" value={ripeness}
              onChange={event => setRipeness(event.target.value)}
              className="filter-input-select"
            >
              {RIPENESS_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="advanced-filter-item">
            <span className="filter-label">Khoảng cách (km)</span>
            <select
              aria-label="Khoảng cách theo km" value={distance}
              onChange={event => setDistance(event.target.value)}
              className="filter-input-select"
            >
              {DISTANCE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="advanced-filter-item flexible-price-filter">
            <div className="flexible-price-head">
              <span className="filter-label">Mức giá sỉ (đ/kg)</span>
              <strong>
                {priceMin || priceMax
                  ? `${priceMin ? money(Number(priceMin)) : '0đ'} – ${priceMax ? money(Number(priceMax)) : 'Không giới hạn'}`
                  : 'Tất cả'}
              </strong>
            </div>
            <div className="flexible-price-inputs">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Giá tối thiểu đ/kg"
                placeholder="Từ (đ)"
                value={priceMin}
                onChange={e => setPriceMin(e.target.value.replace(/[^\d]/g, ''))}
              />
              <span>–</span>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Giá tối đa đ/kg"
                placeholder="Đến (đ)"
                value={priceMax}
                onChange={e => setPriceMax(e.target.value.replace(/[^\d]/g, ''))}
              />
            </div>
            <input
              type="range"
              className="flexible-price-slider"
              min={0}
              max={PRICE_SLIDER_MAX}
              step={PRICE_SLIDER_STEP}
              value={sliderMaxVal}
              aria-label="Kéo chọn mức giá tối đa"
              onChange={e => {
                const val = Number(e.target.value);
                setPriceMax(val >= PRICE_SLIDER_MAX ? '' : String(val));
              }}
            />
          </div>

          {hasActiveFilters && (
            <button 
              type="button" 
              className="reset-filters-btn"
              onClick={handleResetFilters}
            >
              ↺ Đặt lại tất cả
            </button>
          )}
        </div>
      )}

      {/* Active Filter Chips indicator */}
      {hasActiveFilters && (
        <div className="taste-active-chips-bar">
          <span className="chips-intro">Đang lọc:</span>
          {category && (
            <span className="filter-chip">
              Nhóm: {categoryLabels[category as keyof typeof categoryLabels] || category}
              <button type="button" onClick={() => setFilter('category', '')}>×</button>
            </span>
          )}
          {cert && (
            <span className="filter-chip">
              Chuẩn: {cert.toUpperCase()}
              <button type="button" onClick={() => setFilter('cert', '')}>×</button>
            </span>
          )}
          {use && (
            <span className="filter-chip">
              Mục đích: Pha chế F&B
              <button type="button" onClick={() => setFilter('use', '')}>×</button>
            </span>
          )}
          {supplier && (
            <span className="filter-chip">
              HTX: {suppliers.find(s => s.id === supplier)?.name || supplier}
              <button type="button" onClick={() => setSupplier('')}>×</button>
            </span>
          )}
          {(priceMin || priceMax) && (
            <span className="filter-chip">
              Giá: {priceMin ? money(Number(priceMin)) : '0đ'} – {priceMax ? money(Number(priceMax)) : 'Tối đa'}
              <button type="button" onClick={() => { setPriceMin(''); setPriceMax(''); }}>×</button>
            </span>
          )}
          {distance && (
            <span className="filter-chip">
              Khoảng cách: {distanceFilterLabel(distance)}
              <button type="button" onClick={() => setDistance('')}>×</button>
            </span>
          )}
          {ripeness && (
            <span className="filter-chip">
              Độ chín: {ripenessFilterLabel(ripeness)}
              <button type="button" onClick={() => setRipeness('')}>×</button>
            </span>
          )}
          {area && (
            <span className="filter-chip">
              Khu vực: {area}
              <button type="button" onClick={() => setArea('')}>×</button>
            </span>
          )}
          {query && (
            <span className="filter-chip">
              Từ khóa: "{query}"
              <button type="button" onClick={() => setFilter('q', '')}>×</button>
            </span>
          )}
          <button type="button" className="clear-all-chip-btn" onClick={handleResetFilters}>
            Xóa hết bộ lọc
          </button>
        </div>
      )}

      {/* Error & Loading Handlers */}
      {(error || cart.error) && <ErrorMessage message={error || cart.error!} onRetry={retry} />}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {/* Result Count and Trust bar */}
          <div className="taste-results-header">
            <span className="results-count-text">
              Tìm thấy <strong>{visible.length}</strong> báo giá nông sản sỉ phù hợp
            </span>
            <span className="results-trust-badge">
              <LucideIcon name="shieldCheck" size={14} /> 100% kiểm định chất lượng trước khi đóng gói
            </span>
          </div>

          {/* Empty State */}
          {visible.length === 0 && (
            <div className="taste-empty-state">
              <div className="empty-icon-wrap" aria-hidden="true">
                <LucideIcon name="sprout" size={44} />
              </div>
              <h3>Không tìm thấy mặt hàng phù hợp</h3>
              <p>Thử điều chỉnh từ khóa tìm kiếm hoặc chọn lại các tiêu chí bộ lọc của bạn.</p>
              <button type="button" className="btn-taste-reset" onClick={handleResetFilters}>
                <LucideIcon name="refreshCw" size={14} /> Xem tất cả nông sản sỉ
              </button>
            </div>
          )}

          {/* Modern Product Grid with Motion Stagger Fade-in */}
          <motion.div
            key={`catalog-grid-${category}-${query}-${supplier}-${sort}-${area}`}
            className="market-grid taste-market-grid"
            variants={prefersReducedMotion ? undefined : catalogContainerVariants}
            initial={prefersReducedMotion ? false : 'hidden'}
            animate="show"
          >
            {visible.map((product) => {
              const count = products.filter((item) => item.commodityId === product.commodityId).length;
              return (
                <motion.div
                  key={product.id}
                  variants={prefersReducedMotion ? undefined : catalogItemVariants}
                  className="catalog-stagger-item"
                >
                  <StoreProductCard 
                    product={product} 
                    compareCount={count} 
                  />
                </motion.div>
              );
            })}
          </motion.div>
        </>
      )}
    </div>
  );
}
