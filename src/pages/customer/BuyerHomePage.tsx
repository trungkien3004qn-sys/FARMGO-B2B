import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CustomerProduct } from '../../types';
import { ProductCardFacts } from './ProductCardFacts';
import { saleReferencePrice } from './saleReferencePrices';
import { SupplierStoreCard } from './SupplierStoreCard';
import { StoreProductCard } from './StoreProductCard';
import { featuredProductIds } from '../../mocks/customerMerchandising';
import { useCatalog, money } from '../../components/shared/useCatalog';
import { useBuyerCart } from '../../components/shared/useBuyerCart';
import { getActiveUserForRole } from '../../services/authService';
import { BuyerAuthModal } from '../../components/shared/BuyerAuthModal';
import { FruitPhoto } from '../../components/shared/FruitPhoto';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { productRatings } from '../../mocks/productRatings';
import { StoreIcon } from './StoreIcon';
import {
  calculateWholesaleDiscountPercent,
  calculateWholesaleUnitPrice,
} from '../../services/pricingService';
import {
  DISTANCE_OPTIONS,
  PRICE_SLIDER_MAX,
  PRICE_SLIDER_STEP,
  RIPENESS_OPTIONS,
  matchesDistanceFilter,
  matchesFlexiblePrice,
  matchesRipenessFilter,
} from './catalogFilterUtils';

const banners = [
  { image: 'farmgo-market.jpg', label: 'Bảng giá sỉ vụ mùa: Giao dịch trực tiếp với 120+ nhà vườn', href: '/customer/catalog' },
  { image: 'farmgo-delivery.jpg', label: 'Giao hàng tận nơi 24h: Nông sản tươi giữ trọn độ ngon cho bếp', href: '/customer/catalog' },
  { image: 'farmgo-connection.jpg', label: 'Bảo chứng ký quỹ: Thanh toán minh bạch qua ví FarmGoPay', href: '/customer/catalog' },
] as const;

function FlashSaleCard({ product, original }: { product: CustomerProduct; original: number }) {
  const cart = useBuyerCart();
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState<number>(10);
  const [justAdded, setJustAdded] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'add' | 'buy' | null>(null);

  const isOutOfStock = product.availableKg <= 0;
  const isInputValid = Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= product.availableKg;
  const discountPct = calculateWholesaleDiscountPercent(quantity);
  const effectivePrice = calculateWholesaleUnitPrice(product.publicPricePerKg, quantity);

  useEffect(() => {
    if (!pendingAction || !cart.ready || !getActiveUserForRole('BUYER')) return;
    const action = pendingAction;
    setPendingAction(null);
    if (cart.add(product.id, quantity)) {
      if (action === 'buy') {
        navigate('/customer/checkout?step=payment');
      } else {
        setJustAdded(true);
        setTimeout(() => setJustAdded(false), 1600);
      }
    }
  }, [pendingAction, cart, product.id, quantity, navigate]);

  const handleAddToCart = () => {
    if (isOutOfStock || !isInputValid) return;
    if (!getActiveUserForRole('BUYER')) {
      setPendingAction('add');
      setAuthModalOpen(true);
      return;
    }
    if (!cart.ready) return;
    if (cart.add(product.id, quantity)) {
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1600);
    }
  };

  const handleBuyNow = () => {
    if (isOutOfStock || !isInputValid) return;
    if (!getActiveUserForRole('BUYER')) {
      setPendingAction('buy');
      setAuthModalOpen(true);
      return;
    }
    if (!cart.ready) return;
    if (cart.add(product.id, quantity)) {
      navigate('/customer/checkout?step=payment');
    }
  };

  const handleStep = (delta: number) => {
    setQuantity(prev => {
      const next = (prev || 0) + delta;
      if (next < 1) return 1;
      if (next > product.availableKg) return product.availableKg;
      return next;
    });
  };

  return (
    <article className="sale-product sale-product-card">
      <Link className="sale-product-link" to={`/customer/products/${product.id}`}>
        <div className="sale-photo">
          <FruitPhoto id={product.commodityId} name={product.name} imageUrl={product.imageUrl} />
          {original > product.publicPricePerKg && (
            <b>-{money(original - product.publicPricePerKg)}</b>
          )}
        </div>
        <strong>{product.name}</strong>
      </Link>

      <div className="sale-price">
        {money(effectivePrice)}/kg{' '}
        {original > effectivePrice && <del>{money(original)}</del>}
      </div>
      {discountPct > 0 && (
        <span className="sale-wholesale-pill">
          Giảm sỉ -{money((product.publicPricePerKg - effectivePrice) * quantity)} ({quantity}kg)
        </span>
      )}

      <ProductCardFacts product={product} />
      <small>{product.availableKg > 0 ? `Còn ${product.availableKg} kg tại kho` : 'Tạm hết hàng'}</small>

      <div className="product-buy taste-buy-action sale-buy-action">
        <div className="qty-stepper-box" role="group" aria-label={`Số lượng kg ${product.name}`}>
          <button
            type="button"
            className="qty-btn qty-minus"
            onClick={() => handleStep(-5)}
            disabled={isOutOfStock || quantity <= 1}
            aria-label="Giảm 5 kg"
          >
            −
          </button>
          <input
            type="number"
            min={1}
            max={product.availableKg}
            step={1}
            disabled={isOutOfStock}
            value={quantity}
            onChange={e => setQuantity(Number(e.target.value))}
            aria-label={`Số kg mua ${product.name}`}
          />
          <span className="qty-suffix">kg</span>
          <button
            type="button"
            className="qty-btn qty-plus"
            onClick={() => handleStep(5)}
            disabled={isOutOfStock || quantity >= product.availableKg}
            aria-label="Tăng 5 kg"
          >
            +
          </button>
        </div>

        <div className="taste-buy-buttons">
          <button
            type="button"
            className={`btn-taste-add is-secondary-cart ${justAdded ? 'is-added' : ''}`}
            disabled={isOutOfStock || !isInputValid}
            onClick={handleAddToCart}
          >
            {justAdded ? (
              <span className="added-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <LucideIcon name="check" size={14} /> Đã thêm!
              </span>
            ) : isOutOfStock ? (
              'Hết hàng'
            ) : (
              'Thêm vào giỏ'
            )}
          </button>
          <button
            type="button"
            className="btn-taste-buy-now"
            disabled={isOutOfStock || !isInputValid}
            onClick={handleBuyNow}
          >
            Mua ngay
          </button>
        </div>
      </div>

      <BuyerAuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingAction(null);
        }}
        onSuccess={() => {
          setAuthModalOpen(false);
          if (!pendingAction) setPendingAction('add');
        }}
      />
    </article>
  );
}

