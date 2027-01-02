import { useCallback, useEffect, useMemo, useState } from 'react';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { count, optionsOf } from '../common/utils.js';
import { employeeApi } from '../../../lib/api.js';

const STAFF_STATUS = {
  active: { label: 'Đang làm việc', tone: 'success' },
  inactive: { label: 'Đã khóa / Nghỉ việc', tone: 'neutral' },
};

const ROLE_OPTIONS = [
  { value: 'RECEPTION', label: 'RECEPTION (Lễ tân)' },
  { value: 'HOUSEKEEPING', label: 'HOUSEKEEPING (Buồng phòng)' },
  { value: 'MAINTENANCE', label: 'MAINTENANCE (Kỹ thuật)' },
  { value: 'ACCOUNTANT', label: 'ACCOUNTANT (Kế toán)' },
  { value: 'ADMIN', label: 'ADMIN (Quản trị viên)' },
];

const initials = (name) => {
  const parts = String(name || 'NV').trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

const mapEmployee = (emp) => ({
  id: emp.employee_id,
  code: `NV-${String(emp.employee_id).padStart(3, '0')}`,
  full_name: emp.full_name ?? '',
  name: emp.full_name ?? '',
  email: emp.email ?? '',
  job_title: emp.job_title ?? '',
  role_code: (emp.roles && emp.roles[0]) || 'RECEPTION',
  rolesText: (emp.roles || []).join(', '),
  status: emp.is_active ? 'active' : 'inactive',
  password: '',
});

export default function StaffPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEmployees = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await employeeApi.list({ include_inactive: true, limit: 200 });
      setRows(Array.isArray(res.data) ? res.data.map(mapEmployee) : []);
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách nhân viên.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const handleSave = async (values, modal) => {
    if (modal.mode === 'add') {
      const password = String(values.password || '');
      if (password.length < 8) {
        throw new Error('Mật khẩu tài khoản nhân viên mới phải có ít nhất 8 ký tự.');
      }
      await employeeApi.create({
        email: String(values.email || '').trim(),
        password,
        full_name: String(values.full_name || '').trim(),
        job_title: String(values.job_title || '').trim(),
        role_code: values.role_code || 'RECEPTION',
      });
    } else {
      const payload = {
        full_name: String(values.full_name || '').trim(),
        job_title: String(values.job_title || '').trim(),
        role_code: values.role_code || undefined,
        is_active: values.status !== 'inactive',
      };
      if (values.password && String(values.password).trim()) {
        if (String(values.password).length < 8) {
          throw new Error('Mật khẩu mới phải có ít nhất 8 ký tự.');
        }
        payload.password = String(values.password);
      }
      await employeeApi.update(modal.row.id, payload);
    }
    await loadEmployees();
  };

  const handleDelete = async (row) => {
    await employeeApi.remove(row.id);
    await loadEmployees();
  };

  const config = useMemo(
    () => ({
      title: 'Nhân viên',
      subtitle: 'Quản lý tài khoản nhân viên, chức danh và phân quyền vai trò.',
      addLabel: 'Thêm nhân viên',
      noun: 'nhân viên',
      label: (r) => r.name,
      exportName: 'nhan-vien',
      searchKeys: ['name', 'code', 'email', 'job_title', 'rolesText'],
      searchPlaceholder: 'Tìm theo tên, email, chức vụ hoặc vai trò...',
      rows,
      stats: (list) => [
        { label: 'Tổng nhân viên', value: list.length, note: 'Trong hệ thống' },
        { label: 'Đang làm việc', value: count(list, (r) => r.status === 'active'), note: 'Tài khoản hoạt động' },
        { label: 'Đã khóa / Nghỉ', value: count(list, (r) => r.status === 'inactive'), note: 'Không thể đăng nhập' },
        { label: 'Quản trị viên', value: count(list, (r) => r.role_code === 'ADMIN'), note: 'Vai trò ADMIN' },
      ],
      tabs: [
        { id: 'all', label: 'Tất cả', match: () => true },
        { id: 'active', label: 'Đang làm việc', match: (r) => r.status === 'active' },
        { id: 'inactive', label: 'Đã khóa', match: (r) => r.status === 'inactive' },
      ],
      filters: [
        {
          id: 'role_code',
          all: 'Tất cả vai trò',
          options: ROLE_OPTIONS,
          get: (r) => r.role_code,
        },
      ],
      columns: [
        {
          key: 'name',
          label: 'Nhân viên',
          render: (r) => (
            <div className="avatar-cell">
              <span className="avatar-sm" aria-hidden="true">{initials(r.name)}</span>
              <div className="cell-stack">
                <strong>{r.name}</strong>
                <small>{r.email}</small>
              </div>
            </div>
          ),
          text: (r) => r.name,
        },
        { key: 'code', label: 'Mã NV' },
        { key: 'job_title', label: 'Chức vụ' },
        { key: 'rolesText', label: 'Vai trò' },
        {
          key: 'status',
          label: 'Trạng thái',
          render: (r) => <StatusTag map={STAFF_STATUS} value={r.status} />,
          text: (r) => STAFF_STATUS[r.status]?.label ?? '',
        },
      ],
      fields: [
        { name: 'full_name', label: 'Họ và tên', required: true, placeholder: 'Trần Minh Quân' },
        { name: 'email', label: 'Email đăng nhập', type: 'email', required: true, placeholder: 'staff@hms.example' },
        { name: 'job_title', label: 'Chức vụ', required: true, placeholder: 'Nhân viên Lễ tân' },
        {
          name: 'role_code',
          label: 'Vai trò phân quyền',
          type: 'select',
          options: ROLE_OPTIONS,
          default: 'RECEPTION',
        },
        {
          name: 'status',
          label: 'Trạng thái (khi sửa)',
          type: 'select',
          options: optionsOf(STAFF_STATUS),
          default: 'active',
        },
        {
          name: 'password',
          label: 'Mật khẩu (>= 8 ký tự; để trống nếu giữ nguyên khi sửa)',
          type: 'password',
          placeholder: 'Nhập mật khẩu...',
        },
      ],
      onSave: handleSave,
      onDelete: handleDelete,
    }),
    [rows]
  );

  if (loading) return <div className="admin-dashboard"><p>Đang tải danh sách nhân viên...</p></div>;
  if (error) {
    return (
      <div className="admin-dashboard">
        <h2>Nhân viên</h2>
        <p role="alert">{error}</p>
        <button type="button" className="btn-secondary" onClick={loadEmployees}>Thử lại</button>
      </div>
    );
  }

  return <CrudPage config={config} />;
}
