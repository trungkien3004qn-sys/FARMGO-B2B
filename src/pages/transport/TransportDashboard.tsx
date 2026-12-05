import { useEffect, useMemo, useState } from 'react';
import type { Customer, DeliveryAddress, Order, Shipment, Supplier, SupplierConfirmation } from '../../types';
import {
  getAllOrders,
  getCustomers,
  getDeliveryAddresses,
  getShipments,
  getSupplierConfirmations,
  getSuppliers,
  subscribeDemoData,
  driverAcceptOrder,
  driverDeliverOrder,
} from '../../services/demoService';
import { getDriverWallet, withdrawDriverWallet, type DriverWallet } from '../../services/walletService';
import { getActiveUserForRole } from '../../services/authService';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';
import { LucideIcon } from '../../components/shared/LucideIcon';
import type { PortalSession } from '../../types/portalSession';
import './transport-dashboard.css';

type TransportData = {
  addresses: DeliveryAddress[];
  customers: Customer[];
  orders: Order[];
  shipments: Shipment[];
  suppliers: Supplier[];
  confirmations: SupplierConfirmation[];
};

type LogiStep = 'overview' | 2 | 3 | 4 | 5 | 6;
type OrderCategory = 'grouped' | 'single' | 'bulk';
type PickupMethod = 'qr' | 'otp';
type Step6Tab = 'reviews' | 'returns';

interface ShowcaseOrder {
  id: string;
  category: OrderCategory;
  storeName: string;
  address: string;
  items: string;
  weightKg: number;
  fee: number;
  cod: number;
  status: 'delivering' | 'completed';
  isLiveOrder?: boolean;
}

interface WalletTxItem {
  id: string;
  type: 'debit' | 'credit';
  title: string;
  detail: string;
  amount: number;
  time: string;
}

interface LiabilityDispute {
  id: string;
  orderId: string;
  storeName: string;
  farmerName: string;
  damagedItem: string;
  deductedAmount: number;
  adminFlowNote: string;
  adminReason: string;
  status: 'pending_response' | 'accepted' | 'appealed';
  appealNote: string;
}

interface ReturnRequestItem {
  id: string;
  orderId: string;
  storeName: string;
  address: string;
  reason: string;
  status: 'pending' | 'approved';
  freightAction: string;
}

const initialData: TransportData = {
  addresses: [],
  customers: [],
  orders: [],
  shipments: [],
  suppliers: [],
  confirmations: [],
};

const INITIAL_WALLET_TXNS: WalletTxItem[] = [
  {
    id: 'TXN-9045',
    type: 'debit',
    title: 'Truy thu bồi thường hư hỏng đơn #FSC-8801',
    detail: 'Admin FarmGo kết luận lỗi vận chuyển (dập 3kg xoài) sau khi đã tạm ứng hoàn tiền cho Tiệm Trà Lọt Lè.',
    amount: -320000,
    time: 'Hôm nay, 09:15',
  },
  {
    id: 'TXN-9044',
    type: 'credit',
    title: 'Thanh toán cước vận chuyển tuyến Tiền Giang - Q1',
    detail: 'Hoàn tất 4 đơn ghép nhóm ca sáng.',
    amount: 420000,
    time: 'Hôm qua, 17:00',
  },
  {
    id: 'TXN-9043',
    type: 'credit',
    title: 'Thanh toán cước đơn sỉ #FSC-8790 (500kg)',
    detail: 'Giao thành công Chợ Đầu Mối Thủ Đức.',
    amount: 580000,
    time: '01/12/2026, 17:00',
  },
];

const INITIAL_DISPUTES: LiabilityDispute[] = [
  {
    id: 'DSP-2026-01',
    orderId: 'FSC-8801',
    storeName: 'Tiệm Trà Lọt Lè (154 Nguyễn Trãi, Q5)',
    farmerName: 'Vựa Bác Chín Táo (Tiền Giang)',
    damagedItem: '3kg Xoài Cát Hoà Lộc bị dập nát phần đáy thùng',
    deductedAmount: 320000,
    adminFlowNote:
      'Admin FarmGo đã hoàn 320.000đ cho Tiệm Trà Lọt Lè lúc 08:50. Sau khi đối chiếu biên bản QR lúc 05:10 tại vườn, xác định lỗi phát sinh trong khâu vận chuyển.',
    adminReason:
      'Biên bản quét QR lúc nhận hàng tại vườn Bác Chín Táo xác nhận lô xoài nguyên vẹn 100%. Dữ liệu cảm biến ghi nhận rung lắc mạnh đoạn qua QL1A Bình Chánh và thùng hàng bị chèn ép làm dập 3kg xoài.',
    status: 'pending_response',
    appealNote: '',
  },
];

const INITIAL_SHOWCASE_ORDERS: ShowcaseOrder[] = [
  {
    id: 'FSC-8801',
    category: 'grouped',
    storeName: 'Tiệm Trà Lọt Lè',
    address: '154 Nguyễn Trãi, Phường 3, Quận 5, TP.HCM',
    items: '30kg Xoài Cát Hoà Lộc + 15kg Dưa Hấu',
    weightKg: 45,
    fee: 25000,
    cod: 1450000,
    status: 'delivering',
  },
  {
    id: 'FSC-8802',
    category: 'grouped',
    storeName: 'Highlands Coffee',
    address: '88 Lê Lai, Phường Bến Thành, Quận 1, TP.HCM',
    items: '20kg Bưởi Da Xanh Ruột Hồng',
    weightKg: 20,
    fee: 20000,
    cod: 980000,
    status: 'delivering',
  },
  {
    id: 'FSC-8803',
    category: 'grouped',
    storeName: 'Quán Sinh Tố Bơ Xanh',
    address: '420 Cách Mạng Tháng 8, Phường 11, Quận 3, TP.HCM',
    items: '25kg Bơ Sáp Đắk Lắk + 10kg Chanh Dây',
    weightKg: 35,
    fee: 22000,
    cod: 1200000,
    status: 'delivering',
  },
  {
    id: 'FSC-8805',
    category: 'single',
    storeName: 'Nhà Hàng Chay Hum',
    address: '32 Võ Văn Tần, Phường Võ Thị Sáu, Quận 3, TP.HCM',
    items: '40kg Thanh Long Ruột Đỏ Xuất Khẩu',
    weightKg: 40,
    fee: 55000,
    cod: 2100000,
    status: 'delivering',
  },
  {
    id: 'FSC-8806',
    category: 'single',
    storeName: 'Tiệm Bánh ABC Bakery',
    address: '45 Lê Văn Sỹ, Phường 13, Quận Phú Nhuận, TP.HCM',
    items: '48kg Dâu Tây Đà Lạt Tươi',
    weightKg: 48,
    fee: 60000,
    cod: 3800000,
    status: 'delivering',
  },
  {
    id: 'FSC-8809',
    category: 'bulk',
    storeName: 'Vựa Trái Cây Sỉ Chợ Đầu Mối Thủ Đức',
    address: 'Ô 45 Khu A, Chợ Đầu Mối Nông Sản Thủ Đức, TP.Thủ Đức',
    items: '500kg Thanh Long Ruột Đỏ + 300kg Bưởi Da Xanh',
    weightKg: 800,
    fee: 580000,
    cod: 28400000,
    status: 'delivering',
  },
  {
    id: 'FSC-8810',
    category: 'bulk',
    storeName: 'Siêu Thị Co.opmart Lý Thường Kiệt',
    address: '497 Lý Thường Kiệt, Phường 8, Quận Tân Bình, TP.HCM',
    items: '150kg Bơ Sáp + 100kg Cam Sành Vĩnh Long',
    weightKg: 250,
    fee: 210000,
    cod: 9500000,
    status: 'delivering',
  },
];

const INITIAL_REVIEWS = [
  {
    storeName: 'Tiệm Trà Lọt Lè',
    address: '154 Nguyễn Trãi, Phường 3, Quận 5, TP.HCM',
    rating: 5,
    comment: 'Bác tài giao nhanh cực kỳ, phần lớn xoài tươi nguyên. Sẽ tiếp tục gom đơn FARMGO B2B!',
    time: '10 phút trước',
  },
  {
    storeName: 'Highlands Coffee',
    address: '88 Lê Lai, Phường Bến Thành, Quận 1, TP.HCM',
    rating: 5,
    comment: 'Bưởi da xanh nhận lúc 7h sáng rất tươi mát, thùng đóng gói cẩn thận. Rất hài lòng với dịch vụ.',
    time: '35 phút trước',
  },
  {
    storeName: 'Chuỗi Buffet Hoàng Yến',
    address: '148 Hai Bà Trưng, Phường Đa Kao, Quận 1, TP.HCM',
    rating: 5,
    comment: 'Giao đơn sỉ 300kg bằng xe tải đúng giờ khai trương nhà hàng. Bác tài hỗ trợ bốc dỡ nhiệt tình!',
    time: '1 giờ trước',
  },
  {
    storeName: 'Tiệm Bánh ABC Bakery',
    address: '45 Lê Văn Sỹ, Phường 13, Quận Phú Nhuận, TP.HCM',
    rating: 4,
    comment: 'Dâu tây giữ lạnh tốt, tuy nhiên bị xóc nhẹ 2 hộp nhưng FARMGO đã hoàn tiền bồi thường nhanh chóng.',
    time: '2 giờ trước',
  },
];

const INITIAL_RETURNS: ReturnRequestItem[] = [
  {
    id: 'RET-9902',
    orderId: 'FSC-8806',
    storeName: 'Tiệm Bánh ABC Bakery',
    address: '45 Lê Văn Sỹ, Q.Phú Nhuận, TP.HCM',
    reason: 'Dâu tây bị trầy xước vỏ 1.5kg',
    status: 'pending',
    freightAction: 'ADMIN ĐANG ĐIỀU TRA NGUYÊN NHÂN (Vườn hay Nhà xe)',
  },
];

