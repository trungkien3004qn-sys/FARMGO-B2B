import { useEffect, useState } from 'react';
import type { BusinessProfile, Supplier } from '../../types';
import { getBusinessProfiles, getSuppliers, subscribeDemoData } from '../../services/demoService';
import { getSupplierYieldSummary, type SupplierYieldSummary } from '../../services/governanceService';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';

interface SupplierRow {
  supplier: Supplier;
  profile?: BusinessProfile;
  yieldSummary?: SupplierYieldSummary;
}

export function AdminSuppliersPage() {
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let disposed = false;
    const load = async () => {
      try {
        const [suppliers, profiles] = await Promise.all([getSuppliers(), getBusinessProfiles()]);
        const yields = await Promise.all(suppliers.map(s => getSupplierYieldSummary(s.id)));
        if (!disposed) {
          setRows(
            suppliers.map((supplier, idx) => ({
              supplier,
              profile: profiles.find(p => p.id === supplier.id && p.role === 'SUPPLIER'),
              yieldSummary: yields[idx],
            }))
          );
          setError(undefined);
        }
      } catch (err) {
        if (!disposed) setError(err instanceof Error ? err.message : 'Không tải được nhà cung cấp.');
      } finally {
        if (!disposed) setLoading(false);
      }
    };
    const unsubscribe = subscribeDemoData(() => {
      void load();
    });
    void load();
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  return (
    <>
      <div className="page-heading suppliers-page-heading">
        <div>
          <h1>Nhà cung cấp &amp; Kiểm soát trần sản lượng</h1>
          <p>Theo dõi tình trạng xác minh 4 lớp và sản lượng lũy kế theo mùa vụ của từng nhà vườn.</p>
        </div>
      </div>
      {error && <ErrorMessage message={error} />}
      {loading ? (
        <LoadingSpinner />
      ) : (
        <section className="card supplier-directory-card">
          <header className="supplier-directory-heading">
            <h2>Danh sách nhà cung cấp</h2>
            <span>{rows.length} đơn vị</span>
          </header>
          {rows.length === 0 ? (
            <div className="supplier-directory-empty">Chưa có nhà cung cấp nào.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nhà vườn / HTX</th>
                    <th>Vùng trồng &amp; Diện tích</th>
                    <th>Trạng thái 4 lớp</th>
                    <th>Kiểm soát trần Lớp 4</th>
                    <th>Liên hệ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ supplier, profile, yieldSummary }) => (
                    <tr key={supplier.id}>
                      <td>
                        <strong>{supplier.name}</strong>
                        <small>{supplier.taxCode || 'Hộ nông dân'}</small>
                      </td>
                      <td>
                        <div>{supplier.regionLabel || supplier.gardenAddress}</div>
                        <small>{profile?.farmAreaHa ? `${profile.farmAreaHa} ha` : 'Chưa khai diện tích'}</small>
                      </td>
                      <td>
                        <span className={`fg-status-pill is-${profile?.status === 'APPROVED' ? 'approved' : profile?.status === 'REJECTED' ? 'rejected' : 'pending'}`}>
                          {profile?.status === 'APPROVED' ? 'Đạt Lớp 1 & 2 (Mở bán)' : profile?.status === 'REJECTED' ? 'Cần bổ sung' : 'Chờ duyệt'}
                        </span>
                      </td>
                      <td>
                        {yieldSummary ? (
                          <div>
                            <strong>
                              {yieldSummary.totalCommittedKg.toLocaleString('vi-VN')} / {yieldSummary.maxCapKg.toLocaleString('vi-VN')} kg
                            </strong>
                            <small>
                              ({yieldSummary.utilizationPercent}% trần · Còn {yieldSummary.remainingCapKg.toLocaleString('vi-VN')} kg)
                            </small>
                          </div>
                        ) : (
                          'Chưa có dữ liệu'
                        )}
                      </td>
                      <td>{supplier.phone || <span className="supplier-missing-value">Chưa bổ sung</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
