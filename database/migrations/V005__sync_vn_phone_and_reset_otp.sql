-- ============================================================================
-- MIGRATION: database/migrations/V005__sync_vn_phone_and_reset_otp.sql
-- Idempotent migration cho các DB đã chạy V001..V004 bản trước:
--   1. Cho phép purpose = 'RESET_PASSWORD' trong bảng email_otp
--   2. Siết ràng buộc ck_guest_phone_vietnam đúng đầu số di động VN (03/05/07/08/09 hoặc +84)
-- ============================================================================

BEGIN;

ALTER TABLE email_otp
    DROP CONSTRAINT IF EXISTS ck_email_otp_purpose,
    ADD CONSTRAINT ck_email_otp_purpose CHECK (
        purpose IN ('REGISTER', 'RESET_PASSWORD')
    );

ALTER TABLE guest
    DROP CONSTRAINT IF EXISTS ck_guest_phone_vietnam,
    ADD CONSTRAINT ck_guest_phone_vietnam CHECK (
        phone ~ '^(0|\+84)[ .()-]*[35789]([ .()-]*[0-9]){8}$'
        AND length(phone) BETWEEN 10 AND 20
    );

COMMIT;
