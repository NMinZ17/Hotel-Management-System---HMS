import { useEffect, useState } from 'react';
import { authApi } from '../../lib/api';
import './OtpScreen.css';

export default function OtpScreen({ email, onSuccess, onBack }) {
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message || 'Có lỗi xảy ra, vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const verify = (e) => {
    e.preventDefault();
    run(async () => {
      await authApi.verifyOtp({ email, otp });
      onSuccess();
    });
  };

  const resend = () => run(async () => {
    await authApi.resendOtp({ email });
    setWait(60);
  });

  return (
    <div className="otp-page">
      <form className="otp-card" onSubmit={verify}>
        <h1>Xác nhận email</h1>
        <p>Nhập mã 6 số đã gửi đến <strong>{email}</strong></p>
        <input autoFocus inputMode="numeric" autoComplete="one-time-code" aria-label="Mã OTP" maxLength={6}
          value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} />
        {error && <p role="alert" className="otp-error">{error}</p>}
        <button type="submit" className="otp-main" disabled={busy || otp.length < 6}>Xác nhận</button>
        <button type="button" disabled={busy || wait > 0} onClick={resend}>
          {wait > 0 ? `Gửi lại mã sau ${wait}s` : 'Gửi lại mã'}
        </button>
        <button type="button" onClick={onBack}>← Quay lại</button>
      </form>
    </div>
  );
}