export function BuyerHomePage() {
  const { products, loading, error, retry } = useCatalog();
  const [activeBanner, setActiveBanner] = useState(0);
  const [bannerPaused, setBannerPaused] = useState(false);
  const [bannerInteracting, setBannerInteracting] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (bannerPaused || bannerInteracting || reducedMotion) return;
    const timer = window.setInterval(() => setActiveBanner(current => (current + 1) % banners.length), 5000);
    return () => window.clearInterval(timer);
  }, [bannerPaused, bannerInteracting, reducedMotion]);

  const [filter, setFilter] = useState({
    distance: '',
    rating: '',
    ripeness: '',
    priceMin: '',
    priceMax: '',
    category: '',
    area: '',
  });
  const areas = [...new Set(products.map(product => product.supplier.regionLabel).filter((value): value is string => Boolean(value)))];
  const filteredProducts = products.filter(
    product =>
      matchesDistanceFilter(product, filter.distance) &&
      (!filter.rating || ((productRatings[product.id] ?? productRatings[product.commodityId])?.score ?? 0) >= Number(filter.rating)) &&
      matchesRipenessFilter(product, filter.ripeness) &&
      matchesFlexiblePrice(product.publicPricePerKg, filter.priceMin, filter.priceMax) &&
      (!filter.category || product.category === filter.category) &&
      (!filter.area || product.supplier.regionLabel === filter.area)
  );
  const banner = banners[activeBanner];
  const hasFilters = Object.values(filter).some(Boolean);
  const resetFilters = () =>
    setFilter({ distance: '', rating: '', ripeness: '', priceMin: '', priceMax: '', category: '', area: '' });
  const sliderMaxVal = filter.priceMax ? Math.min(PRICE_SLIDER_MAX, Number(filter.priceMax) || PRICE_SLIDER_MAX) : PRICE_SLIDER_MAX;

  const activeSupplierCount = new Set(products.map(p => p.supplierId)).size;
  const activeProductCount = products.length;

  return (
    <div className="buyer-home">
      <div className="home-intro">
        <div>
          <h1>
            {activeSupplierCount > 0
              ? `Nguồn nông sản sạch từ ${activeSupplierCount} hợp tác xã & nhà vườn đang mở bán`
              : 'Nguồn nông sản sạch trực tiếp từ hợp tác xã & nhà vườn'}
          </h1>
          <p>Giá sỉ vụ mùa ổn định cho quán F&amp;B. Giao tận bếp trong 24 giờ, thanh toán mô phỏng qua ví FarmGoPay (demo).</p>
        </div>
        <Link className="home-primary-action" to="/customer/catalog">
          {activeProductCount > 0 ? `Xem ${activeProductCount} nguồn hàng đang mở bán` : 'Xem nguồn hàng đang mở bán'}
        </Link>
      </div>
      <section className="store-showcase" aria-label="Khám phá nông sản">
        <nav className="store-category-menu" aria-label="Danh mục nông sản">
          <h2>Chọn theo danh mục</h2>
          <Link to="/customer/catalog?category=VEGETABLES"><StoreIcon name="leaf" /> Rau củ quả sạch <StoreIcon name="chevronRight" /></Link>
          <Link to="/customer/catalog?category=FRESH_FRUIT"><StoreIcon name="fruit" /> Trái cây chín vụ <StoreIcon name="chevronRight" /></Link>
          <Link to="/customer/catalog"><StoreIcon name="basket" /> Tất cả mặt hàng <StoreIcon name="chevronRight" /></Link>
        </nav>
        <div
          className="store-main-banner"
          role="region"
          aria-label="Giới thiệu FARMGO"
          aria-roledescription="carousel"
          onMouseEnter={() => setBannerInteracting(true)}
          onMouseLeave={event => setBannerInteracting(event.currentTarget.contains(document.activeElement))}
          onFocusCapture={() => setBannerInteracting(true)}
          onBlurCapture={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setBannerInteracting(event.currentTarget.matches(':hover'));
            }
          }}
          onKeyDown={event => {
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              setActiveBanner(current => (current + 1) % banners.length);
            }
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              setActiveBanner(current => (current + banners.length - 1) % banners.length);
            }
          }}
        >
          <Link className="store-banner-image" to={banner.href}>
            <picture>
              <source
                media="(max-width: 768px)"
                srcSet={`${import.meta.env.BASE_URL}banners/${banner.image.replace(/\.jpg$/, '-mobile.webp')}`}
                type="image/webp"
              />
              <img
                src={import.meta.env.BASE_URL + 'banners/' + banner.image}
                alt={banner.label.replace(/120\+\s*/g, activeSupplierCount > 0 ? `${activeSupplierCount} ` : '')}
                width={1280}
                height={720}
                sizes="(max-width: 768px) 100vw, 960px"
                fetchPriority="high"
                decoding="async"
              />
            </picture>
          </Link>
          <div className="store-banner-controls" aria-label="Điều khiển banner">
            <button type="button" className="store-banner-arrow" aria-label="Banner trước" onClick={() => setActiveBanner(current => (current + banners.length - 1) % banners.length)}><StoreIcon name="chevronLeft" /></button>
            <div className="store-banner-pagination">
              {banners.map((item, index) => (
                <button key={item.image} type="button" className={index === activeBanner ? 'active' : ''} aria-label={`Chuyển đến banner ${index + 1}: ${item.label}`} aria-current={index === activeBanner ? 'true' : undefined} onClick={() => setActiveBanner(index)}><span /></button>
              ))}
            </div>
            <button type="button" className="store-banner-arrow" aria-label="Banner tiếp theo" onClick={() => setActiveBanner(current => (current + 1) % banners.length)}><StoreIcon name="chevronRight" /></button>
            {!reducedMotion && (
              <button type="button" className="store-banner-pause" aria-label={bannerPaused ? 'Bật tự chuyển banner' : 'Dừng tự chuyển banner'} aria-pressed={bannerPaused} onClick={() => setBannerPaused(paused => !paused)}>
                <StoreIcon name={bannerPaused ? 'play' : 'pause'} />
              </button>
            )}
          </div>
        </div>
        <div className="store-side-banners">
          <Link to="/customer/catalog?category=FRESH_FRUIT" className="store-promo-fruit">
            <span>Tuyển chọn cho F&amp;B</span>
            <strong>Trái cây tươi chín cây<br />Chuẩn độ ngọt cho quán</strong>
            <span>Bảng giá trái cây ›</span>
          </Link>
          <Link to="/customer/catalog?category=VEGETABLES" className="store-promo-veg">
            <span>Cung ứng hằng ngày</span>
            <strong>Rau củ tươi VietGAP<br />Giao sớm cho gian bếp</strong>
            <span>Bảng giá rau củ ›</span>
          </Link>
        </div>
      </section>

      {!loading && products.some(p => saleReferencePrice(p.id) > 0) && (
        <section className="store-sale">
          <div className="sale-heading">
            <h2>Nông sản trợ giá vụ mùa · FLASH SALE</h2>
            <span>Chiết khấu trực tiếp từ nhà vườn · Số lượng có hạn</span>
          </div>
          <div className="sale-grid">
            {products.filter(p => saleReferencePrice(p.id) > 0).map(product => (
              <FlashSaleCard key={product.id} product={product} original={saleReferencePrice(product.id)} />
            ))}
          </div>
        </section>
      )}

      <section className="home-catalog-section" aria-labelledby="home-catalog-title" aria-busy={loading}>
        <div className="section-heading">
          <div>
            <h2 id="home-catalog-title">Khám phá nguồn hàng theo mùa vụ</h2>
            <p>Số lượng tồn khả dụng và giá sỉ cập nhật trực tiếp từ dữ liệu nhà vườn.</p>
          </div>
          <Link to="/customer/catalog">Xem tất cả mặt hàng</Link>
        </div>

        <div className="catalog-filter-row home-catalog-filters" aria-label="Lọc nguồn hàng">
          <label>
            Khoảng cách (km)
            <select
              value={filter.distance}
              onChange={event => setFilter(previous => ({ ...previous, distance: event.target.value }))}
            >
              {DISTANCE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>

          <label>
            Đánh giá sao
            <select
              value={filter.rating}
              onChange={event => setFilter(previous => ({ ...previous, rating: event.target.value }))}
            >
              <option value="">Tất cả</option>
              <option value="4">Từ 4 sao</option>
              <option value="4.5">Từ 4,5 sao</option>
              <option value="4.8">Từ 4,8 sao</option>
            </select>
          </label>

          <label>
            Độ chín (%)
            <select
              value={filter.ripeness}
              onChange={event => setFilter(previous => ({ ...previous, ripeness: event.target.value }))}
            >
              {RIPENESS_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>

          <label>
            Danh mục
            <select
              value={filter.category}
              onChange={event => setFilter(previous => ({ ...previous, category: event.target.value }))}
            >
              <option value="">Tất cả</option>
              <option value="FRESH_FRUIT">Trái cây tươi</option>
              <option value="VEGETABLES">Rau củ quả</option>
            </select>
          </label>

          <label>
            Phường/Xã
            <select
              value={filter.area}
              onChange={event => setFilter(previous => ({ ...previous, area: event.target.value }))}
            >
              <option value="">Tất cả khu vực</option>
              {areas.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>

          <div className="flexible-price-filter">
            <div className="flexible-price-head">
              <span>Mức giá (đ/kg)</span>
              <strong>
                {filter.priceMin || filter.priceMax
                  ? `${filter.priceMin ? money(Number(filter.priceMin)) : '0đ'} – ${filter.priceMax ? money(Number(filter.priceMax)) : 'Không giới hạn'}`
                  : 'Tất cả mức giá'}
              </strong>
            </div>
            <div className="flexible-price-inputs">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Giá tối thiểu đ/kg"
                placeholder="Từ (đ)"
                value={filter.priceMin}
                onChange={e => setFilter(prev => ({ ...prev, priceMin: e.target.value.replace(/[^\d]/g, '') }))}
              />
              <span>–</span>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Giá tối đa đ/kg"
                placeholder="Đến (đ)"
                value={filter.priceMax}
                onChange={e => setFilter(prev => ({ ...prev, priceMax: e.target.value.replace(/[^\d]/g, '') }))}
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
                setFilter(prev => ({ ...prev, priceMax: val >= PRICE_SLIDER_MAX ? '' : String(val) }));
              }}
            />
          </div>
        </div>

        {!loading && !error && (
          <div className="home-results">
            <p className="result-count" role="status">
              {filteredProducts.length > 16
                ? `Hiển thị 16 trên ${filteredProducts.length} mặt hàng phù hợp`
                : `${filteredProducts.length} mặt hàng phù hợp`}
            </p>
            {hasFilters && (
              <button className="home-filter-reset" type="button" onClick={resetFilters}>
                Xóa bộ lọc
              </button>
            )}
          </div>
        )}

        {error ? (
          <ErrorMessage message={error} onRetry={retry} />
        ) : loading ? (
          <LoadingSpinner />
        ) : filteredProducts.length ? (
          <div className="market-grid home-market-grid">
            {filteredProducts
              .sort((a, b) => {
                const rank = (id: string) => {
                  const index = featuredProductIds.indexOf(id);
                  return index < 0 ? 99 : index;
                };
                return rank(a.id) - rank(b.id);
              })
              .slice(0, 16)
              .map(product => (
                <StoreProductCard key={product.id} product={product} />
              ))}
          </div>
        ) : (
          <div className="empty-panel">
            <h3>{hasFilters ? 'Không có mặt hàng phù hợp' : 'Chưa có nguồn hàng đang mở bán'}</h3>
            <p>{hasFilters ? 'Thử chọn lại bộ lọc để xem thêm nguồn hàng.' : 'Bạn có thể tải lại danh sách hoặc quay lại sau.'}</p>
            <button className="btn-secondary" type="button" onClick={hasFilters ? resetFilters : retry}>
              {hasFilters ? 'Xóa bộ lọc' : 'Tải lại nguồn hàng'}
            </button>
          </div>
        )}
      </section>

      <section className="store-suppliers">
        <h2>Mạng lưới <span>hợp tác xã &amp; nhà vườn</span> uy tín</h2>
        <div className="supplier-grid">
          {[...new Map(products.map(product => [product.supplier.id, product.supplier])).values()].map(supplier => (
            <SupplierStoreCard key={supplier.id} supplier={supplier} products={products.filter(product => product.supplierId === supplier.id)} />
          ))}
        </div>
      </section>

      <footer className="store-footer">
        <div className="store-footer-main">
          <section className="store-footer-brand" aria-label="Thông tin FARMGO">
            <Link className="store-footer-logo" to="/customer" aria-label="FARMGO — Trang chủ">
              <img src="/farmgo-logo.png" alt="FARMGO" />
              <span>Nguồn hàng cho F&amp;B</span>
            </Link>
            <h2>Kết nối với chúng tôi</h2>
            <p>Nguồn nông sản từ nhà vườn, dành cho gian bếp chuyên nghiệp.</p>
          </section>

          <section className="store-footer-column">
            <h2>Hỗ trợ khách hàng</h2>
            <div className="store-footer-contact">
              <span>Tư vấn đặt hàng</span>
              <strong>1900 0000</strong>
              <small>Thông tin liên hệ mẫu</small>
            </div>
            <div className="store-footer-contact">
              <span>Hỗ trợ và góp ý</span>
              <strong>hotro@farmgo.example</strong>
              <small>Thông tin liên hệ mẫu</small>
            </div>
            <Link to="/customer/claims">Gửi yêu cầu hỗ trợ</Link>
          </section>

          <section className="store-footer-column">
            <h2>Về FARMGO</h2>
            <p>Nền tảng kết nối nguồn cung nông sản với nhà hàng và quán F&amp;B.</p>
            <Link to="/customer/catalog">Khám phá nguồn hàng</Link>
            <Link to="/supplier">Dành cho nhà cung cấp</Link>
          </section>

          <section className="store-footer-column">
            <h2>Thông tin</h2>
            <Link to="/customer/catalog">Danh mục sản phẩm</Link>
            <Link to="/customer/orders">Đơn hàng của tôi</Link>
            <Link to="/customer/profile">Hồ sơ doanh nghiệp</Link>
            <Link to="/customer/finance">Tài chính và đối soát</Link>
          </section>

          <section className="store-footer-column store-footer-partners">
            <h2>Thanh toán</h2>
            <div className="store-footer-logos" aria-label="Các phương thức thanh toán mô phỏng">
              <span className="store-footer-logo-tile store-footer-logo-bank" aria-label="Chuyển khoản ngân hàng">BANK</span>
              <span className="store-footer-logo-tile store-footer-logo-cod" aria-label="Thanh toán khi nhận hàng">COD</span>
              <span className="store-footer-logo-tile"><img src="/partner-logos/momo.svg" alt="MoMo" /></span>
              <span className="store-footer-logo-tile"><img src="/partner-logos/zalopay.png" alt="ZaloPay" /></span>
            </div>
            <h2 className="store-footer-shipping-title">Đơn vị giao nhận</h2>
            <div className="store-footer-logos" aria-label="Đơn vị giao nhận mô phỏng">
              <span className="store-footer-logo-tile store-footer-ghn"><img src="/partner-logos/ghn.png" alt="" /><b>GHN</b></span>
              <span className="store-footer-logo-tile store-footer-ghtk"><img src="/partner-logos/ghtk.svg" alt="GHTK" /></span>
            </div>
            <small className="store-footer-simulation-note">Thanh toán và giao nhận mô phỏng</small>
          </section>
        </div>
        <div className="store-footer-bottom">
          <span>© FARMGO · Kết nối nhà vườn và quán F&amp;B</span>
          <span>Thông tin liên hệ mẫu</span>
          <a href={import.meta.env.BASE_URL + 'product-photos/credits.md'} target="_blank" rel="noreferrer">Nguồn ảnh sản phẩm</a>
        </div>
      </footer>
    </div>
  );
}
