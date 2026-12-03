# FARMGO — Contract v5: Escrow, đối soát và ca giao

Được người dùng duyệt triển khai 23/10/2026. Kế thừa v4 tại 03-data-api-contract-v4-archive.md và v3; các thay đổi dưới đây ưu tiên áp dụng. Chỉ giao dịch demo, không kết nối ngân hàng.

## Schema và lịch sử
Schema 4 → 5 thêm allocations, ledger, withdrawals, operations. Giữ nguyên IDs, ảnh, tồn, profiles, QC, claims và đơn. Không thêm deliveredAt, escrow, giao dịch hoặc trạng thái đã hoàn/đối soát cho lịch sử. Đơn chưa có allocation luôn hiển thị “Không có thanh toán demo”. Quyết định hoàn v4 giữ nguyên nhưng không hồi tố tiền. Ghi storage nguyên tử trước khi công bố state, lỗi giữ bản cũ.

## Đặt và giao
NewOrderInput bổ sung deliveryDate (YYYY-MM-DD ngày Việt Nam từ ngày mai), deliverySlot MORNING (05–07h) / AFTERNOON (13–15h), requestKey (chuỗi ổn định cho cùng lần đặt). Quote không cần requestKey; place bắt buộc. Chỉ UI cũ chưa chọn lịch được quote giá với ngày mai/ca sáng mặc định để tương thích; UI checkout mới luôn gửi cả hai. Order thêm các trường lịch và paymentRequestKey. Shipment snapshot deliveryDate?/deliverySlot?; không gom khác lịch/ca hoặc trộn lịch sử thiếu lịch với đơn mới.
Một mutate duy nhất kiểm tra điều kiện hồ sơ/QC/tồn, trừ tồn, tạo đơn PAID và giữ total. Lỗi không thay đổi gì. placeOrder cùng requestKey và cùng payload trả đơn cũ, khác payload báo lỗi. Snapshot QC/giá và ngày/ca bất biến. Gom 22h vẫn bằng nút, không tự chạy theo đồng hồ.

## Tiền
EscrowAllocation: id, orderId, supplierId, goodsVnd, refundedVnd, status HELD/SETTLED, feeVnd?, supplierNetVnd?, settledAt?. Shipping theo ledger HOLD riêng và Order.shippingFeeVnd, không vào số dư NCC.
LedgerEntry: id, key duy nhất, kind HOLD/REFUND/SETTLEMENT/WITHDRAWAL, orderId?, supplierId?, claimId?, withdrawalId?, amountVnd, feeVnd?, createdAt. HOLD toàn bộ order.totalVnd một lần. REFUND chỉ tiền hàng; SETTLEMENT ghi gross net hàng và fee. held = tổng HOLD − REFUND − SETTLEMENT (ship còn giữ riêng). Không có giải ngân tự động.
- decideClaim của v4 mở rộng: khi APPROVED và có allocation, trong cùng mutate ghi REFUND theo claimId đúng một lần; nếu đã đối soát hoặc tiền thiếu thì rollback. Lịch sử không có allocation chỉ ghi quyết định, không ghi giao dịch.
- settleEscrow({orderId,supplierId}): Admin, giao thành công + ít nhất 2 giờ, không còn claim OPEN/RESPONDED của đúng phần NCC. Trả allocation đã settled khi gọi lại. feeVnd=round((goodsVnd−refundedVnd)*3/100) một lần, supplierNetVnd=goods−refund−fee. Shipping không tính phí.
- Withdrawal: id,supplierId,amountVnd,status PENDING/APPROVED/REJECTED,requestKey,createdAt,note?,reviewedAt. Số dư available = tổng supplierNet settled − tổng withdrawal APPROVED − tổng PENDING. PENDING giữ chỗ; từ chối giải phóng. Không cho amount <=0 hoặc vượt available.
- requestWithdrawal({supplierId,amountVnd,requestKey}): NCC sở hữu; idempotent theo requestKey+payload. reviewWithdrawal({withdrawalId,approved,note}): Admin, quyết định đúng một lần; gọi lại cùng payload trả kết quả cũ, khác payload báo lỗi. Từ chối bắt buộc lý do.
- getFinance(): {allocations,ledger,withdrawals,balances:[{supplierId,availableVnd,reservedVnd,paidVnd}]}. Admin tất cả; NCC chỉ phần mình; khách chỉ order của mình, không nhận balances NCC.
- Mọi tiền VND nguyên an toàn. operations lưu fingerprint request bền qua refresh. Các giao dịch không có bên ngoài; idempotency và storage nằm trong cùng mutate.