const APPEAL_CATEGORIES = [
  'Lỗi ẩn từ khâu thu hoạch / đóng gói của Nông dân (chín ép bên trong)',
  'Cảm biến nhiệt độ & GPS chứng minh xe chạy đúng chuẩn, không va đập',
  'Khách F&B bảo quản sai cách sau thời điểm ký nhận Barcode',
  'Mức tiền trừ vượt quá giá trị phần hàng hư hỏng thực tế',
];

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}đ`;

export function TransportDashboard({ session, onSignOut }: { session: PortalSession; onSignOut: () => void }) {
  const [data, setData] = useState<TransportData>(initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activeStep, setActiveStep] = useState<LogiStep>('overview');
  const [filterCategory, setFilterCategory] = useState<OrderCategory>('grouped');
  const [acceptedOrderIds, setAcceptedOrderIds] = useState<string[]>([]);
  const [showcaseOrders, setShowcaseOrders] = useState<ShowcaseOrder[]>(INITIAL_SHOWCASE_ORDERS);

  // Step 3: Route
  const [routeRecalculated, setRouteRecalculated] = useState(false);

  // Step 4: Pickup QR / OTP + Checklist
  const [selectedHub, setSelectedHub] = useState('vua1');
  const [pickupMethod, setPickupMethod] = useState<PickupMethod>('qr');
  const [checklist, setChecklist] = useState([true, true, true]);
  const [otpDigits, setOtpDigits] = useState(['', '', '', '']);
  const [pickupConfirmed, setPickupConfirmed] = useState(false);

  // Step 5: Barcode
  const [barcodeInput, setBarcodeInput] = useState('');

  // Step 6: Reviews & Liability Disputes
  const [step6Tab, setStep6Tab] = useState<Step6Tab>('reviews');
  const [disputes, setDisputes] = useState<LiabilityDispute[]>(INITIAL_DISPUTES);
  const [returns, setReturns] = useState<ReturnRequestItem[]>(INITIAL_RETURNS);

  // Wallet State (synced with DriverWallet + demo transactions)
  const [driverWallet, setDriverWallet] = useState<DriverWallet>(() => getDriverWallet('usr-driver-01'));
  const [walletBalance, setWalletBalance] = useState<number>(() =>
    Math.max(4850000, getDriverWallet('usr-driver-01').availableBalanceVnd)
  );
  const [walletTransactions, setWalletTransactions] = useState<WalletTxItem[]>(INITIAL_WALLET_TXNS);

  // 3 Modals
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [appealDisputeId, setAppealDisputeId] = useState<string | null>(null);
  const [appealCategory, setAppealCategory] = useState(APPEAL_CATEGORIES[0]);
  const [appealReasonText, setAppealReasonText] = useState('');
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnOrderId, setReturnOrderId] = useState('FSC-8801');
  const [returnReason, setReturnReason] = useState('');
  const [watermarkTime, setWatermarkTime] = useState(() => new Date().toISOString().replace('T', ' ').slice(0, 19));

  const activeDriver = getActiveUserForRole('DRIVER');
  const carrierName = activeDriver?.companyName || session.displayName || 'Giao Hàng Nhanh (GHN Express)';
  const carrierAddress = activeDriver?.address || '212 Trần Thị Kỷ, Phường 10, Quận 10, TP.HCM';
  const carrierTax = `MST: ${activeDriver?.taxCode || '0312984572'} | ${activeDriver?.businessLicense ? `GPKD: ${activeDriver.businessLicense}` : 'Vùng HCM & Miền Tây'}`;

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(prev => (prev === msg ? '' : prev)), 4500);
  };

  useEffect(() => {
    const handleWallet = () => {
      const updated = getDriverWallet('usr-driver-01');
      setDriverWallet(updated);
    };
    window.addEventListener('farmgo-driver-wallet-updated', handleWallet);
    return () => window.removeEventListener('farmgo-driver-wallet-updated', handleWallet);
  }, []);

  const loadData = async () => {
    try {
      setError('');
      const [orders, shipments, customers, suppliers, confirmations] = await Promise.all([
        getAllOrders(),
        getShipments(),
        getCustomers(),
        getSuppliers(),
        getSupplierConfirmations(),
      ]);
      const addressLists = await Promise.all(customers.map(customer => getDeliveryAddresses(customer.id)));
      setData({ orders, shipments, customers, addresses: addressLists.flat(), suppliers, confirmations });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu chuyến giao demo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    return subscribeDemoData(event => {
      if (event.type === 'DATA_CHANGED' || event.type === 'RESET') void loadData();
    });
  }, []);

  // Merge live demo orders with showcase orders so Step 2 & Step 5 always reflect real orders + rich B2B showcase
  const combinedOrders = useMemo<ShowcaseOrder[]>(() => {
    const liveMapped: ShowcaseOrder[] = data.orders.map(order => {
      const weightKg = order.items.reduce((sum, i) => sum + i.quantityKg, 0);
      const category: OrderCategory = weightKg >= 100 ? 'bulk' : weightKg >= 50 ? 'single' : 'grouped';
      const customer = data.customers.find(c => c.id === order.customerId);
      const address = data.addresses.find(a => a.id === order.deliveryAddressId);
      return {
        id: order.id.toUpperCase(),
        category,
        storeName: customer?.businessName || `Quán F&B (${order.customerId})`,
        address: address?.address || 'TP. Hồ Chí Minh',
        items: order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(' + '),
        weightKg,
        fee: order.shippingFeeVnd || 25000,
        cod: order.totalVnd,
        status: order.status === 'DELIVERED' ? 'completed' : 'delivering',
        isLiveOrder: true,
      };
    });
    const liveIds = new Set(liveMapped.map(o => o.id));
    return [...liveMapped, ...showcaseOrders.filter(o => !liveIds.has(o.id))];
  }, [data.orders, data.customers, data.addresses, showcaseOrders]);

  const pendingPoolOrders = useMemo(() => {
    return data.orders.filter(
      order =>
        order.status === 'SUPPLIER_CONFIRMED' ||
        data.shipments.some(s => s.status === 'PENDING' && s.orderIds.includes(order.id))
    );
  }, [data.orders, data.shipments]);

  const pendingDisputes = disputes.filter(d => d.status === 'pending_response');
  const disputedTotalAmount = disputes
    .filter(d => d.status === 'pending_response' || d.status === 'appealed')
    .reduce((sum, d) => sum + d.deductedAmount, 0);

  const totalWeightKg = combinedOrders.reduce((sum, o) => sum + o.weightKg, 0);
  const totalEstimatedFees = combinedOrders.reduce((sum, o) => sum + o.fee, 0);
  const completedCount = combinedOrders.filter(o => o.status === 'completed').length;
  const deliveringCount = combinedOrders.length - completedCount;

  const groupedCount = combinedOrders.filter(o => o.category === 'grouped').length;
  const singleCount = combinedOrders.filter(o => o.category === 'single').length;
  const bulkCount = combinedOrders.filter(o => o.category === 'bulk').length;
  const filteredCategoryOrders = combinedOrders.filter(o => o.category === filterCategory);

  const handleAcceptPoolOrder = async (orderId: string) => {
    try {
      await driverAcceptOrder(orderId, carrierName);
      setAcceptedOrderIds(prev => [...new Set([...prev, orderId.toUpperCase()])]);
      showToast(`Đã nhận chuyến #${orderId} thành công! Chuyển sang Bước 5 để giao hàng.`);
      setActiveStep(5);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nhận đơn không thành công.');
    }
  };

  const handleAcceptOrder = async (order: ShowcaseOrder) => {
    if (order.isLiveOrder) {
      const realOrder = data.orders.find(o => o.id.toUpperCase() === order.id);
      if (realOrder && realOrder.status === 'SUPPLIER_CONFIRMED') {
        await handleAcceptPoolOrder(realOrder.id);
        return;
      }
    }
    setAcceptedOrderIds(prev => [...new Set([...prev, order.id])]);
    showToast(`[FARMGO LogiHub] Đã xác nhận nhận đơn ${order.id} vào danh sách vận chuyển.`);
  };

  const handleAcceptAllFiltered = () => {
    const ids = filteredCategoryOrders.map(o => o.id);
    setAcceptedOrderIds(prev => [...new Set([...prev, ...ids])]);
    showToast(`[FARMGO LogiHub] Đã ghép toàn bộ ${ids.length} đơn trong mục này vào lộ trình giao vận!`);
  };

  const markAsDelivered = async (orderIdRaw: string) => {
    const targetId = orderIdRaw.trim().toUpperCase();
    const order = combinedOrders.find(o => o.id === targetId);
    if (!order) {
      showToast(`Không tìm thấy đơn hàng mã ${targetId} trong danh sách giao.`);
      return;
    }
    if (order.status === 'completed') {
      showToast(`Đơn ${order.id} đã được xác nhận giao thành công trước đó.`);
      return;
    }

    if (order.isLiveOrder) {
      const realOrder = data.orders.find(o => o.id.toUpperCase() === order.id);
      if (realOrder) {
        try {
          await driverDeliverOrder(realOrder.id);
          await loadData();
        } catch {
          /* fallback to local update */
        }
      }
    } else {
      setShowcaseOrders(prev => prev.map(o => (o.id === order.id ? { ...o, status: 'completed' } : o)));
    }

    setWalletBalance(prev => prev + order.fee);
    setWalletTransactions(prev => [
      {
        id: `TXN-${Math.floor(1000 + Math.random() * 9000)}`,
        type: 'credit',
        title: `Cộng cước giao thành công đơn #${order.id}`,
        detail: `Giao hoàn tất cho ${order.storeName}.`,
        amount: order.fee,
        time: 'Vừa xong',
      },
      ...prev,
    ]);
    showToast(`Đã xác nhận giao thành công đơn ${order.id} cho ${order.storeName}! Đã cộng +${formatVnd(order.fee)} vào Ví Nhà Xe.`);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    void markAsDelivered(barcodeInput);
    setBarcodeInput('');
  };

  const handleAcceptDeduction = (disputeId: string) => {
    const target = disputes.find(d => d.id === disputeId);
    if (!target) return;
    setDisputes(prev => prev.map(d => (d.id === disputeId ? { ...d, status: 'accepted' } : d)));
    showToast(`Đã xác nhận chấp nhận khoản trừ ${formatVnd(target.deductedAmount)} cho đơn ${target.orderId}. Hồ sơ đã đối soát.`);
  };

  const handleOpenAppealModal = (disputeId: string) => {
    setAppealDisputeId(disputeId);
    setAppealCategory(APPEAL_CATEGORIES[0]);
    setAppealReasonText('');
  };

  const handleSubmitAppeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!appealDisputeId || !appealReasonText.trim()) return;
    setDisputes(prev =>
      prev.map(d =>
        d.id === appealDisputeId
          ? { ...d, status: 'appealed', appealNote: `[${appealCategory}] ${appealReasonText.trim()}` }
          : d
      )
    );
    setAppealDisputeId(null);
    showToast('Đã gửi hồ sơ phản bác lên Admin FarmGo! Hệ thống sẽ đối chiếu cảm biến & hoàn ví nếu nhà xe không có lỗi.');
  };

  const handleOpenReturnModal = () => {
    setWatermarkTime(new Date().toISOString().replace('T', ' ').slice(0, 19));
    setReturnReason('');
    setReturnModalOpen(true);
  };

  const handleSubmitReturnClaim = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = combinedOrders.find(o => o.id === returnOrderId);
    setReturns(prev => [
      {
        id: `RET-${Math.floor(1000 + Math.random() * 9000)}`,
        orderId: returnOrderId,
        storeName: matched?.storeName || 'Quán F&B FARMGO',
        address: matched?.address || 'TP.HCM',
        reason: returnReason.trim() || 'Chờ kiểm duyệt tình trạng hàng hóa',
        status: 'pending',
        freightAction: 'ADMIN ĐANG ĐIỀU TRA NGUYÊN NHÂN (Vườn hay Nhà xe)',
      },
      ...prev,
    ]);
    setReturnModalOpen(false);
    showToast('Đã gửi báo cáo sự cố kèm ảnh AI Watermark thành công! Admin sẽ phân định trách nhiệm trong 12h.');
  };

  const handleWithdrawWallet = () => {
    const res = withdrawDriverWallet('usr-driver-01', 500000, 'Vietcombank', '8821');
    if (res.success) {
      setWalletBalance(prev => Math.max(0, prev - 500000));
      setWalletTransactions(prev => [
        {
          id: `TXN-${Math.floor(1000 + Math.random() * 9000)}`,
          type: 'debit',
          title: 'Rút tiền về tài khoản Vietcombank •••• 8821',
          detail: 'Chuyển khoản nhanh NAPAS 24/7.',
          amount: -500000,
          time: 'Vừa xong',
        },
        ...prev,
      ]);
    }
    showToast(res.message);
  };

  const activeAppealDispute = disputes.find(d => d.id === appealDisputeId);

  return (
    <div className="logihub-portal">
      {/* TOP NAVBAR */}
      <header className="logihub-header">
        <div className="logihub-header-inner">
          <button type="button" className="logihub-brand" onClick={() => setActiveStep('overview')}>
            <div className="logihub-brand-icon" aria-hidden="true">
              <LucideIcon name="truck" size={22} />
            </div>
            <div>
              <h1>
                FARMGO <span>LogiHub</span>
              </h1>
              <p>HỆ THỐNG LOGISTICS NÔNG SẢN B2B</p>
            </div>
          </button>

          <div className="logihub-header-right">
            <button type="button" className="logihub-wallet-pill" onClick={() => setWalletModalOpen(true)}>
              <span className="logihub-wallet-pill-icon" aria-hidden="true">
                <LucideIcon name="wallet" size={14} />
              </span>
              <span>
                <small>Ví Nhà Xe</small>
                <strong>{formatVnd(walletBalance)}</strong>
              </span>
            </button>

            <div className="logihub-carrier-meta">
              <strong>{carrierName}</strong>
              <small>{carrierTax}</small>
            </div>

            <button type="button" className="logihub-signout-btn" onClick={onSignOut}>
              <LucideIcon name="logOut" size={14} /> Thoát
            </button>
          </div>
        </div>
      </header>

      {/* STEP WIZARD NAVIGATION BAR */}
      <nav className="logihub-step-nav" aria-label="Các bước vận chuyển FARMGO LogiHub">
        <div className="logihub-step-nav-inner">
          <button
            type="button"
            className={`logihub-step-btn ${activeStep === 'overview' ? 'is-active' : ''}`}
            onClick={() => setActiveStep('overview')}
          >
            <LucideIcon name="chartBar" size={15} />
            <span>Tổng Quan &amp; Ví</span>
          </button>
          <span className="logihub-step-sep" aria-hidden="true">›</span>

          <button
            type="button"
            className={`logihub-step-btn ${activeStep === 2 ? 'is-active' : ''}`}
            onClick={() => setActiveStep(2)}
          >
            <span className="logihub-step-num">2</span>
            <span>Gom &amp; Phân Loại Đơn</span>
          </button>
          <span className="logihub-step-sep" aria-hidden="true">›</span>

          <button
            type="button"
            className={`logihub-step-btn ${activeStep === 3 ? 'is-active' : ''}`}
            onClick={() => setActiveStep(3)}
          >
            <span className="logihub-step-num">3</span>
            <span>Lộ Trình AI Lấy Hàng</span>
          </button>
          <span className="logihub-step-sep" aria-hidden="true">›</span>

          <button
            type="button"
            className={`logihub-step-btn ${activeStep === 4 ? 'is-active' : ''}`}
            onClick={() => setActiveStep(4)}
          >
            <span className="logihub-step-num">4</span>
            <span>Lấy Hàng (QR/OTP)</span>
          </button>
          <span className="logihub-step-sep" aria-hidden="true">›</span>

          <button
            type="button"
            className={`logihub-step-btn ${activeStep === 5 ? 'is-active' : ''}`}
            onClick={() => setActiveStep(5)}
          >
            <span className="logihub-step-num">5</span>
            <span>Giao Hàng &amp; Quét Đơn</span>
          </button>
          <span className="logihub-step-sep" aria-hidden="true">›</span>

          <button
            type="button"
            className={`logihub-step-btn ${activeStep === 6 ? 'is-active' : ''}`}
            onClick={() => setActiveStep(6)}
          >
            <span className="logihub-step-num">6</span>
            <span>Đánh Giá &amp; Trách Nhiệm 12h</span>
            {pendingDisputes.length > 0 && <span className="logihub-dispute-dot" aria-label="Có khoản trừ ví cần phản hồi" />}
          </button>
        </div>
      </nav>

      {/* MAIN CONTENT */}
      <main className="logihub-main" id="transport-main" tabIndex={-1}>
        {error && <ErrorMessage message={error} onRetry={() => void loadData()} />}
        {notice && (
          <div className="logihub-notice" role="status">
            {notice}
          </div>
        )}
        {loading && <LoadingSpinner />}

        {/* ==================== OVERVIEW ==================== */}
        {activeStep === 'overview' && (
          <>
            {pendingDisputes.length > 0 && (
              <div className="logihub-dispute-alert" role="alert">
                <div className="logihub-dispute-alert-left">
                  <div className="logihub-dispute-alert-icon" aria-hidden="true">
                    <LucideIcon name="alertTriangle" size={20} />
                  </div>
                  <div>
                    <div>
                      <span className="logihub-dispute-tag">Thông báo trừ ví</span>
                      <h3>
                        Admin FarmGo vừa truy thu {formatVnd(pendingDisputes[0].deductedAmount)} bồi thường hư hỏng đơn #{pendingDisputes[0].orderId}
                      </h3>
                    </div>
                    <p>
                      Nguyên nhân kết luận: <strong>Lỗi bảo quản vận chuyển</strong> ({pendingDisputes[0].damagedItem}). Bạn có quyền <strong>Chấp nhận</strong> hoặc <strong>Phản bác</strong> quyết định này.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-lh-danger"
                  onClick={() => {
                    setActiveStep(6);
                    setStep6Tab('returns');
                  }}
                >
                  Xem Lý Do &amp; Phản Hồi <LucideIcon name="arrowRight" size={14} />
                </button>
              </div>
            )}

            {/* Welcome Banner */}
            <section className="logihub-hero-banner">
              <div>
                <span className="logihub-hero-pill">
                  <LucideIcon name="checkCircle" size={14} /> ĐÃ ĐĂNG NHẬP ĐỐI TÁC LOGISTICS
                </span>
                <h2>
                  Chào mừng, <span>{carrierName}</span>
                </h2>
                <p>Trụ sở: {carrierAddress} · {driverWallet.transactions.length} giao dịch đối soát tự động</p>
              </div>
              <div className="logihub-hero-actions">
                <button type="button" className="btn-lh-glass" onClick={() => setWalletModalOpen(true)}>
                  <LucideIcon name="wallet" size={16} /> Chi Tiết Ví Nhà Xe
                </button>
                <button type="button" className="btn-lh-yellow" onClick={() => setActiveStep(2)}>
                  Bắt Đầu Gom Đơn (Bước 2) <LucideIcon name="arrowRight" size={15} />
                </button>
              </div>
            </section>

            {/* 4 KPI Cards */}
            <section className="logihub-kpi-grid" aria-label="Chỉ số vận chuyển tổng quan">
              <button type="button" className="logihub-kpi-card is-wallet" onClick={() => setWalletModalOpen(true)}>
                <div>
                  <span className="logihub-kpi-label">Số Dư Ví Nhà Xe</span>
                  <strong className="logihub-kpi-value is-green">{formatVnd(walletBalance)}</strong>
                  <span className={`logihub-kpi-sub ${pendingDisputes.length > 0 ? 'is-danger' : ''}`}>
                    {pendingDisputes.length > 0
                      ? `Đã trừ ${formatVnd(pendingDisputes[0].deductedAmount)} bồi thường`
                      : 'Đối soát tự động 17:00 hàng ngày'}
                  </span>
                </div>
                <span className="logihub-kpi-icon is-green">
                  <LucideIcon name="wallet" size={22} />
                </span>
              </button>

              <div className="logihub-kpi-card">
                <div>
                  <span className="logihub-kpi-label">Tổng Đơn Khả Dụng</span>
                  <strong className="logihub-kpi-value">{combinedOrders.length} đơn</strong>
                  <span className="logihub-kpi-sub">Tổng nặng {totalWeightKg.toLocaleString('vi-VN')} kg</span>
                </div>
                <span className="logihub-kpi-icon is-blue">
                  <LucideIcon name="package" size={22} />
                </span>
              </div>

              <div className="logihub-kpi-card">
                <div>
                  <span className="logihub-kpi-label">Tổng Ước Tính Cước</span>
                  <strong className="logihub-kpi-value">{formatVnd(totalEstimatedFees)}</strong>
                  <span className="logihub-kpi-sub">Cộng ví ngay sau khi giao</span>
                </div>
                <span className="logihub-kpi-icon is-amber">
                  <LucideIcon name="banknote" size={22} />
                </span>
              </div>

              <div className="logihub-kpi-card">
                <div>
                  <span className="logihub-kpi-label">Điểm Uy Tín Bảo Quản</span>
                  <strong className="logihub-kpi-value is-amber">4.9 / 5</strong>
                  <span className="logihub-kpi-sub is-amber">Tỷ lệ nguyên vẹn 98.5%</span>
                </div>
                <span className="logihub-kpi-icon is-purple">
                  <LucideIcon name="award" size={22} />
                </span>
              </div>
            </section>

            {/* Live Pool B2B Orders (if any SUPPLIER_CONFIRMED orders exist) */}
            {pendingPoolOrders.length > 0 && (
              <section className="logihub-card" style={{ borderColor: '#38bdf8' }}>
                <div className="logihub-card-head">
                  <h3>
                    <LucideIcon name="truck" size={18} color="#0284c7" /> Sàn đơn mới từ Nhà vườn chờ nhận ngay
                  </h3>
                  <span className="logihub-pill-badge is-blue">{pendingPoolOrders.length} đơn sẵn sàng</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '12px' }}>
                  {pendingPoolOrders.map(order => {
                    const supplier = data.suppliers.find(s => s.id === order.items[0]?.supplierId);
                    const customer = data.customers.find(c => c.id === order.customerId);
                    return (
                      <div key={order.id} style={{ padding: '14px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #bae6fd', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ color: '#0369a1' }}>Mã đơn #{order.id}</strong>
                          <span className="logihub-pill-badge is-green">Cước: {formatVnd(order.shippingFeeVnd || 20000)}</span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#334155' }}>
                          <div><strong>Lấy hàng:</strong> {supplier?.name || 'Nhà vườn FARMGO'}</div>
                          <div><strong>Giao tới:</strong> {customer?.businessName || 'Quán F&B'}</div>
                          <div><strong>Hàng hóa:</strong> {order.items.map(i => `${i.productName} (${i.quantityKg}kg)`).join(', ')}</div>
                        </div>
                        <button type="button" className="btn-lh-primary" onClick={() => void handleAcceptPoolOrder(order.id)}>
                          Nhận chuyến này ngay <LucideIcon name="arrowRight" size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Cơ Chế Phân Định Trách Nhiệm & Bồi Thường FarmGo */}
            <section className="logihub-card">
              <div className="logihub-card-head">
                <h3>
                  <LucideIcon name="scale" size={18} color="#059669" /> Cơ Chế Phân Định Trách Nhiệm &amp; Bồi Thường Hư Hỏng FarmGo
                </h3>
                <span className="logihub-pill-badge">Áp dụng cho tất cả đối tác vận chuyển</span>
              </div>
              <div className="logihub-rules-grid">
                <div className="logihub-rule-box">
                  <span className="logihub-rule-num" style={{ background: '#059669' }}>1</span>
                  <h4>Ký Nhận Chuyển Giao Rủi Ro</h4>
                  <p>Khi nhà xe quét QR/OTP nhận hàng tại vườn, trạng thái hàng hóa được chốt đạt chuẩn. Rủi ro bảo quản chuyển sang nhà xe.</p>
                </div>
                <div className="logihub-rule-box">
                  <span className="logihub-rule-num" style={{ background: '#2563eb' }}>2</span>
                  <h4>Admin FarmGo Tạm Ứng Hoàn Tiền</h4>
                  <p>Nếu khách F&amp;B báo hàng hư hỏng trong 12h, Admin FarmGo sẽ chi trả tiền bồi thường cho khách trước để bảo vệ uy tín chuỗi.</p>
                </div>
                <div className="logihub-rule-box">
                  <span className="logihub-rule-num" style={{ background: '#d97706' }}>3</span>
                  <h4>Điều Tra &amp; Truy Thu Ví</h4>
                  <p>Admin đối chiếu ảnh lúc nhận tại vườn, cảm biến nhiệt độ xe và ảnh lúc giao. Nếu nhà xe sai, Admin sẽ trừ tiền vào Ví Nhà Xe.</p>
                </div>
                <div className="logihub-rule-box">
                  <span className="logihub-rule-num" style={{ background: '#7c3aed' }}>4</span>
                  <h4>Quyền Chấp Nhận / Phản Bác</h4>
                  <p>Nhà xe xem chi tiết lý do bị trừ tiền tại Bước 6 và có thể bấm <strong>Chấp nhận</strong> hoặc gửi bằng chứng <strong>Phản bác</strong> để được hoàn ví.</p>
                </div>
              </div>
            </section>

            {/* Khu vực tuyến đường + Truy cập nhanh */}
            <div className="logihub-overview-grid">
              <section className="logihub-card">
                <div className="logihub-card-head">
                  <h3>
                    <LucideIcon name="mapPin" size={18} color="#059669" /> Khu Vực &amp; Tuyến Đường Vận Chuyển FARMGO LogiHub
                  </h3>
                  <span className="logihub-pill-badge is-green">Đang kết nối AI</span>
                </div>
                <div className="logihub-stops-grid">
                  <div className="logihub-stop-box">
                    <small>Vùng Thu Mua 1</small>
                    <strong>Tiền Giang</strong>
                    <span>Châu Thành (Xoài Cát, Bưởi)</span>
                  </div>
                  <div className="logihub-stop-box">
                    <small>Vùng Thu Mua 2</small>
                    <strong>Long An</strong>
                    <span>Tân Thạnh (Thanh Long, Dưa Hấu)</span>
                  </div>
                  <div className="logihub-stop-box">
                    <small>Điểm Giao Cuối</small>
                    <strong>TP. Hồ Chí Minh</strong>
                    <span>Chuỗi Nhà Hàng &amp; Quán F&amp;B</span>
                  </div>
                </div>
                <div className="logihub-callout">
                  <div className="logihub-callout-left">
                    <LucideIcon name="truck" size={26} color="#059669" />
                    <div>
                      <h4>Sẵn sàng nhận đơn giao hàng ngay hôm nay?</h4>
                      <p>Phân loại đơn theo nhóm, đơn hỏa tốc và đơn sỉ xe tải lớn.</p>
                    </div>
                  </div>
                  <button type="button" className="btn-lh-primary" onClick={() => setActiveStep(2)}>
                    Gom Đơn Ngay <LucideIcon name="arrowRight" size={14} />
                  </button>
                </div>
              </section>

              <aside className="logihub-card">
                <div className="logihub-card-head">
                  <h3>Truy Cập Nhanh Các Bước</h3>
                </div>
                <div className="logihub-quick-list">
                  <button type="button" className="logihub-quick-btn" onClick={() => setActiveStep(2)}>
                    <div className="logihub-quick-btn-left">
                      <span className="logihub-quick-badge">2</span>
                      <div>
                        <strong>Gom &amp; Phân Loại Đơn</strong>
                        <small>Xem {combinedOrders.length} đơn B2B cần vận chuyển</small>
                      </div>
                    </div>
                    <LucideIcon name="chevronRight" size={16} color="#94a3b8" />
                  </button>

                  <button type="button" className="logihub-quick-btn" onClick={() => setActiveStep(4)}>
                    <div className="logihub-quick-btn-left">
                      <span className="logihub-quick-badge">4</span>
                      <div>
                        <strong>Biên Bản Nhận Hàng QR/OTP</strong>
                        <small>Chốt tình trạng hàng hóa với nông dân</small>
                      </div>
                    </div>
                    <LucideIcon name="chevronRight" size={16} color="#94a3b8" />
                  </button>

                  <button type="button" className="logihub-quick-btn" onClick={() => setActiveStep(5)}>
                    <div className="logihub-quick-btn-left">
                      <span className="logihub-quick-badge">5</span>
                      <div>
                        <strong>Giao Hàng &amp; Quét Barcode</strong>
                        <small>Xác nhận giao &amp; nhận tiền cước vào ví</small>
                      </div>
                    </div>
                    <LucideIcon name="chevronRight" size={16} color="#94a3b8" />
                  </button>

                  <button
                    type="button"
                    className={`logihub-quick-btn ${pendingDisputes.length > 0 ? 'is-danger' : ''}`}
                    onClick={() => {
                      setActiveStep(6);
                      setStep6Tab('returns');
                    }}
                  >
                    <div className="logihub-quick-btn-left">
                      <span className="logihub-quick-badge">6</span>
                      <div>
                        <strong>
                          Xử Lý Trách Nhiệm &amp; Trừ Ví {pendingDisputes.length > 0 ? `(${pendingDisputes.length} Mới)` : ''}
                        </strong>
                        <small>Chấp nhận hoặc Phản bác lý do trừ tiền</small>
                      </div>
                    </div>
                    <LucideIcon name="chevronRight" size={16} color={pendingDisputes.length > 0 ? '#dc2626' : '#94a3b8'} />
                  </button>
                </div>
              </aside>
            </div>
          </>
        )}

        {/* ==================== STEP 2: GOM & PHÂN LOẠI ĐƠN ==================== */}
        {activeStep === 2 && (
          <>
            <section className="logihub-hero-banner">
              <div>
                <span className="logihub-hero-pill">
                  <LucideIcon name="package" size={14} /> BƯỚC 2: PHÂN LOẠI &amp; GOM ĐƠN NÔNG SẢN FARMGO
                </span>
                <h2>Danh Sách Đơn Hàng Cần Giao Nhận B2B</h2>
                <p>Địa chỉ Trụ sở nhà xe: {carrierAddress}</p>
              </div>
              <button type="button" className="btn-lh-yellow" onClick={() => setActiveStep(3)}>
                Tiếp Tục Lên Lộ Trình AI (Bước 3) <LucideIcon name="arrowRight" size={15} />
              </button>
            </section>

            <div className="logihub-cat-grid">
              <button
                type="button"
                className={`logihub-cat-card is-grouped ${filterCategory === 'grouped' ? 'is-active' : ''}`}
                onClick={() => setFilterCategory('grouped')}
              >
                <div className="logihub-cat-top">
                  <span className="logihub-cat-tag">Loại A</span>
                  <LucideIcon name="package" size={18} color="#059669" />
                </div>
                <h3>Đơn Ghép Nhóm (&lt; 50kg)</h3>
                <p>Gom nhiều quán nhỏ cùng tuyến đường để tiết kiệm tối đa phí vận chuyển.</p>
                <div className="logihub-cat-foot">
                  <span>{groupedCount} đơn ghép sẵn</span>
                  <span>Phí cực rẻ (-35%)</span>
                </div>
              </button>

              <button
                type="button"
                className={`logihub-cat-card is-single ${filterCategory === 'single' ? 'is-active' : ''}`}
                onClick={() => setFilterCategory('single')}
              >
                <div className="logihub-cat-top">
                  <span className="logihub-cat-tag">Loại B</span>
                  <LucideIcon name="zap" size={18} color="#2563eb" />
                </div>
                <h3>Đơn Độc Lập / Hỏa Tốc</h3>
                <p>Đơn giao riêng biệt cho nhà hàng lớn, giao gấp trong 2 tiếng từ lúc hái.</p>
                <div className="logihub-cat-foot" style={{ color: '#1d4ed8' }}>
                  <span>{singleCount} đơn hỏa tốc</span>
                  <span>Giao ưu tiên</span>
                </div>
              </button>

              <button
                type="button"
                className={`logihub-cat-card is-bulk ${filterCategory === 'bulk' ? 'is-active' : ''}`}
                onClick={() => setFilterCategory('bulk')}
              >
                <div className="logihub-cat-top">
                  <span className="logihub-cat-tag">Loại C (Mới)</span>
                  <LucideIcon name="truck" size={18} color="#7c3aed" />
                </div>
                <h3>Đơn Mua Số Lượng Lớn (≥ 100kg)</h3>
                <p>Đơn sỉ 100kg – 800kg dành cho chuỗi F&amp;B lớn, vựa sỉ &amp; siêu thị.</p>
                <div className="logihub-cat-foot" style={{ color: '#6d28d9' }}>
                  <span>{bulkCount} đơn sỉ lớn</span>
                  <span>Xe tải nặng / Chiết khấu cao</span>
                </div>
              </button>
            </div>

            <section className="logihub-list-card">
              <div className="logihub-list-head">
                <h3>
                  <LucideIcon name="clipboardList" size={17} color="#059669" />
                  {filterCategory === 'grouped'
                    ? 'Danh sách Đơn Ghép Nhóm (< 50kg - Tiết kiệm 35%)'
                    : filterCategory === 'single'
                      ? 'Danh sách Đơn Độc Lập / Giao Hỏa Tốc'
                      : 'Danh sách Đơn Sỉ Lớn (≥ 100kg)'}
                </h3>
                <button type="button" className="btn-lh-primary" onClick={handleAcceptAllFiltered}>
                  <LucideIcon name="check" size={14} /> Nhận Tất Cả Đơn Trong Mục Này
                </button>
              </div>

              {filteredCategoryOrders.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>
                  Chưa có đơn hàng nào trong danh mục này.
                </div>
              ) : (
                filteredCategoryOrders.map(order => {
                  const accepted = acceptedOrderIds.includes(order.id);
                  return (
                    <div key={order.id} className="logihub-order-row">
                      <div className="logihub-order-info">
                        <div className="logihub-order-title-line">
                          <span className="logihub-code-pill">{order.id}</span>
                          <h4>{order.storeName}</h4>
                          {order.category === 'bulk' && (
                            <span className="logihub-pill-badge" style={{ background: '#ede9fe', color: '#6d28d9' }}>
                              ĐƠN SỈ THÙNG XE TẢI
                            </span>
                          )}
                        </div>
                        <p>
                          <strong>Địa chỉ:</strong> {order.address}
                        </p>
                        <p className="logihub-order-items">
                          Hàng hóa: {order.items} ({order.weightKg}kg)
                        </p>
                      </div>

                      <div className="logihub-order-right">
                        <div className="logihub-order-money">
                          <div>
                            Cước vận chuyển: <strong className="is-fee">{formatVnd(order.fee)}</strong>
                          </div>
                          <div>
                            Thu hộ (COD): <strong className="is-cod">{formatVnd(order.cod)}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={accepted ? 'btn-lh-secondary' : 'btn-lh-primary'}
                          onClick={() => void handleAcceptOrder(order)}
                        >
                          <LucideIcon name="check" size={14} /> {accepted ? 'Đã nhận đơn' : 'Xác Nhận Nhận Đơn'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </>
        )}

        {/* ==================== STEP 3: LỘ TRÌNH TỐI ƯU AI ==================== */}
        {activeStep === 3 && (
          <section className="logihub-card">
            <div className="logihub-card-head">
              <div>
                <span className="logihub-pill-badge is-green" style={{ marginBottom: '6px', display: 'inline-block' }}>
                  BƯỚC 3: AI ROUTE OPTIMIZATION (MÔ PHỎNG)
                </span>
                <h3 style={{ display: 'block', fontSize: '1.15rem' }}>Lộ Trình Tối Ưu Lấy Hàng Từ Trụ Sở Đến Các Nông Trại</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  {routeRecalculated
                    ? 'Đã cập nhật lại lộ trình tối ưu mới nhất dựa trên tình hình giao thông mô phỏng.'
                    : 'Tự động tính toán đường đi ngắn nhất, tránh kẹt xe và giữ độ tươi trái cây.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-lh-secondary"
                  onClick={() => {
                    setRouteRecalculated(true);
                    showToast('[FARMGO AI Engine] Đã tính lại lộ trình tối ưu mới nhất!');
                  }}
                >
                  <LucideIcon name="refreshCw" size={14} /> Tính lại bằng AI
                </button>
                <button type="button" className="btn-lh-primary" onClick={() => setActiveStep(4)}>
                  Chuyển Sang Bước 4: Đến Vựa Lấy Hàng <LucideIcon name="arrowRight" size={14} />
                </button>
              </div>
            </div>

            <div className="logihub-route-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <strong style={{ fontSize: '0.78rem', color: '#475569', textTransform: 'uppercase' }}>
                  Thứ Tự Điểm Dừng AI Đề Xuất
                </strong>
                <div className="logihub-timeline">
                  <div className="logihub-timeline-stop">
                    <span className="logihub-timeline-dot">0</span>
                    <small>Điểm Xuất Phát (Trụ Sở)</small>
                    <h4>{carrierAddress}</h4>
                    <p>Giờ xuất phát: 04:30 Sáng (Đảm bảo rau quả tươi)</p>
                  </div>
                  <div className="logihub-timeline-stop">
                    <span className="logihub-timeline-dot">1</span>
                    <small>Vựa 1: Nông Trại Chín Táo Tiền Giang</small>
                    <h4>Ấp 3, Xã Kim Sơn, Huyện Châu Thành, Tiền Giang</h4>
                    <p style={{ color: '#059669', fontWeight: 600 }}>Lấy: 350kg Xoài Cát Hoà Lộc &amp; Bưởi Da Xanh</p>
                  </div>
                  <div className="logihub-timeline-stop">
                    <span className="logihub-timeline-dot">2</span>
                    <small>Vựa 2: Hợp Tác Xã Trái Cây Long An</small>
                    <h4>QL62, Huyện Tân Thạnh, Tỉnh Long An</h4>
                    <p style={{ color: '#059669', fontWeight: 600 }}>Lấy: 200kg Thanh Long Ruột Đỏ &amp; Dưa Hấu</p>
                  </div>
                  <div className="logihub-timeline-stop">
                    <span className="logihub-timeline-dot is-hub">H</span>
                    <small style={{ color: '#2563eb' }}>Trạm Trung Chuyển FARMGO Hub</small>
                    <h4>Kho Trung Chuyển FARMGO Bình Tân, TP.HCM</h4>
                    <p>Dự kiến phân loại xong: 07:15 Sáng</p>
                  </div>
                </div>

                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '12px', padding: '14px' }}>
                  <strong style={{ color: '#065f46', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LucideIcon name="leaf" size={15} /> Tối Ưu Chi Phí FARMGO AI
                  </strong>
                  <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: '#047857' }}>
                    Tổng quãng đường: <strong>68 km</strong> | Tiết kiệm: <strong>24% nhiên liệu</strong> so với đi tuyến truyền thống.
                  </p>
                </div>
              </div>

              <div className="logihub-map-box">
                <div className="logihub-map-bar">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#10b981' }} />
                    Bản Đồ GPS Lộ Trình Lấy Hàng Trực Tuyến (Mô phỏng)
                  </span>
                  <span style={{ background: '#e2e8f0', padding: '2px 8px', borderRadius: '6px', fontSize: '0.74rem' }}>
                    Tốc độ AI: Tối ưu
                  </span>
                </div>

                <div className="logihub-map-nodes">
                  <div className="logihub-map-node">
                    <LucideIcon name="truck" size={24} color="#059669" />
                    <h5>Trụ Sở Nhà Xe</h5>
                    <p>Quận 10, TP.HCM</p>
                  </div>
                  <div className="logihub-map-line" />
                  <div className="logihub-map-node">
                    <LucideIcon name="leaf" size={24} color="#d97706" />
                    <h5>Vựa Nông Dân</h5>
                    <p>Tiền Giang &amp; Long An</p>
                  </div>
                  <div className="logihub-map-line" />
                  <div className="logihub-map-node">
                    <LucideIcon name="store" size={24} color="#2563eb" />
                    <h5>Các Quán / Chuỗi F&amp;B</h5>
                    <p>TP.HCM (Giao hàng)</p>
                  </div>
                </div>

                <div className="logihub-map-bar" style={{ fontWeight: 500, color: '#475569' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <LucideIcon name="info" size={16} color="#2563eb" />
                    Xe chở được trang bị cảm biến nhiệt độ &amp; độ ẩm để làm bằng chứng đối chiếu nếu có tranh chấp hư hỏng.
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ==================== STEP 4: LẤY HÀNG QR/OTP & CHỐT TRÁCH NHIỆM ==================== */}
        {activeStep === 4 && (
          <section className="logihub-card logihub-pickup-wrap">
            <div style={{ textAlign: 'center', marginBottom: '18px' }}>
              <span className="logihub-pill-badge is-green">
                BƯỚC 4: XÁC NHẬN ĐÃ LẤY HÀNG &amp; CHỐT TRÁCH NHIỆM BẢO QUẢN
              </span>
              <h2 style={{ margin: '10px 0 4px', fontSize: '1.3rem', color: '#0f172a' }}>
                Kiểm Tra Ngoại Quan &amp; Nhận Hàng Từ Nông Dân
              </h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                Bằng chứng quan trọng phân định lỗi hư hỏng do Nông dân hay do Nhà xe
              </p>
            </div>

            <div className="logihub-form-field">
              <label htmlFor="select-farmer-hub">Chọn Điểm Vựa Đang Lấy Hàng:</label>
              <select
                id="select-farmer-hub"
                value={selectedHub}
                onChange={e => {
                  setSelectedHub(e.target.value);
                  setPickupConfirmed(false);
                }}
              >
                <option value="vua1">Vựa 1: Bác Chín Táo (Ấp 3, Châu Thành, Tiền Giang) - 350kg</option>
                <option value="vua2">Vựa 2: Hợp Tác Xã Tân Thạnh (Tân Thạnh, Long An) - 200kg</option>
              </select>
            </div>

            <div className="logihub-checklist-box">
              <h4>
                <LucideIcon name="clipboardList" size={15} /> Biên Bản Kiểm Tra Ngoại Quan Trước Khi Chuyển Giao Trách Nhiệm:
              </h4>
              {[
                'Nông sản tươi nguyên, không dập nát, không chảy nước trước khi lên xe.',
                'Thùng xốp / sọt nhựa được chèn lót đúng quy cách B2B FarmGo.',
                'Đã chụp ảnh đối chiếu tình trạng lô hàng lên hệ thống FarmGo.',
              ].map((label, idx) => (
                <label key={label}>
                  <input
                    type="checkbox"
                    checked={checklist[idx]}
                    onChange={e => setChecklist(prev => prev.map((v, i) => (i === idx ? e.target.checked : v)))}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <p className="logihub-checklist-warn">
                <strong>Lưu ý:</strong> Sau khi quét QR/OTP hoàn tất, mọi hư hỏng phát sinh do va đập hoặc sai nhiệt độ vận chuyển sẽ thuộc trách nhiệm bồi thường của Nhà xe.
              </p>
            </div>

            <div className="logihub-subtabs">
              <button
                type="button"
                className={`logihub-subtab ${pickupMethod === 'qr' ? 'is-active' : ''}`}
                onClick={() => setPickupMethod('qr')}
              >
                <LucideIcon name="qrCode" size={16} /> Quét Mã QR Bằng Camera
              </button>
              <button
                type="button"
                className={`logihub-subtab ${pickupMethod === 'otp' ? 'is-active' : ''}`}
                onClick={() => setPickupMethod('otp')}
              >
                <LucideIcon name="key" size={16} /> Nhập Mã OTP Xác Nhận
              </button>
            </div>

            {pickupMethod === 'qr' ? (
              <div style={{ textAlign: 'center' }}>
                <div className="logihub-qr-frame">
                  <LucideIcon name="camera" size={38} color="#94a3b8" />
                  <p style={{ margin: 0, fontSize: '0.78rem' }}>
                    Đưa camera về phía mã QR trên App FARMGO Farmer của chủ vựa
                  </p>
                  <span style={{ background: '#059669', color: '#fff', fontSize: '0.7rem', padding: '4px 10px', borderRadius: '999px', fontWeight: 700 }}>
                    Đang quét mã QR (Mô phỏng)...
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-lh-primary"
                  disabled={!checklist.every(Boolean)}
                  onClick={() => {
                    setPickupConfirmed(true);
                    showToast('Đã xác nhận quét QR & chốt biên bản ngoại quan đạt chuẩn!');
                  }}
                >
                  <LucideIcon name="checkCircle" size={16} /> Mô Phỏng Quét QR &amp; Nhận Trách Nhiệm
                </button>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '10px 0' }}>
                <p style={{ fontSize: '0.82rem', color: '#475569' }}>
                  Nhập mã OTP 4 chữ số hiển thị trên màn hình App của chủ vựa:
                </p>
                <div className="logihub-otp-row">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={e => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 1);
                        setOtpDigits(prev => prev.map((d, i) => (i === idx ? val : d)));
                      }}
                      aria-label={`Chữ số OTP ${idx + 1}`}
                    />
                  ))}
                </div>
                <p style={{ fontSize: '0.76rem', color: '#64748b' }}>
                  Mã OTP mặc định mô phỏng: <strong style={{ color: '#059669' }}>8888</strong> (hoặc 1234)
                </p>
                <button
                  type="button"
                  className="btn-lh-primary"
                  disabled={!checklist.every(Boolean)}
                  onClick={() => {
                    const joined = otpDigits.join('');
                    if (joined && joined !== '8888' && joined !== '1234') {
                      showToast('Mã OTP mô phỏng chưa đúng. Nhập 8888 hoặc để trống để xác nhận nhanh.');
                      return;
                    }
                    setPickupConfirmed(true);
                    showToast('Đã xác nhận OTP bốc hàng lên xe & chốt biên bản!');
                  }}
                >
                  Xác Nhận Đã Bốc Hàng Lên Xe
                </button>
              </div>
            )}

            {pickupConfirmed && (
              <div style={{ marginTop: '18px', background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: '14px', padding: '16px', textAlign: 'center' }}>
                <LucideIcon name="checkCircle" size={28} color="#059669" />
                <h4 style={{ margin: '6px 0 4px', color: '#065f46' }}>
                  Đã Xác Nhận Nhận Hàng &amp; Chốt Biên Bản Đạt Chuẩn!
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '0.8rem', color: '#047857' }}>
                  Trạng thái đã đồng bộ lên hệ thống FARMGO Farmer &amp; FARMGO B2B.
                </p>
                <button type="button" className="btn-lh-primary" onClick={() => setActiveStep(5)}>
                  Chuyển Sang Bước 5: Tiến Hành Giao Hàng Cho Các Quán <LucideIcon name="arrowRight" size={14} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* ==================== STEP 5: GIAO HÀNG & QUÉT BARCODE ==================== */}
        {activeStep === 5 && (
          <>
            <div className="logihub-counter-grid">
              <div className="logihub-kpi-card">
                <div>
                  <span className="logihub-kpi-label">Tổng Đơn Đảm Nhận</span>
                  <strong className="logihub-kpi-value">{combinedOrders.length}</strong>
                </div>
                <span className="logihub-kpi-icon is-blue">
                  <LucideIcon name="package" size={20} />
                </span>
              </div>

              <div className="logihub-kpi-card" style={{ borderColor: '#fde68a' }}>
                <div>
                  <span className="logihub-kpi-label" style={{ color: '#d97706' }}>Đơn Đang Giao Realtime</span>
                  <strong className="logihub-kpi-value is-amber">{deliveringCount}</strong>
                </div>
                <span className="logihub-kpi-icon is-amber">
                  <LucideIcon name="truck" size={20} />
                </span>
              </div>

              <div className="logihub-kpi-card" style={{ borderColor: '#a7f3d0' }}>
                <div>
                  <span className="logihub-kpi-label" style={{ color: '#059669' }}>Đã Giao Thành Công</span>
                  <strong className="logihub-kpi-value is-green">{completedCount}</strong>
                </div>
                <span className="logihub-kpi-icon is-green">
                  <LucideIcon name="checkCircle" size={20} />
                </span>
              </div>
            </div>

            <div className="logihub-barcode-bar">
              <div>
                <h3>
                  <LucideIcon name="qrCode" size={20} color="#34d399" /> Quét Mã Đơn Hàng (Barcode Scanner) Xác Nhận Giao
                </h3>
                <p>Nhập hoặc quét mã vận đơn (VD: {combinedOrders[0]?.id || 'FSC-8801'}) để xác nhận giao hàng &amp; cộng phí cước vào Ví Nhà Xe</p>
              </div>
              <form className="logihub-barcode-form" onSubmit={handleBarcodeSubmit}>
                <input
                  type="text"
                  value={barcodeInput}
                  onChange={e => setBarcodeInput(e.target.value)}
                  placeholder={`Nhập mã đơn (VD: ${combinedOrders[0]?.id || 'FSC-8801'})...`}
                  aria-label="Mã đơn hàng cần quét"
                />
                <button type="submit" className="btn-lh-primary">
                  Quét Ngay
                </button>
              </form>
            </div>

            <section className="logihub-list-card">
              <div className="logihub-list-head">
                <h3>Danh Sách Điểm Giao Hàng Chi Tiết Cho Các Quán F&amp;B</h3>
                <button type="button" className="btn-lh-secondary" onClick={() => setActiveStep(6)}>
                  Xem Đánh Giá &amp; Trách Nhiệm 12H (Bước 6) <LucideIcon name="arrowRight" size={14} />
                </button>
              </div>

              {combinedOrders.map(order => {
                const isDone = order.status === 'completed';
                return (
                  <div key={order.id} className={`logihub-order-row ${isDone ? 'is-done' : ''}`}>
                    <div className="logihub-order-info">
                      <div className="logihub-order-title-line">
                        <span className="logihub-code-pill">{order.id}</span>
                        <h4>{order.storeName}</h4>
                        <span className={`logihub-pill-badge ${isDone ? 'is-green' : ''}`}>
                          {isDone ? 'ĐÃ GIAO XONG' : 'ĐANG GIAO'}
                        </span>
                      </div>
                      <p>
                        <strong>Địa chỉ quán:</strong> {order.address}
                      </p>
                      <p>
                        Hàng hóa: {order.items} | Trọng lượng: <strong>{order.weightKg}kg</strong>
                      </p>
                    </div>

                    <div className="logihub-order-right">
                      <div className="logihub-order-money">
                        <div>
                          Phí cước: <strong className="is-fee">{formatVnd(order.fee)}</strong>
                        </div>
                        <div>
                          Tiền COD thu hộ: <strong className="is-cod">{formatVnd(order.cod)}</strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-lh-primary"
                        disabled={isDone}
                        onClick={() => void markAsDelivered(order.id)}
                      >
                        {isDone ? 'Thành Công' : 'Xác Nhận Giao'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          </>
        )}

        {/* ==================== STEP 6: ĐÁNH GIÁ & TRÁCH NHIỆM 12H ==================== */}
        {activeStep === 6 && (
          <>
            <div className="logihub-card" style={{ padding: '0 20px' }}>
              <div className="logihub-subtabs" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className={`logihub-subtab ${step6Tab === 'reviews' ? 'is-active' : ''}`}
                  onClick={() => setStep6Tab('reviews')}
                >
                  <LucideIcon name="star" size={16} color="#f59e0b" /> Đánh Giá Dịch Vụ Giao Hàng Từ Các Quán
                </button>
                <button
                  type="button"
                  className={`logihub-subtab ${step6Tab === 'returns' ? 'is-active' : ''}`}
                  onClick={() => setStep6Tab('returns')}
                >
                  <LucideIcon name="scale" size={16} color="#ef4444" /> Đổi Trả 12H &amp; Truy Thu Ví Trách Nhiệm
                  {pendingDisputes.length > 0 && (
                    <span className="logihub-dispute-tag" style={{ marginLeft: '4px', marginRight: 0 }}>
                      {pendingDisputes.length} Cần Phản Hồi
                    </span>
                  )}
                </button>
              </div>
            </div>

            {step6Tab === 'reviews' ? (
              <>
                <div className="logihub-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Tổng Hợp Đánh Giá Chất Lượng Vận Chuyển</h3>
                    <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                      Ý kiến phản hồi thực tế kèm Địa Chỉ Từng Quán F&amp;B
                    </p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ fontSize: '1.5rem', color: '#f59e0b' }}>4.9 / 5.0</strong>
                    <div style={{ color: '#f59e0b', fontSize: '0.85rem' }}>★★★★★</div>
                  </div>
                </div>

                <div className="logihub-reviews-grid">
                  {INITIAL_REVIEWS.map(rev => (
                    <article key={rev.storeName} className="logihub-review-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                          <strong style={{ fontSize: '0.92rem', color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <LucideIcon name="store" size={15} color="#059669" /> {rev.storeName}
                          </strong>
                          <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>{rev.address}</p>
                        </div>
                        <small style={{ color: '#94a3b8' }}>{rev.time}</small>
                      </div>
                      <div style={{ color: '#f59e0b', fontSize: '0.8rem', fontWeight: 700 }}>
                        {'★'.repeat(rev.rating)} <span style={{ color: '#475569', marginLeft: '4px' }}>{rev.rating}.0 / 5</span>
                      </div>
                      <blockquote>“{rev.comment}”</blockquote>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="logihub-barcode-bar">
                  <div style={{ maxWidth: '680px' }}>
                    <span className="logihub-pill-badge" style={{ marginBottom: '6px', display: 'inline-block' }}>
                      Cơ Chế Bảo Vệ Chuỗi FarmGo
                    </span>
                    <h3>Quy Trình Xử Lý Hàng Hư Hỏng &amp; Truy Thu Ví Nhà Xe</h3>
                    <p>
                      1. Admin FarmGo chi trả tiền bồi thường cho khách mua trước → 2. Đối chiếu ảnh bàn giao tại vườn &amp; dữ liệu vận chuyển để phân định lỗi Nông dân hay Nhà xe → 3. Nếu lỗi thuộc Nhà xe, hệ thống trừ tiền Ví Nhà Xe kèm lý do chi tiết để Nhà xe <strong>Chấp nhận</strong> hoặc <strong>Phản bác</strong>.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button type="button" className="btn-lh-glass" onClick={() => setWalletModalOpen(true)}>
                      <LucideIcon name="wallet" size={14} /> Xem Sao Kê Ví
                    </button>
                    <button type="button" className="btn-lh-danger" onClick={handleOpenReturnModal}>
                      <LucideIcon name="camera" size={14} /> Báo Cáo Sự Cố
                    </button>
                  </div>
                </div>

                {/* Disputes List */}
                {disputes.map(dsp => (
                  <article
                    key={dsp.id}
                    className={`logihub-dispute-card ${dsp.status !== 'pending_response' ? 'is-resolved' : ''}`}
                  >
                    <div className="logihub-card-head" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <span className="logihub-code-pill">{dsp.id}</span>
                        <span className="logihub-pill-badge is-blue">Đơn: {dsp.orderId}</span>
                        <strong style={{ fontSize: '0.92rem' }}>{dsp.storeName}</strong>
                      </div>
                      {dsp.status === 'pending_response' ? (
                        <span className="logihub-dispute-tag" style={{ padding: '4px 10px', borderRadius: '999px' }}>
                          ĐÃ TRỪ VÍ - CHỜ NHÀ XE XÁC NHẬN
                        </span>
                      ) : dsp.status === 'accepted' ? (
                        <span className="logihub-pill-badge" style={{ background: '#e2e8f0', color: '#334155' }}>
                          ĐÃ CHẤP NHẬN TRỪ TIỀN
                        </span>
                      ) : (
                        <span className="logihub-pill-badge">
                          ĐANG PHẢN BÁC - CHỜ ADMIN TÁI THẨM ĐỊNH
                        </span>
                      )}
                    </div>

                    <div className="logihub-dispute-body">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.82rem' }}>
                        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '12px' }}>
                          <strong style={{ color: '#1e3a8a', display: 'block', marginBottom: '4px' }}>
                            Luồng Xử Lý Tài Chính FarmGo:
                          </strong>
                          <span style={{ color: '#334155' }}>{dsp.adminFlowNote}</span>
                        </div>

                        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '12px' }}>
                          <strong style={{ color: '#991b1b', display: 'block', marginBottom: '4px' }}>
                            Lý Do Admin FarmGo Kết Luận Lỗi &amp; Trừ Tiền Nhà Xe:
                          </strong>
                          <span style={{ color: '#1e293b', display: 'block', lineHeight: 1.5 }}>{dsp.adminReason}</span>
                          <strong style={{ color: '#b91c1c', display: 'block', marginTop: '6px' }}>
                            Hàng hư hỏng: {dsp.damagedItem} | Nguồn lấy: {dsp.farmerName}
                          </strong>
                        </div>
                      </div>

                      <div className="logihub-dispute-amount-box">
                        <small style={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                          Số Tiền Đã Trừ Từ Ví
                        </small>
                        <strong>-{formatVnd(dsp.deductedAmount)}</strong>
                        <small style={{ color: '#64748b' }}>Trách nhiệm bảo quản vận chuyển</small>
                      </div>
                    </div>

                    {dsp.status === 'pending_response' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
                        <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          Vui lòng phản hồi quyết định truy thu của Admin FarmGo:
                        </span>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button type="button" className="btn-lh-amber" onClick={() => handleOpenAppealModal(dsp.id)}>
                            <LucideIcon name="scale" size={14} /> Phản Bác Lý Do Trừ Tiền
                          </button>
                          <button type="button" className="btn-lh-primary" onClick={() => handleAcceptDeduction(dsp.id)}>
                            <LucideIcon name="check" size={14} /> Chấp Nhận Trừ Tiền
                          </button>
                        </div>
                      </div>
                    )}

                    {dsp.status === 'accepted' && (
                      <div style={{ paddingTop: '10px', borderTop: '1px solid #f1f5f9', fontSize: '0.8rem', color: '#64748b', display: 'flex', justifyContent: 'space-between' }}>
                        <span>Nhà xe đã đồng ý chịu trách nhiệm bồi thường {formatVnd(dsp.deductedAmount)}. Hồ sơ đã đóng.</span>
                        <span>Đã đối soát ví</span>
                      </div>
                    )}

                    {dsp.status === 'appealed' && (
                      <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '12px', fontSize: '0.8rem' }}>
                        <strong style={{ color: '#92400e', display: 'block' }}>Nội dung phản bác đã gửi Admin FarmGo:</strong>
                        <p style={{ margin: '4px 0', fontStyle: 'italic', color: '#334155' }}>“{dsp.appealNote}”</p>
                        <small style={{ color: '#b45309' }}>
                          Admin FarmGo sẽ kiểm tra lại dữ liệu cảm biến và hoàn trả {formatVnd(dsp.deductedAmount)} vào Ví Nhà Xe nếu xác định lỗi thuộc về khâu đóng gói của nông dân.
                        </small>
                      </div>
                    )}
                  </article>
                ))}

                {/* Other 12H Return Requests */}
                <section className="logihub-list-card">
                  <div className="logihub-list-head">
                    <h3>Danh Sách Yêu Cầu Đổi Trả Hàng 12H Khác</h3>
                  </div>
                  {returns.map(ret => (
                    <div key={ret.id} className="logihub-order-row">
                      <div className="logihub-order-info">
                        <div className="logihub-order-title-line">
                          <span className="logihub-dispute-tag" style={{ marginRight: 0 }}>{ret.id}</span>
                          <span className="logihub-pill-badge is-blue">Mã Đơn: {ret.orderId}</span>
                          <h4>{ret.storeName}</h4>
                        </div>
                        <p><strong>Địa chỉ quán:</strong> {ret.address}</p>
                        <p style={{ color: '#dc2626', fontWeight: 600 }}>Lý do: {ret.reason}</p>
                      </div>
                      <span className={`logihub-pill-badge ${ret.status === 'approved' ? 'is-green' : ''}`}>
                        {ret.freightAction}
                      </span>
                    </div>
                  ))}
                </section>
              </>
            )}
          </>
        )}
      </main>

      {/* ==================== MODAL 1: VÍ NHÀ XE ==================== */}
      {walletModalOpen && (
        <div className="logihub-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setWalletModalOpen(false); }}>
          <div className="logihub-modal" role="dialog" aria-modal="true" aria-labelledby="wallet-modal-title">
            <div className="logihub-modal-head">
              <h3 id="wallet-modal-title">
                <LucideIcon name="wallet" size={18} color="#059669" /> Ví Điện Tử Đối Tác Vận Chuyển (FARMGO Wallet)
              </h3>
              <button type="button" className="logihub-modal-close" aria-label="Đóng" onClick={() => setWalletModalOpen(false)}>
                <LucideIcon name="x" size={16} />
              </button>
            </div>

            <div className="logihub-wallet-hero">
              <div>
                <small style={{ color: '#a7f3d0', fontWeight: 700, textTransform: 'uppercase' }}>Số Dư Khả Dụng Hiện Tại</small>
                <strong className="bal">{formatVnd(walletBalance)}</strong>
                <small style={{ color: '#d1fae5' }}>Tài khoản liên kết: Vietcombank •••• 8821 (Đối soát 17:00 hàng ngày)</small>
              </div>
              <div className="logihub-wallet-dispute-box">
                <small style={{ color: '#fde68a', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>
                  Đang Tranh Chấp / Phản Bác
                </small>
                <strong style={{ fontSize: '1.15rem', color: '#fde047' }}>{formatVnd(disputedTotalAmount)}</strong>
                <small style={{ color: '#d1fae5', display: 'block' }}>Hoàn lại nếu phản bác thành công</small>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <strong style={{ fontSize: '0.82rem', color: '#475569', textTransform: 'uppercase' }}>
                Lịch Sử Biến Động Số Dư Ví
              </strong>
              <button type="button" className="btn-lh-primary" onClick={handleWithdrawWallet}>
                Rút 500.000đ về Ngân hàng (NAPAS 24/7)
              </button>
            </div>

            <div className="logihub-tx-list">
              {walletTransactions.map(tx => (
                <div key={tx.id} className="logihub-tx-row">
                  <div>
                    <strong style={{ fontSize: '0.84rem', color: '#0f172a', display: 'block' }}>{tx.title}</strong>
                    <span style={{ fontSize: '0.76rem', color: '#64748b', display: 'block', marginTop: '2px' }}>{tx.detail}</span>
                    <small style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{tx.id} • {tx.time}</small>
                  </div>
                  <strong style={{ fontSize: '0.88rem', color: tx.type === 'debit' ? '#dc2626' : '#059669', whiteSpace: 'nowrap' }}>
                    {tx.amount > 0 ? `+${formatVnd(tx.amount)}` : formatVnd(tx.amount)}
                  </strong>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-lh-secondary" onClick={() => setWalletModalOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: PHẢN BÁC LÝ DO TRỪ TIỀN ==================== */}
      {activeAppealDispute && (
        <div className="logihub-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setAppealDisputeId(null); }}>
          <form className="logihub-modal" role="dialog" aria-modal="true" aria-labelledby="appeal-modal-title" onSubmit={handleSubmitAppeal}>
            <div className="logihub-modal-head">
              <h3 id="appeal-modal-title" style={{ color: '#b45309' }}>
                <LucideIcon name="scale" size={18} /> Gửi Khiếu Nại Phản Bác Quyết Định Trừ Tiền
              </h3>
              <button type="button" className="logihub-modal-close" aria-label="Đóng" onClick={() => setAppealDisputeId(null)}>
                <LucideIcon name="x" size={16} />
              </button>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', fontSize: '0.82rem' }}>
              <div><strong>Mã vụ việc:</strong> <span style={{ color: '#dc2626', fontWeight: 700 }}>{activeAppealDispute.id}</span></div>
              <div><strong>Số tiền bị Admin trừ:</strong> <span style={{ color: '#dc2626', fontWeight: 700 }}>{formatVnd(activeAppealDispute.deductedAmount)}</span></div>
              <p style={{ margin: '4px 0 0', color: '#64748b' }}>
                Nếu Admin FarmGo chấp nhận bằng chứng phản bác của bạn, số tiền này sẽ được hoàn trả 100% về Ví Nhà Xe.
              </p>
            </div>

            <div className="logihub-form-field">
              <label htmlFor="appeal-category">Cơ Sở Phản Bác Lỗi Vận Chuyển:</label>
              <select id="appeal-category" value={appealCategory} onChange={e => setAppealCategory(e.target.value)}>
                {APPEAL_CATEGORIES.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="logihub-form-field">
              <label htmlFor="appeal-reason">Giải Trình Chi Tiết &amp; Dẫn Chứng Đính Kèm *</label>
              <textarea
                id="appeal-reason"
                rows={3}
                required
                value={appealReasonText}
                onChange={e => setAppealReasonText(e.target.value)}
                placeholder="VD: Thùng xoài vẫn nguyên đai nguyên kiện lúc giao 07:10, nhiệt độ thùng xe duy trì ổn định 14°C suốt tuyến..."
              />
            </div>

            <div style={{ background: '#ecfdf5', border: '1px dashed #34d399', borderRadius: '10px', padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: '#065f46' }}>
              <span>Đính kèm tự động: <strong>Log Cảm Biến Nhiệt Độ &amp; Ảnh Bàn Giao Lúc 07:10</strong></span>
              <span className="logihub-pill-badge is-green">Đã đính kèm</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn-lh-secondary" onClick={() => setAppealDisputeId(null)}>
                Hủy
              </button>
              <button type="submit" className="btn-lh-amber">
                Gửi Phản Bác Cho Admin FarmGo
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL 3: BÁO CÁO SỰ CỐ CAMERA AI WATERMARK ==================== */}
      {returnModalOpen && (
        <div className="logihub-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setReturnModalOpen(false); }}>
          <form className="logihub-modal" role="dialog" aria-modal="true" aria-labelledby="return-modal-title" onSubmit={handleSubmitReturnClaim}>
            <div className="logihub-modal-head">
              <h3 id="return-modal-title" style={{ color: '#dc2626' }}>
                <LucideIcon name="alertTriangle" size={18} /> Tạo Yêu Cầu Đổi Trả Hàng (Camera AI Watermark)
              </h3>
              <button type="button" className="logihub-modal-close" aria-label="Đóng" onClick={() => setReturnModalOpen(false)}>
                <LucideIcon name="x" size={16} />
              </button>
            </div>

            <div className="logihub-form-field">
              <label htmlFor="return-order-select">Mã Đơn Hàng &amp; Tên Quán:</label>
              <select id="return-order-select" value={returnOrderId} onChange={e => setReturnOrderId(e.target.value)}>
                {combinedOrders.slice(0, 6).map(order => (
                  <option key={order.id} value={order.id}>
                    {order.id} - {order.storeName}
                  </option>
                ))}
              </select>
            </div>

            <div className="logihub-form-field">
              <label htmlFor="return-reason-input">Lý Do Đổi Trả / Sự Cố:</label>
              <input
                id="return-reason-input"
                type="text"
                value={returnReason}
                onChange={e => setReturnReason(e.target.value)}
                placeholder="Ví dụ: Dập nát 5kg xoài do xóc đường..."
              />
            </div>

            <div className="logihub-form-field">
              <label>Bằng Chứng Ảnh Chụp AI Watermark Realtime (Mô phỏng):</label>
              <div className="logihub-watermark-preview">
                <img
                  src="https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=500&auto=format&fit=crop&q=60"
                  alt="Ảnh bằng chứng nông sản"
                />
                <div className="logihub-watermark-overlay">
                  <div style={{ color: '#facc15', fontWeight: 700 }}>FARMGO AI VERIFIED PROOF</div>
                  <div>Thời Gian: {watermarkTime}</div>
                  <div>GPS: 10.762622, 106.682021 (Quận 5, TP.HCM)</div>
                  <div>Mã Đơn: {returnOrderId} | Chống Giả Mạo Chụp Cắt Mép</div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn-lh-secondary" onClick={() => setReturnModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" className="btn-lh-danger">
                Gửi Yêu Cầu Đến FARMGO App
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
