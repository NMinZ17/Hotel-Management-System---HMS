
import { useState } from 'react';
import DataTable from './DataTable.jsx';
import FormModal from './FormModal.jsx';
import Glyph from './Glyph.jsx';
import { PageHead, Stat } from './ui.jsx';
import { exportCsv } from './utils.js';

export default function CrudPage({ config }) {
  // Chỉ sử dụng dữ liệu được truyền từ API hoặc nguồn dữ liệu thật.
  // Không tự tạo dữ liệu mẫu.
  const rows = config.rows ?? [];

  const [modal, setModal] = useState(null);
  const [actionError, setActionError] = useState('');

  const save = async (values) => {
    if (!config.onSave || !modal) return;
    setActionError('');
    try {
      await config.onSave(values, modal);
      setModal(null);
    } catch (err) {
      setActionError(err?.message || 'Không thể lưu thay đổi.');
    }
  };

  const remove = async (row) => {
    if (!config.onDelete) return;

    const label = config.label
      ? config.label(row)
      : row.id;

    if (window.confirm(`Xóa ${config.noun} "${label}"?`)) {
      setActionError('');
      try {
        await config.onDelete(row);
      } catch (err) {
        setActionError(err?.message || 'Không thể xóa mục đã chọn.');
      }
    }
  };

  const patch = async (row, changes) => {
    if (!config.onPatch) return;
    setActionError('');
    try {
      await config.onPatch(row, changes);
    } catch (err) {
      setActionError(err?.message || 'Không thể cập nhật dữ liệu.');
    }
  };

  const stats = config.stats
    ? config.stats(rows)
    : [];

  return (
    <div className="admin-dashboard">
      <PageHead
        title={config.title}
        subtitle={config.subtitle}
      >
        <button
          type="button"
          className="dashboard-button"
          onClick={() =>
            exportCsv(config.exportName, config.columns, rows)
          }
        >
          <Glyph name="download" size={15} />
          Xuất báo cáo
        </button>

        {config.onSave && config.addLabel && (
          <button
            type="button"
            className="btn-primary"
            style={{ color: '#ffffff' }}
            onClick={() => setModal({ mode: 'add' })}
          >
            <Glyph name="plus" size={15} />
            {config.addLabel}
          </button>
        )}
      </PageHead>

      {actionError && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            marginBottom: 14,
            borderRadius: 8,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 13.5,
          }}
        >
          {actionError}
        </div>
      )}

      <section
        className="dashboard-statistics"
        aria-label="Thống kê nhanh"
      >
        {stats.map(stat => (
          <Stat key={stat.label} {...stat} />
        ))}
      </section>

      <DataTable
        noun={config.noun}
        columns={config.columns}
        rows={rows}
        tabs={config.tabs}
        filters={config.filters}
        searchKeys={config.searchKeys}
        searchPlaceholder={config.searchPlaceholder}
        extraActions={config.onPatch ? config.extraActions : undefined}
        onEdit={
          config.onSave
            ? row => setModal({ mode: 'edit', row })
            : undefined
        }
        onDelete={config.onDelete ? remove : undefined}
        onPatch={config.onPatch ? patch : undefined}
      />

      {modal && (
        <FormModal
          title={
            modal.mode === 'edit'
              ? `Chỉnh sửa ${config.noun}`
              : config.addLabel
          }
          fields={config.fields}
          initial={modal.row}
          submitLabel={
            modal.mode === 'edit'
              ? 'Lưu thay đổi'
              : config.addLabel
          }
          onSubmit={save}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
