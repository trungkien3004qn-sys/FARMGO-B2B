import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { getBuyerWallet, hydrateBuyerWalletFromDb, payWithBuyerWallet, saveBuyerWallet } from '../../services/walletService';
import { EscrowModal } from '../../components/shared/EscrowModal';
import type { CheckoutOptions, CheckoutQuote, DeliveryAddress, DeliverySlot } from '../../types';
import {
  BUYER_CHECKOUT_VOUCHERS,
  getBusinessProfiles,
  getDeliveryAddresses,
  saveCustomDeliveryAddress,
  quoteCheckout,
  placeOrder,
  subscribeDemoData,
  getDemoClock,
  nextDeliveryDate,
} from '../../services/demoService';
import { useBuyerCart } from '../../components/shared/useBuyerCart';
import { useCatalog, money } from '../../components/shared/useCatalog';
import { getActiveUserForRole, subscribeAuth } from '../../services/authService';
import { BuyerAuthModal } from '../../components/shared/BuyerAuthModal';
import { FruitPhoto } from '../../components/shared/FruitPhoto';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';
import { LucideIcon } from '../../components/shared/LucideIcon';

export function CheckoutPage() {
  const cart = useBuyerCart();
  const { products } = useCatalog();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPayment = searchParams.get('step') === 'payment';
  const [escrowProtected, setEscrowProtected] = useState(true);
  const [escrowModalOpen, setEscrowModalOpen] = useState(false);
  const [, setWalletHydrated] = useState(0);

  useEffect(() => {
    if (!cart.customerId) return;
    void hydrateBuyerWalletFromDb(cart.customerId).then(() => setWalletHydrated(v => v + 1));
  }, [cart.customerId]);

  const [checkoutOptions, setCheckoutOptions] = useState<CheckoutOptions>({
    orderMode: 'SINGLE',
    carrier: 'GHN',
    paymentMethod: 'FARMGOPAY',
    insurance: false,
  });
  const [shippingVoucherId, setShippingVoucherId] = useState<string>('FREESHIP_35K');
  const [orderVoucherId, setOrderVoucherId] = useState<string>('');
  const [voucherCodeInput, setVoucherCodeInput] = useState<string>('');
  const [voucherFeedback, setVoucherFeedback] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [buyerTaxCode, setBuyerTaxCode] = useState<string>(() => getActiveUserForRole('BUYER')?.taxCode || '');
  const [voucherPanelOpen, setVoucherPanelOpen] = useState<boolean>(true);
  const [minDeliveryDate, setMinDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [deliverySlot, setDeliverySlot] = useState<DeliverySlot>('MORNING');
  const [buyerUser, setBuyerUser] = useState(() => getActiveUserForRole('BUYER'));
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      const active = getActiveUserForRole('BUYER');
      setBuyerUser(active);
      if (active?.taxCode) setBuyerTaxCode(prev => prev || active.taxCode || '');
    };
    sync();
    return subscribeAuth(sync);
  }, []);

  useEffect(() => {
    if (!cart.customerId) return;
    let alive = true;
    getBusinessProfiles()
      .then(profiles => {
        if (!alive) return;
        const found = profiles.find(p => p.id === cart.customerId);
        if (found?.taxCode) setBuyerTaxCode(prev => prev || found.taxCode);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [cart.customerId]);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const value = nextDeliveryDate(await getDemoClock());
      if (live && value) {
        setMinDeliveryDate(value);
        setDeliveryDate(prev => (!prev || prev < value ? value : prev));
      }
    };
    void load();
    const off = subscribeDemoData(() => {
      void load();
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [addressId, setAddressId] = useState('');
  const [addressMode, setAddressMode] = useState<'saved' | 'custom'>('saved');
  const [manualAddress, setManualAddress] = useState({
    label: '',
    address: '',
    phone: '',
  });

  const handleCustomAddressChange = async (field: 'label' | 'address' | 'phone', val: string) => {
    const next = { ...manualAddress, [field]: val };
    setManualAddress(next);
    if (next.address.trim().length >= 3) {
      try {
        const saved = await saveCustomDeliveryAddress({
          customerId: cart.customerId || 'customer-1',
          label: next.label.trim() || 'Địa chỉ nhập tay',
          address: next.address.trim(),
        });
        setAddresses(prev => [saved, ...prev.filter(a => a.id !== saved.id)]);
        setAddressId(saved.id);
      } catch (err) {
        console.error(err);
      }
    }
  };
  const [quoteState, setQuoteState] = useState<{
    key: string;
    value?: CheckoutQuote;
    error?: string;
  }>({ key: '' });
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => subscribeDemoData(() => setRevision(value => value + 1)), []);

  useEffect(() => {
    let disposed = false;
    if (cart.customerId) {
      getDeliveryAddresses(cart.customerId)
        .then(data => {
          if (!disposed) {
            setAddresses(data);
            setAddressId(prev => prev || data[0]?.id || '');
            setError(undefined);
          }
        })
        .catch(err => {
          if (!disposed) setError(err instanceof Error ? err.message : 'Không tải được địa chỉ.');
        });
    }
    return () => {
      disposed = true;
    };
  }, [cart.customerId]);

  const key = JSON.stringify([
    cart.customerId,
    cart.items,
    addressId,
    deliveryDate,
    deliverySlot,
    checkoutOptions,
    shippingVoucherId,
    orderVoucherId,
    buyerTaxCode,
    revision,
    cart.ready,
  ]);

  useEffect(() => {
    let disposed = false;
    if (cart.ready && cart.items.length && addressId && deliveryDate) {
      quoteCheckout({
        customerId: cart.customerId,
        deliveryAddressId: addressId,
        items: cart.items,
        deliveryDate,
        deliverySlot,
        checkoutOptions,
        shippingVoucherId: shippingVoucherId || undefined,
        orderVoucherId: orderVoucherId || undefined,
        buyerTaxCode: buyerTaxCode.trim() || undefined,
      })
        .then(value => {
          if (!disposed) setQuoteState({ key, value });
        })
        .catch(err => {
          if (!disposed)
            setQuoteState({ key, error: err instanceof Error ? err.message : 'Không tính được giá.' });
        });
    }
    return () => {
      disposed = true;
    };
  }, [key, cart.ready, cart.items, cart.customerId, addressId, deliveryDate, deliverySlot, checkoutOptions, shippingVoucherId, orderVoucherId, buyerTaxCode]);

  const quote = quoteState.key === key ? quoteState.value : undefined;
  const requestError = quoteState.key === key ? quoteState.error : undefined;

  const handleApplyVoucherCode = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const raw = voucherCodeInput.trim().toUpperCase();
    if (!raw) {
      setVoucherFeedback({ tone: 'warn', text: 'Vui lòng nhập mã voucher (VD: FREESHIP35, SHIP20K, FARMGO30K, FARMGO50K).' });
      return;
    }
    const found = BUYER_CHECKOUT_VOUCHERS.find(
      v => v.code.toUpperCase() === raw || v.id.toUpperCase() === raw
    );
    if (!found) {
      setVoucherFeedback({ tone: 'err', text: `Mã "${raw}" không tồn tại hoặc đã hết hạn.` });
      return;
    }
    const subtotal = quote?.subtotalVnd ?? 0;
    if (subtotal < found.minSubtotalVnd) {
      const missing = found.minSubtotalVnd - subtotal;
      setVoucherFeedback({
        tone: 'warn',
        text: `Đơn cần tối thiểu ${money(found.minSubtotalVnd)} để dùng mã ${found.code} (còn thiếu ${money(missing)}).`,
      });
      return;
    }
    if (found.type === 'SHIPPING') {
      setShippingVoucherId(found.id);
    } else {
      setOrderVoucherId(found.id);
    }
    setVoucherCodeInput('');
    setVoucherFeedback({ tone: 'ok', text: `Đã áp dụng mã ${found.code} (${found.title}).` });
  };

  const place = async () => {
    if (!buyerUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!isPayment || !quote || submitting || !cart.ready) return;
    setSubmitting(true);
    setError(undefined);
    try {
      const fingerprint = JSON.stringify([
        cart.customerId,
        addressId,
        cart.items,
        deliveryDate,
        deliverySlot,
        checkoutOptions,
        shippingVoucherId,
        orderVoucherId,
        buyerTaxCode,
      ]);
      const storageKey = `farmgo-checkout-attempt-${cart.customerId}`;
      const previous = JSON.parse(localStorage.getItem(storageKey) || 'null') as {
        fingerprint: string;
        requestKey: string;
      } | null;
      const attempt =
        previous?.fingerprint === fingerprint
          ? previous
          : { fingerprint, requestKey: crypto.randomUUID() };
      localStorage.setItem(storageKey, JSON.stringify(attempt));

      if (checkoutOptions.paymentMethod === 'FARMGOPAY') {
        const payRes = payWithBuyerWallet(cart.customerId, attempt.requestKey, quote.totalVnd);
        if (!payRes.success) {
          setError(payRes.message || 'Thanh toán qua Ví FarmGoPay thất bại.');
          setSubmitting(false);
          return;
        }
      }

      const order = await placeOrder({
        requestKey: attempt.requestKey,
        customerId: cart.customerId,
        deliveryAddressId: addressId,
        items: cart.items,
        deliveryDate,
        deliverySlot,
        checkoutOptions,
        shippingVoucherId: shippingVoucherId || undefined,
        orderVoucherId: orderVoucherId || undefined,
        buyerTaxCode: buyerTaxCode.trim() || undefined,
      });

      try {
        const bw = getBuyerWallet(cart.customerId);
        const txn = bw.transactions.find(t => t.orderId === attempt.requestKey);
        if (txn) {
          txn.orderId = order.id;
          txn.description = `Thanh toán đơn hàng FARMGO #${order.id}`;
          saveBuyerWallet(bw);
        }
      } catch {}

      const cleared = cart.clear();
      if (cleared) {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          /* Keep key for idempotency */
        }
      }
      navigate(`/customer/orders/${order.id}`, { state: { placedTotal: order.totalVnd } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được đơn.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!cart.ready) return cart.error ? <ErrorMessage message={cart.error} /> : <LoadingSpinner />;
  if (!buyerUser) {
    return (
      <div className="taste-empty-state">
        <div className="empty-icon-wrap" aria-hidden="true">
          <LucideIcon name="shoppingCart" size={32} color="#12633f" />
        </div>
        <h1>Đăng nhập Bên mua để tiếp tục đặt hàng</h1>
        <p>Bạn cần đăng nhập hoặc tạo tài khoản Bên mua F&amp;B để xem giỏ hàng và đặt hàng nông sản.</p>
        <div className="action-row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn-primary" onClick={() => setAuthModalOpen(true)}>
            Đăng nhập / Đăng ký để mua
          </button>
          <Link className="btn-secondary" to="/customer/catalog">
            Tiếp tục xem nông sản
          </Link>
        </div>
        <EscrowModal
        isOpen={escrowModalOpen}
        onClose={() => setEscrowModalOpen(false)}
        onProceedTopUp={() => navigate('/customer/wallet')}
      />
      <BuyerAuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={() => setAuthModalOpen(false)}
        />
      </div>
    );
  }
  if (!cart.items.length) {
    return (
      <div className="taste-empty-state">
        <div className="empty-icon-wrap" aria-hidden="true">
          <LucideIcon name="shoppingCart" size={32} color="#94a3b8" />
        </div>
        <h1>Giỏ hàng nguyên liệu đang trống</h1>
        <p>Chọn các mặt hàng nông sản sỉ từ hợp tác xã để lên đơn cung ứng cho nhà hàng.</p>
        <Link className="btn-taste-reset" to="/customer/catalog">
          ← Đến Chợ Nông Sản Sỉ
        </Link>
      </div>
    );
  }

  return (
    <div className="taste-checkout-page"><div className="page-heading"><div><h1>{isPayment ? 'Thanh toán đơn hàng' : 'Kiểm tra giỏ hàng'}</h1><p>Kiểm tra nguyên liệu, địa chỉ nhận và phương thức thanh toán.</p></div></div>
      {/* Checkout Progress Stepper */}
      <div className="taste-checkout-stepper">
        <div className={`step-item ${!isPayment ? 'is-active' : 'is-completed'}`}>
          <span className="step-num">{isPayment ? <LucideIcon name="check" size={12} strokeWidth={3} /> : '1'}</span>
          <span className="step-label">Kiểm tra giỏ hàng &amp; Địa chỉ</span>
        </div>
        <div className="step-connector"></div>
        <div className={`step-item ${isPayment ? 'is-active' : ''}`}>
          <span className="step-num">2</span>
          <span className="step-label">Voucher &amp; Xác nhận đặt hàng</span>
        </div>
      </div>

      {(error || cart.error || requestError) && (
        <ErrorMessage message={error || cart.error || requestError!} />
      )}

      <div className="taste-checkout-layout">
        {/* Left Column: Form Details & Items */}
        <div className="taste-checkout-main">
          {/* Step 1 Content: Cart Lines */}
          <section className="taste-checkout-card">
            <div className="checkout-card-header">
              <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <LucideIcon name="package" size={20} /> Danh sách nông sản đặt mua ({cart.items.length})
              </h2>
              <Link to="/customer/catalog" className="header-secondary-link">+ Thêm mặt hàng</Link>
            </div>

            <div className="cart-lines-list">
              <AnimatePresence mode="popLayout" initial={false}>
                {cart.items.map(item => {
                  const product = products.find(value => value.id === item.productId);
                  const price = quote?.items.find(value => value.productId === item.productId);
                  return (
                    <motion.div
                      className="taste-cart-row"
                      key={item.productId}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{
                        opacity: 0,
                        scale: 0.85,
                        transition: { duration: 0.22, ease: 'easeOut' },
                      }}
                      transition={{
                        layout: { type: 'spring', damping: 25, stiffness: 350 },
                        opacity: { duration: 0.2 },
                      }}
                    >
                      <div className="taste-cart-photo">
                        <FruitPhoto
                          id={product?.commodityId || item.productId}
                          name={product?.name || price?.productName || 'Sản phẩm'}
                          imageUrl={product?.imageUrl}
                        />
                      </div>
                      <div className="taste-cart-info">
                        <strong className="cart-item-name">
                          {product?.name || price?.productName || 'Nông sản B2B'}
                        </strong>
                        <span className="cart-item-supplier">
                          <LucideIcon name="building" size={14} /> {product?.supplier.name || price?.supplierName || 'Nhà cung cấp FARMGO'}
                        </span>
                        <span className="cart-item-unit-price">
                          Đơn giá: {price ? `${money(price.unitPriceVnd)}/kg` : product ? `${money(product.publicPricePerKg)}/kg` : '—'}
                          {item.quantityKg >= 10 && (
                            <span style={{ marginLeft: '6px', padding: '1px 6px', borderRadius: '5px', background: '#dcfce7', color: '#15803d', fontSize: '0.74rem', fontWeight: 700 }}>
                              Giảm sỉ -{money(Math.max(0, Math.round(((product?.publicPricePerKg ?? price?.unitPriceVnd ?? 0) - (price?.unitPriceVnd ?? product?.publicPricePerKg ?? 0)) * item.quantityKg)))}
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="taste-cart-stepper-wrap">
                        <div className="qty-stepper-box">
                          <button
                            type="button"
                            className="qty-btn"
                            disabled={submitting || item.quantityKg <= 1}
                            onClick={() => cart.quantity(item.productId, Math.max(1, item.quantityKg - 5))}
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={item.quantityKg}
                            disabled={submitting}
                            onChange={e => cart.quantity(item.productId, Number(e.target.value))}
                            aria-label={`Số kg ${product?.name || item.productId}`}
                          />
                          <span className="qty-suffix">kg</span>
                          <button
                            type="button"
                            className="qty-btn"
                            disabled={submitting}
                            onClick={() => cart.quantity(item.productId, item.quantityKg + 5)}
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="taste-cart-subtotal">
                        <strong className="line-total-num">
                          {price ? money(price.lineTotalVnd) : '—'}
                        </strong>
                      </div>

                      <button
                        type="button"
                        className="taste-cart-remove-btn"
                        disabled={submitting}
                        onClick={() => cart.remove(item.productId)}
                        title="Xóa khỏi đơn"
                      >
                        <LucideIcon name="trash" size={15} />
                      </button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </section>

          {/* Delivery Address Section */}
          <section className="taste-checkout-card">
            <div className="checkout-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h2><LucideIcon name="mapPin" size={18} /> Địa chỉ giao nhận &amp; Cơ sở nhận hàng</h2>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setAddressMode('saved')}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '8px',
                    border: addressMode === 'saved' ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                    background: addressMode === 'saved' ? '#f0fdf4' : '#fff',
                    color: addressMode === 'saved' ? '#15803d' : '#64748b',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  📍 Địa chỉ có sẵn
                </button>
                <button
                  type="button"
                  onClick={() => setAddressMode('custom')}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '8px',
                    border: addressMode === 'custom' ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                    background: addressMode === 'custom' ? '#f0fdf4' : '#fff',
                    color: addressMode === 'custom' ? '#15803d' : '#64748b',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  ✍️ Nhập tay địa chỉ mới
                </button>
              </div>
            </div>

            {addressMode === 'saved' ? (
              <div className="address-cards-grid">
                {addresses.map(address => (
                  <label
                    key={address.id}
                    className={`taste-address-card ${addressId === address.id ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={addressId === address.id}
                      onChange={() => setAddressId(address.id)}
                      disabled={submitting}
                    />
                    <div className="address-card-body">
                      <div className="address-label-row">
                        <strong className="address-label-title">{address.label}</strong>
                        {addressId === address.id && <span className="default-pill">Đang chọn</span>}
                      </div>
                      <p className="address-text">{address.address}</p>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div style={{ background: '#f8fafc', padding: '18px', borderRadius: '12px', border: '1.5px dashed #cbd5e1' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Tên quán / Cơ sở F&amp;B *
                    </label>
                    <input
                      value={manualAddress.label}
                      onChange={e => handleCustomAddressChange('label', e.target.value)}
                      placeholder="Ví dụ: The Coffee House - Chi nhánh Hai Bà Trưng"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Số điện thoại nhận hàng
                    </label>
                    <input
                      value={manualAddress.phone}
                      onChange={e => handleCustomAddressChange('phone', e.target.value)}
                      placeholder="Ví dụ: 0901234567"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Địa chỉ chi tiết nhận hàng (Số nhà, đường, phường, quận, TP) *
                  </label>
                  <input
                    value={manualAddress.address}
                    onChange={e => handleCustomAddressChange('address', e.target.value)}
                    placeholder="Ví dụ: 123 Hai Bà Trưng, Phường Bến Nghé, Quận 1, TP.HCM"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box' }}
                  />
                  <small style={{ color: '#16a34a', display: 'block', marginTop: '6px', fontWeight: 500 }}>
                    💡 Địa chỉ nhập tay sẽ được tự động áp dụng trực tiếp cho đơn hàng này.
                  </small>
                </div>
              </div>
            )}
          </section>

          {/* F&B Tax Code Info */}
          <section className="taste-checkout-card">
            <div className="checkout-card-header">
              <h2><LucideIcon name="clipboardList" size={18} /> Thông tin doanh nghiệp F&amp;B &amp; Mã số thuế</h2>
            </div>
            <div className="checkout-tax-row">
              <label htmlFor="checkout-tax-code">
                Mã số thuế doanh nghiệp F&amp;B (MST)
                <input
                  id="checkout-tax-code"
                  type="text"
                  value={buyerTaxCode}
                  disabled={submitting}
                  onChange={e => setBuyerTaxCode(e.target.value)}
                  placeholder="Nhập mã số thuế cơ sở F&B (VD: 0312867172)"
                />
              </label>
              <span className="checkout-tax-hint">
                {buyerTaxCode.trim()
                  ? `Lưu MST ${buyerTaxCode.trim()} vào hồ sơ đơn demo (chưa hỗ trợ phát hành hóa đơn VAT).`
                  : 'Chỉ lưu thông tin doanh nghiệp trong phiên demo (chưa hỗ trợ phát hành hóa đơn VAT). Có thể cập nhật sẵn trong Tài khoản.'}
              </span>
            </div>
          </section>

          {/* Shopee-style FARMGO Voucher Selector & Promo Code Input (Always Visible) */}
          <section className="taste-checkout-card checkout-voucher-card" id="checkout-vouchers">
            <div className="checkout-card-header">
              <h2><LucideIcon name="tag" size={18} /> Áp mã FARMGO Voucher</h2>
              <button
                type="button"
                className="voucher-toggle-btn"
                onClick={() => setVoucherPanelOpen(v => !v)}
              >
                {voucherPanelOpen ? 'Thu gọn danh sách' : 'Xem mã có sẵn'}
              </button>
            </div>

            <form className="voucher-code-form" onSubmit={handleApplyVoucherCode}>
              <input
                type="text"
                value={voucherCodeInput}
                disabled={submitting}
                onChange={e => {
                  setVoucherCodeInput(e.target.value);
                  if (voucherFeedback) setVoucherFeedback(null);
                }}
                placeholder="Nhập mã voucher (VD: FREESHIP35, SHIP20K, FARMGO30K, FARMGO50K)..."
                aria-label="Nhập mã voucher FARMGO"
              />
              <button type="submit" className="voucher-apply-btn" disabled={submitting}>
                Áp dụng
              </button>
            </form>

            {voucherFeedback && (
              <p className={`voucher-feedback is-${voucherFeedback.tone}`} role="status">
                {voucherFeedback.text}
              </p>
            )}

            {voucherPanelOpen && (
              <div className="shopee-voucher-grid">
                {BUYER_CHECKOUT_VOUCHERS.map(voucher => {
                  const subtotal = quote?.subtotalVnd ?? 0;
                  const eligible = subtotal >= voucher.minSubtotalVnd;
                  const isShipping = voucher.type === 'SHIPPING';
                  const isSelected = isShipping
                    ? shippingVoucherId === voucher.id
                    : orderVoucherId === voucher.id;
                  const missing = Math.max(0, voucher.minSubtotalVnd - subtotal);

                  return (
                    <button
                      key={voucher.id}
                      type="button"
                      disabled={submitting || !eligible}
                      className={`shopee-voucher-ticket ${isShipping ? 'is-shipping' : 'is-order'} ${isSelected ? 'is-selected' : ''} ${!eligible ? 'is-disabled' : ''}`}
                      onClick={() => {
                        setVoucherFeedback(null);
                        if (isShipping) {
                          setShippingVoucherId(prev => (prev === voucher.id ? '' : voucher.id));
                        } else {
                          setOrderVoucherId(prev => (prev === voucher.id ? '' : voucher.id));
                        }
                      }}
                    >
                      <div className="voucher-stub">
                        <span>{voucher.badge}</span>
                        <small>{voucher.code}</small>
                      </div>
                      <div className="voucher-body">
                        <strong>{voucher.title}</strong>
                        <span>{voucher.description}</span>
                        {!eligible ? (
                          <small className="voucher-missing">Mua thêm {money(missing)} để áp dụng</small>
                        ) : (
                          <small className="voucher-ok">{isSelected ? 'Đang áp dụng' : 'Đủ điều kiện áp dụng'}</small>
                        )}
                      </div>
                      <span className={`voucher-radio ${isSelected ? 'is-checked' : ''}`} aria-hidden="true">
                        {isSelected ? <LucideIcon name="check" size={12} strokeWidth={3} /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 2 Content: Shipping Mode & Payment */}
          {isPayment && (
            <>
              {/* Order Mode (Single vs Group) */}
              <section className="taste-checkout-card">
                <div className="checkout-card-header">
                  <h2><LucideIcon name="truck" size={18} /> Hình thức gom chuyến &amp; Vận chuyển</h2>
                </div>
                <div className="options-cards-grid">
                  <label
                    className={`taste-option-card ${checkoutOptions.orderMode === 'SINGLE' ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="order-mode"
                      disabled={submitting}
                      checked={checkoutOptions.orderMode === 'SINGLE'}
                      onChange={() => setCheckoutOptions({ ...checkoutOptions, orderMode: 'SINGLE' })}
                    />
                    <div className="option-body">
                      <strong><LucideIcon name="zap" size={16} /> Giao Hỏa Tốc (Nhanh trong 2–3 giờ · 45.000đ)</strong>
                      <p>Xe tải lạnh ưu tiên đi thẳng từ vườn Gia Lai đến quán trong 2–3 giờ (cao hơn giao thường 25.000đ).</p>
                    </div>
                  </label>

                  <label
                    className={`taste-option-card ${checkoutOptions.orderMode === 'GROUP' ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="order-mode"
                      disabled={submitting}
                      checked={checkoutOptions.orderMode === 'GROUP'}
                      onChange={() => setCheckoutOptions({ ...checkoutOptions, orderMode: 'GROUP' })}
                    />
                    <div className="option-body">
                      <strong><LucideIcon name="truck" size={16} /> Giao Thường / Ghép Chuyến (20.000đ)</strong>
                      <p>Giao theo ngày và khung giờ bạn chọn (05:00-07:00 sáng hoặc 13:00-15:00 chiều), ghép chuyến tiết kiệm cước.</p>
                    </div>
                  </label>
                </div>

                {checkoutOptions.orderMode === 'GROUP' ? (
                  <div className="checkout-schedule-picker" role="group" aria-label="Chọn ngày và ca giao hàng">
                    <label htmlFor="checkout-delivery-date">
                      <span>Ngày giao hàng</span>
                      <input
                        id="checkout-delivery-date"
                        type="date"
                        min={minDeliveryDate}
                        value={deliveryDate}
                        disabled={submitting}
                        onChange={e => setDeliveryDate(e.target.value || minDeliveryDate)}
                      />
                    </label>
                    <div className="checkout-slot-selector">
                      <span>Khung giờ giao</span>
                      <div className="checkout-slot-buttons">
                        <button
                          type="button"
                          className={deliverySlot === 'MORNING' ? 'is-active' : ''}
                          aria-pressed={deliverySlot === 'MORNING'}
                          disabled={submitting}
                          onClick={() => setDeliverySlot('MORNING')}
                        >
                          Ca sáng (05:00 - 07:00)
                        </button>
                        <button
                          type="button"
                          className={deliverySlot === 'AFTERNOON' ? 'is-active' : ''}
                          aria-pressed={deliverySlot === 'AFTERNOON'}
                          disabled={submitting}
                          onClick={() => setDeliverySlot('AFTERNOON')}
                        >
                          Ca chiều (13:00 - 15:00)
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="checkout-express-schedule-note">
                    Giao hỏa tốc: xe lạnh đi thẳng từ vườn trong 2-3 giờ kể từ khi nhà vườn xác nhận đơn (không phụ thuộc ca ghép chuyến).
                  </p>
                )}
              </section>

              {/* Payment Method Selector + Escrow Protection */}
              <section className="taste-checkout-card">
                <div className="checkout-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <h2><LucideIcon name="creditCard" size={18} /> Phương thức thanh toán &amp; Ký quỹ Escrow</h2>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setEscrowModalOpen(true)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '0.82rem', borderRadius: '8px' }}
                  >
                    <LucideIcon name="shieldCheck" size={15} /> Cơ chế Ký quỹ Escrow
                  </button>
                </div>
                <div className="options-cards-grid">
                  <label
                    className={`taste-option-card ${checkoutOptions.paymentMethod === 'FARMGOPAY' ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      disabled={submitting}
                      checked={checkoutOptions.paymentMethod === 'FARMGOPAY'}
                      onChange={() => setCheckoutOptions({ ...checkoutOptions, paymentMethod: 'FARMGOPAY' })}
                    />
                    <div className="option-body">
                      <strong><LucideIcon name="wallet" size={16} /> Ví FarmGoPay</strong>
                      <p>Thanh toán nhanh 1 chạm từ số dư tài khoản doanh nghiệp F&amp;B.</p>
                    </div>
                  </label>

                  <label
                    className={`taste-option-card ${checkoutOptions.paymentMethod === 'BANK' ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      disabled={submitting}
                      checked={checkoutOptions.paymentMethod === 'BANK'}
                      onChange={() => setCheckoutOptions({ ...checkoutOptions, paymentMethod: 'BANK' })}
                    />
                    <div className="option-body">
                      <strong><LucideIcon name="building" size={16} /> Chuyển khoản ngân hàng (VietQR - mô phỏng)</strong>
                      <p>Chuyển khoản doanh nghiệp giả lập kèm mã đơn hàng (demo chưa hỗ trợ xuất hóa đơn VAT).</p>
                    </div>
                  </label>

                  <label
                    className={`taste-option-card ${checkoutOptions.paymentMethod === 'COD' ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      disabled={submitting}
                      checked={checkoutOptions.paymentMethod === 'COD'}
                      onChange={() => setCheckoutOptions({ ...checkoutOptions, paymentMethod: 'COD' })}
                    />
                    <div className="option-body">
                      <strong><LucideIcon name="truck" size={16} /> Thanh toán khi nhận hàng (COD)</strong>
                      <p>Kiểm hàng tươi tại quán và thanh toán trực tiếp cho tài xế giao nhận.</p>
                    </div>
                  </label>
                </div>

                {checkoutOptions.paymentMethod === 'FARMGOPAY' && (() => {
                  const w = getBuyerWallet(cart.customerId);
                  const hasEnough = !quote || w.balanceVnd >= quote.totalVnd;
                  return (
                    <div className="farmgopay-balance-banner">
                      <div className="balance-info-row">
                        <span>Số dư Ví Ký Quỹ FarmGoPay:</span>
                        <strong className="balance-number">{money(w.balanceVnd)}</strong>
                        {hasEnough ? (
                          <span className="balance-status-badge is-ok"><LucideIcon name="checkCircle" size={14} /> Đủ số dư ký quỹ</span>
                        ) : (
                          <span className="balance-status-badge is-low"><LucideIcon name="alertTriangle" size={14} /> Số dư chưa đủ</span>
                        )}
                      </div>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: '10px', fontSize: '0.86rem', color: '#14532d', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={escrowProtected}
                          onChange={e => setEscrowProtected(e.target.checked)}
                          style={{ marginTop: '3px', accentColor: '#166534' }}
                        />
                        <span>
                          <strong>Bảo chứng Ký quỹ Escrow (miễn phí):</strong> Phong tỏa tiền hàng an toàn, chỉ giải ngân cho Nhà vườn sau khi bạn kiểm tra QC &amp; xác nhận nhận hàng đủ chuẩn.
                        </span>
                      </label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginTop: '10px' }}>
                        <Link to="/customer/wallet" className="topup-link-btn">
                          + Nạp thêm vào Ví Ký Quỹ FarmGoPay →
                        </Link>
                        <button
                          type="button"
                          onClick={() => setEscrowModalOpen(true)}
                          style={{ border: 0, background: 'transparent', color: '#15803d', fontWeight: 600, fontSize: '0.84rem', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                        >
                          Xem quy trình 4 bước Escrow
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </section>
            </>
          )}
        </div>

        {/* Right Rail: Sticky Order Summary Card */}
        <aside className="taste-checkout-sidebar">
          <div className="taste-summary-card">
            <h2>Tóm tắt đơn hàng</h2>

            <div className="summary-delivery-meta">
              <div className="meta-row">
                <span>Hình thức giao:</span>
                <strong>{checkoutOptions.orderMode === 'SINGLE' ? 'Giao Hỏa Tốc' : 'Giao Thường / Ghép Chuyến'}</strong>
              </div>
              {checkoutOptions.orderMode === 'SINGLE' ? (
                <div className="meta-row">
                  <span>Thời gian dự kiến:</span>
                  <strong>Nhanh trong 2-3 giờ</strong>
                </div>
              ) : (
                <>
                  <div className="meta-row">
                    <span>Ngày nhận hàng:</span>
                    <strong>{deliveryDate ? deliveryDate.split('-').reverse().join('/') : 'Chưa chọn'}</strong>
                  </div>
                  <div className="meta-row">
                    <span>Khung giờ giao:</span>
                    <strong>{deliverySlot === 'AFTERNOON' ? '13:00 - 15:00 chiều' : '05:00 - 07:00 sáng'}</strong>
                  </div>
                </>
              )}
              {buyerTaxCode.trim() && (
                <div className="meta-row">
                  <span>Mã số thuế (MST):</span>
                  <strong>{buyerTaxCode.trim()}</strong>
                </div>
              )}
            </div>

            {/* Shopee-style quick Voucher bar inside summary */}
            <div className="summary-voucher-bar">
              <div className="summary-voucher-head">
                <span><LucideIcon name="tag" size={15} /> FARMGO Voucher</span>
                {isPayment ? (
                  <a href="#checkout-vouchers" onClick={() => setVoucherPanelOpen(true)}>
                    Chọn / Đổi mã ›
                  </a>
                ) : (
                  <button
                    type="button"
                    className="summary-voucher-link"
                    onClick={() => {
                      setSearchParams({ step: 'payment' });
                      setVoucherPanelOpen(true);
                    }}
                  >
                    Chọn mã ›
                  </button>
                )}
              </div>
              <div className="summary-voucher-chips">
                {(quote?.shippingDiscountVnd ?? 0) > 0 && (
                  <span className="voucher-chip is-ship">
                    Freeship -{money(quote!.shippingDiscountVnd!)}
                  </span>
                )}
                {(quote?.orderDiscountVnd ?? 0) > 0 && (
                  <span className="voucher-chip is-order">
                    Giảm đơn -{money(quote!.orderDiscountVnd!)}
                  </span>
                )}
                {!(quote?.shippingDiscountVnd) && !(quote?.orderDiscountVnd) && (
                  <span className="voucher-chip is-empty">Chưa áp dụng mã giảm giá</span>
                )}
              </div>
            </div>

            <div className="summary-breakdown">
              {quote ? (() => {
                const originalSubtotalVnd = cart.items.reduce((sum, item) => {
                  const prod = products.find(p => p.id === item.productId);
                  const baseUnit = prod?.publicPricePerKg ?? quote.items.find(q => q.productId === item.productId)?.unitPriceVnd ?? 0;
                  return sum + baseUnit * item.quantityKg;
                }, 0);
                const wholesaleSavedVnd = Math.max(0, originalSubtotalVnd - quote.subtotalVnd);
                const shipSavedVnd = quote.shippingDiscountVnd ?? 0;
                const orderSavedVnd = quote.orderDiscountVnd ?? 0;
                const totalAllSavedVnd = wholesaleSavedVnd + shipSavedVnd + orderSavedVnd;
                return (
                  <>
                    <div className="breakdown-row">
                      <span>Tổng tiền hàng giá gốc ({cart.items.length} món)</span>
                      <strong className="num-val">{money(originalSubtotalVnd)}</strong>
                    </div>
                    {wholesaleSavedVnd > 0 && (
                      <div className="breakdown-row is-discount">
                        <span>Giảm giá mua sỉ (số lượng lớn)</span>
                        <strong className="num-val">-{money(wholesaleSavedVnd)}</strong>
                      </div>
                    )}
                    <div className="breakdown-row">
                      <span>Cước vận chuyển</span>
                      <strong className="num-val">{money(quote.shippingFeeVnd)}</strong>
                    </div>
                    {shipSavedVnd > 0 && (
                      <div className="breakdown-row is-discount">
                        <span>Voucher vận chuyển</span>
                        <strong className="num-val">-{money(shipSavedVnd)}</strong>
                      </div>
                    )}
                    {orderSavedVnd > 0 && (
                      <div className="breakdown-row is-discount">
                        <span>Voucher giảm giá đơn hàng</span>
                        <strong className="num-val">-{money(orderSavedVnd)}</strong>
                      </div>
                    )}
                    {totalAllSavedVnd > 0 && (
                      <div className="breakdown-row is-discount" style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '8px', marginTop: '4px' }}>
                        <span><strong>Tổng tiền được giảm</strong></span>
                        <strong className="num-val">-{money(totalAllSavedVnd)}</strong>
                      </div>
                    )}
                  </>
                );
              })() : (
                !requestError && <LoadingSpinner text="Đang tính cước & ưu đãi..." />
              )}
            </div>

            {/* Total Row */}
            {quote && (() => {
              const originalSubtotalVnd = cart.items.reduce((sum, item) => {
                const prod = products.find(p => p.id === item.productId);
                const baseUnit = prod?.publicPricePerKg ?? quote.items.find(q => q.productId === item.productId)?.unitPriceVnd ?? 0;
                return sum + baseUnit * item.quantityKg;
              }, 0);
              const totalAllSavedVnd =
                Math.max(0, originalSubtotalVnd - quote.subtotalVnd) +
                (quote.shippingDiscountVnd ?? 0) +
                (quote.orderDiscountVnd ?? 0);
              return (
                <div className="summary-total-row">
                  <span className="total-label">Tổng thanh toán</span>
                  <div className="total-price-wrap">
                    <span className="total-num">{money(quote.totalVnd)}</span>
                    {totalAllSavedVnd > 0 ? (
                      <small className="vat-hint is-saving">
                        Tổng tiết kiệm {money(totalAllSavedVnd)} (Giảm sỉ &amp; Voucher)
                      </small>
                    ) : (
                      <small className="vat-hint">(Chưa gồm VAT, đơn demo mô phỏng)</small>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Action Buttons */}
            <div className="summary-cta-group">
              {isPayment ? (
                <>
                  <button
                    type="button"
                    className="btn-taste-place-order"
                    disabled={submitting || !quote}
                    onClick={place}
                  >
                    {submitting ? 'Đang tạo đơn hàng...' : (!quote ? 'Đang tính toán cước & giá...' : <><LucideIcon name="checkCircle" size={16} /> Xác nhận đặt hàng</>)}
                  </button>
                  <button
                    type="button"
                    className="btn-taste-back"
                    disabled={submitting}
                    onClick={() => setSearchParams({})}
                  >
                    ← Quay lại kiểm tra đơn hàng
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn-taste-proceed"
                  disabled={submitting || !cart.items.length}
                  onClick={() => {
                    setSearchParams({ step: 'payment' });
                    window.scrollTo(0, 0);
                  }}
                >
                  Tiến hành đặt hàng →
                </button>
              )}
            </div>

            <p className="summary-disclaimer">
              <strong>Giao dịch mô phỏng (Demo):</strong> không phát sinh thanh toán thật, không xuất hóa đơn VAT.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