## Đồng hồ và nghiệm thu
getDemoClock / advanceDemoClock từ v4 dùng chung cho đặt/nhận/khiếu nại/SLA/đối soát, lưu qua refresh. Reset toàn bộ state về schema5, không xóa storage khác.
Chuẩn 10kg×32000 + ship30000 = giữ350000; hoàn2kg64000; hàng ròng256000; phí7680; NCC248320; ship30000. Cần kiểm tra đa NCC, khóa đúng phần, không lặp tiền, không rút vượt số dư, không gom khác ca, migration và lỗi lưu.
Không VAT/hóa đơn/công nợ/khóa giá/tự giao/đổi hàng/video/OCR hoặc dịch vụ thật.


## Customer checkout demo extension — approved 2026-10-30
User approved selectable fees and persistence in demo orders. `NewOrderInput.checkoutOptions?` contains `orderMode: SINGLE | GROUP`, `carrier: GHN | GHTK | TRUCK`, `paymentMethod: BANK | COD | MOMO | ZALOPAY`, `insurance: boolean`. Quote and Order snapshot these options plus optional `insuranceFeeVnd`. Existing callers/orders without options retain address-based shipping and zero insurance.
Single fees: GHN 35,000 VND, GHTK 30,000 VND, truck 25,000 VND. GROUP uses a provisional demo fee 20,000 VND, without actual grouping. Insurance is rounded to nearest VND at 0.5% of goods subtotal. Total = goods + shipping + insurance. Options are validated and included in payment idempotency fingerprint. All payment choices, including COD, use the existing simulated PAID/Escrow flow; no real payment, carrier or insurance integration. Escrow HOLD records total; supplier allocation remains goods only; insurance does not alter supplier payout or claims policy.
Home sale shelf uses fixed demo comparison prices and live listing prices as final purchase prices; does not overwrite seller prices or stock. No artificial countdown or sales counts.

## Đặt trước vụ thu hoạch

Phần mở rộng mô phỏng dùng ba mảng tùy chọn `harvestLots`, `preorders`, `harvestRequests` trong dữ liệu v5. Tồn lô thu hoạch tách khỏi tồn bán ngay. Lượng bán được bằng sản lượng dự kiến trừ hao hụt làm tròn lên theo kg nguyên. Chỉ đơn `DEPOSITED` chiếm khối lượng.

`preorderService.ts` cung cấp `getPreorderMarket`, `publishHarvestLot`, `completeHarvestLot`, `createPreorder`, `confirmPreorder`, `depositPreorder` và `submitHarvestRequest`. Mỗi khách dùng một mã yêu cầu ổn định cho lần tạo đơn. Đơn lưu giá/kg tại thời điểm tạo. Xác nhận OTP/QR mô phỏng chuyển `PENDING` sang `CONFIRMED`. Ký quỹ mô phỏng 10% (làm tròn VND) chuyển sang `DEPOSITED` sau khi kiểm tra lại lượng còn và lưu trong cùng thao tác. Gửi lại thao tác ký quỹ trả đơn đã ghi nhận. Khi trình duyệt hỗ trợ Web Locks, thao tác ghi đặt trước cùng origin được tuần tự hóa và đọc lại bản lưu trước khi ghi.

Hoàn tất lô đóng nhận xác nhận và cọc mới. Các khoản cọc chỉ ghi trên đơn đặt trước. Chưa thu 90% còn lại, hủy/hoàn cọc, bù thiếu sản lượng hoặc hạch toán chung với sổ Escrow bán ngay. Yêu cầu riêng được hiển thị cho nhà vườn như nhu cầu chung.

## FARMGO Xanh

