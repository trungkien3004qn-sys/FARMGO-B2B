import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useDemoData } from '../components/shared/useDemoData';
import * as api from '../services/demoService';
import { API_BASE_URL } from '../services/apiClient';
import { useCatalog, money } from '../components/shared/useCatalog';
import { FruitPhoto } from '../components/shared/FruitPhoto';
import { LoadingSpinner, ErrorMessage } from '../components/shared/Feedback';
import { SmartQrCode } from '../components/shared/SmartQrCode';
import { LucideIcon } from '../components/shared/LucideIcon';
import './farm-bio.css';

interface FarmBioData {
  farmName: string;
  tagline: string;
  ownerName: string;
  phone: string;
  gardenAddress: string;
  farmScale: string;
  altitude: string;
  foundedYear: string;
  vietGapCode: string;
  story: string;
  facebookUrl: string;
  zaloUrl: string;
  tiktokUrl: string;
  coverImage?: string;
}

export function FarmBioPage() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const state = useDemoData(async () => {
    const [suppliers, profiles] = await Promise.all([
      api.getSuppliers(),
      api.getBusinessProfiles(),
    ]);
    return { suppliers, profiles };
  });

  const { products, loading, error } = useCatalog();

  const targetId = supplierId || 'supplier-1';
  const supplier = state.data?.suppliers.find(s => s.id === targetId) || state.data?.suppliers[0];
  const profile = state.data?.profiles.find(p => p.id === (supplier?.id || targetId));

  const [remoteBio, setRemoteBio] = useState<Partial<FarmBioData> | null>(null);
  const resolvedId = supplier?.id || targetId;

  useEffect(() => {
    let active = true;
    void fetch(`${API_BASE_URL}/supplier-profiles`, { signal: AbortSignal.timeout(8000) })
      .then(res => (res.ok ? res.json() : null))
      .then((rows: any[] | null) => {
        if (!active || !Array.isArray(rows)) return;
        const remote = rows.find(r => r.userId === resolvedId) || rows[0];
        if (!remote) return;
        let parsed: Partial<FarmBioData> = {};
        if (typeof remote.description === 'string' && remote.description.trim().startsWith('{')) {
          try {
            parsed = JSON.parse(remote.description);
          } catch {
            parsed = { story: remote.description };
          }
        } else if (remote.description) {
          parsed = { story: remote.description };
        }
        setRemoteBio({
          ...parsed,
          farmName: remote.businessName || parsed.farmName,
          ownerName: remote.contactName || parsed.ownerName,
          phone: remote.phone || parsed.phone,
          gardenAddress: remote.address || parsed.gardenAddress,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [resolvedId]);

  // Load custom profile synced from Supabase (with local fallback)
  const storageKey = `farmgo-seller-profile-${supplier?.id || 'default'}`;
  const customBio: FarmBioData = useMemo(() => {
    let localSaved: Partial<FarmBioData> | null = null;
    try {
      localSaved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    } catch {
      /* ignore */
    }

    const base: FarmBioData = {
      farmName: supplier?.name || profile?.businessName || 'Nhà Vườn Chú Sáu',
      tagline: 'Chuyên canh nông sản cao nguyên Gia Lai đạt chuẩn VietGAP cho chuỗi F&B',
      ownerName: profile?.contactName || supplier?.name || 'Nhà Vườn Chú Sáu',
      phone: supplier?.phone || profile?.phone || '0918 234 567',
      gardenAddress: supplier?.gardenAddress || profile?.address || 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
      farmScale: profile?.farmAreaHa ? `${profile.farmAreaHa} Hecta` : '5 Hecta',
      altitude: 'Cao nguyên Gia Lai (700m – 900m)',
      foundedYear: '2018',
      vietGapCode: 'VietGAP-GL-2024-8839',
      story: 'Nông trại canh tác theo quy trình nông nghiệp sạch tại vùng cao nguyên Gia Lai, thu hoạch tươi mỗi sáng và đóng gói tiêu chuẩn B2B cho các chuỗi F&B trên toàn quốc.',
      facebookUrl: 'https://facebook.com/farmgo.gialai',
      zaloUrl: `https://zalo.me/${(supplier?.phone || profile?.phone || '0918234567').replace(/\D/g, '')}`,
      tiktokUrl: 'https://tiktok.com/@farmgo.gialai',
    };
    return {
      ...base,
      ...(localSaved || {}),
      ...(remoteBio || {}),
    };
  }, [storageKey, supplier, profile, remoteBio]);

  const farmProducts = useMemo(() => {
    return products.filter(p => p.supplierId === (supplier?.id || 'supplier-1'));
  }, [products, supplier]);

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: customBio.farmName,
        text: customBio.tagline,
        url: window.location.href,
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!state.data || loading) return <LoadingSpinner />;
  if (state.error || error) return <ErrorMessage message={state.error || error!} />;

  return (
    <div className="farm-bio-viewport">
      {/* Mobile Card Container */}
      <div className="farm-bio-card-wrapper">
        {/* Cover Photo Banner */}
        <div className="farm-bio-cover">
          <div className="cover-badge-top">
            <span className="platform-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <LucideIcon name="leaf" size={13} /> FARMGO VERIFIED FARM
            </span>
            <button 
              type="button" 
              className="btn-qr-trigger" 
              onClick={() => setShowQrModal(true)}
              title="Xem mã QR của nhà vườn"
              aria-label="Xem mã QR"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <LucideIcon name="qrCode" size={14} /> Mã QR
            </button>
          </div>
        </div>

        {/* Avatar & Header */}
        <div className="farm-bio-header">
          <div className="farm-avatar-ring">
            <span className="avatar-initial" aria-hidden="true">
              {customBio.ownerName.charAt(0) || 'F'}
            </span>
            <span className="verified-check" title="Nông trại đã kiểm duyệt VietGAP">
              <LucideIcon name="check" size={12} strokeWidth={3} />
            </span>
          </div>

          <h1 className="farm-title-text">{customBio.farmName}</h1>
          <p className="farm-tagline-text">{customBio.tagline}</p>
          <div className="farm-owner-label">
            <span>Đại diện: <strong>{customBio.ownerName}</strong></span>
            <span>•</span>
            <span>HTX thành lập: {customBio.foundedYear}</span>
          </div>

          {/* Metric Badges Pills */}
          <div className="farm-metrics-pills">
            <span className="bio-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <LucideIcon name="sprout" size={13} color="#15803d" /> {customBio.farmScale}
            </span>
            <span className="bio-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <LucideIcon name="mountain" size={13} color="#0369a1" /> {customBio.altitude}
            </span>
            <span className="bio-pill cert-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <LucideIcon name="shieldCheck" size={13} color="#b45309" /> {customBio.vietGapCode}
            </span>
          </div>
        </div>

        {/* Omnichannel Action Buttons (Biolink style) */}
        <div className="farm-bio-links-section">
          <a 
            href={customBio.zaloUrl} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="bio-action-link link-zalo"
          >
            <span className="link-icon"><LucideIcon name="messageCircle" size={20} /></span>
            <div className="link-label-wrap">
              <strong>Nhắn tin Zalo với Chủ Vườn</strong>
              <small>Tư vấn báo giá sỉ &amp; mẫu thử ({customBio.phone})</small>
            </div>
            <span className="link-arrow">→</span>
          </a>

          <a 
            href={customBio.facebookUrl} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="bio-action-link link-facebook"
          >
            <span className="link-icon"><LucideIcon name="globe" size={20} /></span>
            <div className="link-label-wrap">
              <strong>Fanpage Nông Trại Facebook</strong>
              <small>Xem cập nhật vụ mùa &amp; hình ảnh nhật ký canh tác</small>
            </div>
            <span className="link-arrow">→</span>
          </a>

          <a 
            href={customBio.tiktokUrl} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="bio-action-link link-tiktok"
          >
            <span className="link-icon"><LucideIcon name="music" size={20} /></span>
            <div className="link-label-wrap">
              <strong>Kênh TikTok Nhà Nông</strong>
              <small>Xem video thực địa thu hoạch &amp; đóng gói tại vườn</small>
            </div>
            <span className="link-arrow">→</span>
          </a>

          <a 
            href={`tel:${customBio.phone}`} 
            className="bio-action-link link-hotline"
          >
            <span className="link-icon"><LucideIcon name="phone" size={20} /></span>
            <div className="link-label-wrap">
              <strong>Hotline Đón Xe Hàng &amp; Vận Chuyển</strong>
              <small>{customBio.phone} (Gọi trực tiếp)</small>
            </div>
            <span className="link-arrow">→</span>
          </a>
        </div>

        {/* Farm Story Section */}
        <section className="farm-story-card">
          <div className="story-heading">
            <span className="story-icon"><LucideIcon name="bookOpen" size={20} /></span>
            <h2>Câu Chuyện Vùng Trồng</h2>
          </div>
          <p className="story-content-text">
            {customBio.story}
          </p>
          <div className="farm-address-box">
            <span className="address-icon"><LucideIcon name="mapPin" size={16} /></span>
            <span>{customBio.gardenAddress}</span>
          </div>
        </section>

        {/* Catalog of Wholesale Produce from this Farm */}
        <section className="farm-products-showcase">
          <div className="showcase-header-row">
            <h2>Nông Sản Sỉ Cung Ứng ({farmProducts.length})</h2>
            <Link to="/customer/catalog" className="view-market-link">Xem chợ sỉ →</Link>
          </div>

          <div className="bio-products-list">
            {farmProducts.map(p => (
              <Link 
                key={p.id} 
                to={`/customer/products/${p.id}`} 
                className="bio-product-item"
              >
                <div className="bio-product-thumb">
                  <FruitPhoto id={p.commodityId} name={p.name} imageUrl={p.imageUrl} />
                </div>
                <div className="bio-product-details">
                  <strong className="bio-product-name">{p.name}</strong>
                  <span className="bio-product-spec">{p.packagingLabel || 'Thùng tiêu chuẩn F&B'}</span>
                  <div className="bio-product-price">
                    <span className="price-num">{money(p.publicPricePerKg)}</span>
                    <small>/kg</small>
                  </div>
                </div>
                <div className="bio-product-cta">
                  <span>Đặt sỉ →</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Share & Bottom Actions */}
        <div className="farm-bio-footer-actions">
          <button type="button" className="btn-share-bio" onClick={handleShare} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            {copied ? (
              <><LucideIcon name="check" size={16} /> Đã sao chép link!</>
            ) : (
              <><LucideIcon name="share2" size={16} /> Chia sẻ hồ sơ nông trại</>
            )}
          </button>
          <button type="button" className="btn-open-qr" onClick={() => setShowQrModal(true)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            <LucideIcon name="qrCode" size={16} /> Mở mã QR dán thùng
          </button>
          <Link
            to={`/partner-history/customer-1/${encodeURIComponent(supplier?.id || 'supplier-1')}`}
            className="btn-share-bio"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', textDecoration: 'none' }}
          >
            <LucideIcon name="clipboardList" size={16} /> QR Lịch sử mua hàng với Bốn Mùa
          </Link>
        </div>

        <footer className="farm-bio-footer">
          <img src="/farmgo-logo.png" alt="FARMGO B2B" height="20" />
          <p>Hồ sơ định danh số được xác thực bởi <strong>FARMGO B2B Supply Chain</strong></p>
        </footer>
      </div>

      {/* QR Modal Popup */}
      {showQrModal && (
        <div className="bio-qr-modal-backdrop" onClick={() => setShowQrModal(false)}>
          <div className="bio-qr-modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-top-row">
              <h3>Mã QR Thông Minh Nhà Vườn</h3>
              <button 
                type="button" 
                className="btn-modal-close" 
                onClick={() => setShowQrModal(false)}
                aria-label="Đóng popup"
              >
                <LucideIcon name="x" size={18} />
              </button>
            </div>
            <p className="modal-desc">
              Quét mã này bằng điện thoại hoặc Zalo để mở ngay Trang Hồ Sơ Số của <strong>{customBio.farmName}</strong>.
            </p>

            <SmartQrCode 
              url={currentUrl || `http://localhost:5173/farm/${supplier?.id || 'sup-dalat-clean'}`}
              farmName={customBio.farmName}
              size={240}
            />

            <div className="modal-print-tip" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LucideIcon name="lightbulb" size={18} color="#d97706" /> <div><strong>Gợi ý:</strong> In tem QR này dán lên từng sọt bơ hoặc thùng hàng gửi cho nhà hàng để chứng minh nguồn gốc xuất xứ!</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
