import { useCallback, useEffect, useMemo, useState } from 'react';
import { housekeepingApi, maintenanceApi, roomApi } from '../../../lib/api.js';
import { PageHead, Stat, StatusTag } from '../common/ui.jsx';

const HK_STATUS = {
  PENDING: { label: 'Chờ xử lý', tone: 'warning' },
  IN_PROGRESS: { label: 'Đang dọn', tone: 'info' },
  COMPLETED: { label: 'Hoàn thành', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
};

const MT_STATUS = {
  OPEN: { label: 'Mới báo', tone: 'warning' },
  IN_PROGRESS: { label: 'Đang sửa', tone: 'info' },
  RESOLVED: { label: 'Đã khắc phục', tone: 'success' },
  CLOSED: { label: 'Đã đóng', tone: 'neutral' },
};

export default function HousekeepingPage() {
  const [section, setSection] = useState('HK'); // 'HK' | 'MT'
  const [hkTasks, setHkTasks] = useState([]);
  const [mtTickets, setMtTickets] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState({ type: '', text: '' });
  const [assignInputs, setAssignInputs] = useState({});

  const [newRoomId, setNewRoomId] = useState('');
  const [newDescription, setNewDescription] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [hkRes, mtRes, roomRes] = await Promise.allSettled([
      housekeepingApi.list(),
      maintenanceApi.list(),
      roomApi.getAll(),
    ]);
    if (hkRes.status === 'fulfilled' && Array.isArray(hkRes.value?.data)) {
      setHkTasks(hkRes.value.data);
    }
    if (mtRes.status === 'fulfilled' && Array.isArray(mtRes.value?.data)) {
      setMtTickets(mtRes.value.data);
    }
    if (roomRes.status === 'fulfilled' && Array.isArray(roomRes.value?.data)) {
      setRooms(roomRes.value.data);
      if (!newRoomId && roomRes.value.data.length > 0) {
        setNewRoomId(String(roomRes.value.data[0].room_id));
      }
    }
    if (hkRes.status === 'rejected' && mtRes.status === 'rejected') {
      setBanner({
        type: 'warn',
        text: hkRes.reason?.message || 'Không thể tải dữ liệu buồng phòng & bảo trì.',
      });
    }
    setLoading(false);
  }, [newRoomId]);

  useEffect(() => {
    const id = setTimeout(() => {
      loadAll();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newRoomId) return;
    setBusyKey('create');
    try {
      if (section === 'HK') {
        await housekeepingApi.create({
          room_id: Number(newRoomId),
          scheduled_at: new Date().toISOString(),
        });
        setBanner({ type: 'info', text: 'Đã tạo công việc dọn phòng mới.' });
      } else {
        if (!newDescription.trim()) {
          setBanner({ type: 'warn', text: 'Vui lòng nhập mô tả sự cố bảo trì.' });
          setBusyKey('');
          return;
        }
        await maintenanceApi.create({
          room_id: Number(newRoomId),
          description: newDescription.trim(),
        });
        setNewDescription('');
        setBanner({ type: 'info', text: 'Đã tạo phiếu bảo trì mới.' });
      }
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Không thể tạo mới.' });
    } finally {
      setBusyKey('');
    }
  };

  const runHkAction = async (taskId, action) => {
    const key = `hk-${taskId}-${action}`;
    setBusyKey(key);
    try {
      if (action === 'assign') {
        const empId = Number(assignInputs[`hk-${taskId}`]);
        if (!empId) {
          setBanner({ type: 'warn', text: 'Nhập ID nhân viên trước khi phân công.' });
          setBusyKey('');
          return;
        }
        await housekeepingApi.assign(taskId, { assigned_to: empId });
      }
      if (action === 'start') await housekeepingApi.start(taskId);
      if (action === 'complete') await housekeepingApi.complete(taskId);
      if (action === 'cancel') await housekeepingApi.cancel(taskId);
      setBanner({ type: 'info', text: `Đã cập nhật công việc dọn phòng #${taskId}.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Thao tác thất bại.' });
    } finally {
      setBusyKey('');
    }
  };

  const runMtAction = async (ticketId, action) => {
    const key = `mt-${ticketId}-${action}`;
    setBusyKey(key);
    try {
      if (action === 'assign') {
        const empId = Number(assignInputs[`mt-${ticketId}`]);
        if (!empId) {
          setBanner({ type: 'warn', text: 'Nhập ID nhân viên trước khi phân công.' });
          setBusyKey('');
          return;
        }
        await maintenanceApi.assign(ticketId, { assigned_to: empId });
      }
      if (action === 'start') await maintenanceApi.start(ticketId);
      if (action === 'resolve') await maintenanceApi.resolve(ticketId, {});
      if (action === 'close') await maintenanceApi.close(ticketId);
      setBanner({ type: 'info', text: `Đã cập nhật phiếu bảo trì #${ticketId}.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Thao tác thất bại.' });
    } finally {
      setBusyKey('');
    }
  };

  const filteredHk = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hkTasks;
    return hkTasks.filter(
      (t) =>
        String(t.room_number || t.room_id).toLowerCase().includes(q) ||
        String(t.assignee_name || '').toLowerCase().includes(q) ||
        String(t.status || '').toLowerCase().includes(q)
    );
  }, [hkTasks, search]);

  const filteredMt = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mtTickets;
    return mtTickets.filter(
      (t) =>
        String(t.room_number || t.room_id).toLowerCase().includes(q) ||
        String(t.description || '').toLowerCase().includes(q) ||
        String(t.assignee_name || '').toLowerCase().includes(q)
    );
  }, [mtTickets, search]);

  return (
    <div className="crud-page">
      <PageHead
        title="Buồng phòng & Bảo trì"
        subtitle="Tạo, phân công và cập nhật tiến độ công việc dọn phòng và phiếu bảo trì."
      >
        <button type="button" className="btn-secondary" onClick={loadAll} disabled={loading}>
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </PageHead>

      {banner.text && (
        <div
          className={`report-banner ${
            banner.type === 'error'
              ? 'report-banner--error'
              : banner.type === 'warn'
              ? 'report-banner--warn'
              : ''
          }`}
          style={{ marginBottom: 14 }}
        >
          {banner.text}
        </div>
      )}

      <div className="crud-stats">
        <Stat label="Dọn phòng chờ" value={hkTasks.filter((t) => t.status === 'PENDING').length} note="Cần phân công / xử lý" />
        <Stat label="Đang dọn" value={hkTasks.filter((t) => t.status === 'IN_PROGRESS').length} note="Đang thực hiện" />
        <Stat label="Bảo trì đang mở" value={mtTickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length} note="Cần khắc phục" />
        <Stat label="Hoàn thành / Đóng" value={hkTasks.filter((t) => t.status === 'COMPLETED').length + mtTickets.filter((t) => t.status === 'CLOSED').length} note="Đã hoàn tất" />
      </div>

      <form
        onSubmit={handleCreate}
        className="dashboard-panel"
        style={{ marginBottom: 16, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
      >
        <select
          className="crud-search"
          style={{ width: 170 }}
          value={newRoomId}
          onChange={(e) => setNewRoomId(e.target.value)}
        >
          {rooms.map((rm) => (
            <option key={rm.room_id} value={rm.room_id}>
              Phòng {rm.room_number}
            </option>
          ))}
        </select>

        {section === 'MT' && (
          <input
            type="text"
            className="crud-search"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Mô tả sự cố bảo trì..."
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
          />
        )}

        <button type="submit" className="btn-primary" disabled={busyKey === 'create' || !newRoomId}>
          {section === 'HK' ? '+ Tạo việc dọn phòng' : '+ Tạo phiếu bảo trì'}
        </button>
      </form>

      <div className="crud-toolbar">
        <div className="crud-tabs" role="tablist">
          <button
            type="button"
            className={`crud-tab ${section === 'HK' ? 'active' : ''}`}
            onClick={() => setSection('HK')}
          >
            Dọn phòng ({hkTasks.length})
          </button>
          <button
            type="button"
            className={`crud-tab ${section === 'MT' ? 'active' : ''}`}
            onClick={() => setSection('MT')}
          >
            Bảo trì ({mtTickets.length})
          </button>
        </div>

        <input
          type="search"
          className="crud-search"
          placeholder="Tìm theo phòng, nhân viên, mô tả..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="dashboard-panel">
        <div className="table-scroll">
          {section === 'HK' ? (
            <table className="activity-table">
              <thead>
                <tr>
                  <th scope="col">Mã</th>
                  <th scope="col">Phòng</th>
                  <th scope="col">Nhân viên</th>
                  <th scope="col">Lịch dọn</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredHk.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="cell-muted">Chưa có công việc dọn phòng.</td>
                  </tr>
                ) : (
                  filteredHk.map((t) => (
                    <tr key={t.task_id}>
                      <td><strong>#{t.task_id}</strong></td>
                      <td>Phòng {t.room_number || t.room_id}</td>
                      <td>{t.assignee_name || (t.assigned_to ? `NV #${t.assigned_to}` : 'Chưa phân công')}</td>
                      <td>{String(t.scheduled_at || '--').slice(0, 16).replace('T', ' ')}</td>
                      <td><StatusTag map={HK_STATUS} value={t.status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          {t.status === 'PENDING' && (
                            <>
                              <input
                                type="number"
                                min="1"
                                placeholder="ID NV"
                                value={assignInputs[`hk-${t.task_id}`] || ''}
                                onChange={(e) =>
                                  setAssignInputs((p) => ({ ...p, [`hk-${t.task_id}`]: e.target.value }))
                                }
                                style={{ width: 64, padding: '4px 6px', fontSize: 12, borderRadius: 4, border: '1px solid var(--border)' }}
                              />
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={Boolean(busyKey)}
                                onClick={() => runHkAction(t.task_id, 'assign')}
                              >
                                Giao
                              </button>
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={Boolean(busyKey)}
                                onClick={() => runHkAction(t.task_id, 'start')}
                              >
                                Bắt đầu
                              </button>
                            </>
                          )}
                          {t.status === 'IN_PROGRESS' && (
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={Boolean(busyKey)}
                              onClick={() => runHkAction(t.task_id, 'complete')}
                            >
                              Hoàn thành
                            </button>
                          )}
                          {(t.status === 'PENDING' || t.status === 'IN_PROGRESS') && (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={Boolean(busyKey)}
                              onClick={() => runHkAction(t.task_id, 'cancel')}
                            >
                              Hủy
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="activity-table">
              <thead>
                <tr>
                  <th scope="col">Mã</th>
                  <th scope="col">Phòng</th>
                  <th scope="col">Mô tả sự cố</th>
                  <th scope="col">Kỹ thuật</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredMt.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="cell-muted">Chưa có phiếu bảo trì.</td>
                  </tr>
                ) : (
                  filteredMt.map((t) => (
                    <tr key={t.ticket_id}>
                      <td><strong>#{t.ticket_id}</strong></td>
                      <td>Phòng {t.room_number || t.room_id}</td>
                      <td>{t.description}</td>
                      <td>{t.assignee_name || (t.assigned_to ? `NV #${t.assigned_to}` : 'Chưa phân công')}</td>
                      <td><StatusTag map={MT_STATUS} value={t.status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          {t.status === 'OPEN' && (
                            <>
                              <input
                                type="number"
                                min="1"
                                placeholder="ID NV"
                                value={assignInputs[`mt-${t.ticket_id}`] || ''}
                                onChange={(e) =>
                                  setAssignInputs((p) => ({ ...p, [`mt-${t.ticket_id}`]: e.target.value }))
                                }
                                style={{ width: 64, padding: '4px 6px', fontSize: 12, borderRadius: 4, border: '1px solid var(--border)' }}
                              />
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={Boolean(busyKey)}
                                onClick={() => runMtAction(t.ticket_id, 'assign')}
                              >
                                Giao
                              </button>
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={Boolean(busyKey)}
                                onClick={() => runMtAction(t.ticket_id, 'start')}
                              >
                                Bắt đầu
                              </button>
                            </>
                          )}
                          {t.status === 'IN_PROGRESS' && (
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={Boolean(busyKey)}
                              onClick={() => runMtAction(t.ticket_id, 'resolve')}
                            >
                              Đã khắc phục
                            </button>
                          )}
                          {t.status === 'RESOLVED' && (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={Boolean(busyKey)}
                              onClick={() => runMtAction(t.ticket_id, 'close')}
                            >
                              Đóng phiếu
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