Dữ liệu v5 bổ sung hai mảng tùy chọn `greenPickups` và `greenVouchers`, tách theo tài khoản mua. Yêu cầu thu gom chuyển `WAITING` → `EN_ROUTE` → `COMPLETE`. Xác nhận mô phỏng OTP/QR ghi khối lượng cân thực tế một lần. Mỗi kg nguyên đã bàn giao cộng 2.000 điểm. Đổi 50.000 hoặc 100.000 điểm lấy voucher vận chuyển cùng mệnh giá VND. Mã yêu cầu đổi voucher dùng để chống ghi lặp.

`NewOrderInput.greenVoucherId` là tùy chọn. Báo giá kiểm tra quyền sở hữu và trạng thái voucher. `shippingDiscountVnd` bằng mức nhỏ hơn giữa phí giao và mệnh giá. Tổng đơn và khoản giữ Escrow giảm đúng số này. Khi đặt đơn thành công, voucher gắn với mã đơn trong cùng thao tác lưu. Mã voucher tham gia fingerprint chống lặp, và fingerprint của đơn cũ được giữ tương thích. Voucher dùng một lần, phần mệnh giá dư không chuyển sang đơn khác. Voucher FARMGO Xanh và mã khuyến mãi giao diện cũ không cộng dồn.

## Cổng HTX Phân bón

Quán đăng ký thu gom ở FARMGO Xanh. Cổng HTX mô phỏng xác nhận yêu cầu, điều xe và cân tại quán theo chuỗi WAITING → CONFIRMED → EN_ROUTE → COMPLETE. COMPLETE lưu số kg thực tế và thời điểm cộng điểm đúng một lần. Khi nhập xưởng, ghi thêm receivedAt trên cùng yêu cầu và không cộng lại điểm. Các bản ghi COMPLETE trước đây tiếp tục giữ điểm và chỉ tính vào lượng nhập xưởng khi có receivedAt.

Dữ liệu thương mại HTX là phần mở rộng tùy chọn của bản lưu v5. Cổng dùng danh mục, tồn và đơn vật tư mẫu riêng. Khi chuyển đơn đang chờ sang đang giao, trừ tồn một lần. Doanh thu tính từ đơn đã giao. Cổng HTX là môi trường thao tác mô phỏng mở qua đường dẫn riêng.

## Set giá & Duyệt giá lô hàng (Seller & Admin)

Mở rộng trên `ProductListing` với 8 trạng thái duyệt giá (`PriceApprovalStatus`): `PENDING_CONFIRMATION` (Chờ xác nhận), `NEED_DISCUSSION` (Chờ thảo luận), `PRICE_REVISION_REQUESTED` (Yêu cầu sửa giá), `REVISION_SUBMITTED` (Chờ xác nhận yêu cầu), `APPROVED` (Đã xác nhận), `ACTIVE_SELLING` (Đang đăng bán), `SOLD_OUT` (Đã bán xong), `REJECTED` (Bị từ chối).

- Mỗi lô hàng có thể khai báo phân loại (`GRADE_1` / `GRADE_2` / `GRADE_3`), độ chín (`ripenessPercent`), chứng chỉ tùy chọn (`certifications`), khung giá tham chiếu vùng (`referenceMinPrice`, `referenceMaxPrice`), giá đề xuất (`proposedPricePerKg`), và bậc giá sỉ theo sản lượng (`wholesaleTiers`: 10–29kg, 30–50kg, >50kg).
- Lô mới tạo từ luồng đăng lô set giá đi vào `PENDING_CONFIRMATION` (`active = false`) và chỉ hiển thị trên Chợ Sỉ sau khi Admin duyệt (`ACTIVE_SELLING`). Dữ liệu cũ không có `priceApprovalStatus` vẫn giữ tương thích ngược.
- `pricingService.ts` cung cấp: `getReferencePriceBands`, `updateReferencePriceBand`, `submitLotPricing`, `respondToPriceReview`, `reviewProductPrice`, `toggleApprovedLotSelling`, `evaluatePriceBand`.
- Admin xử lý duyệt giá tại `/admin/products` (`PricingPage`): Duyệt & mở bán, Duyệt (chưa mở bán), Mở thảo luận, Yêu cầu sửa giá (kèm giá gợi ý & ghi chú), hoặc Từ chối (bắt buộc lý do). Nhà vườn phản hồi thảo luận hoặc sửa giá sẽ chuyển lô sang `REVISION_SUBMITTED` để Admin xác nhận lại.
