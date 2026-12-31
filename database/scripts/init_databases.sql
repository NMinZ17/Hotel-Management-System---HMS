-- ============================================================================
-- SCRIPT: database/scripts/init_databases.sql
-- Mục đích: Khởi tạo 3 database độc lập (dev, test, bench) và user riêng biệt
-- Bảo mật: Không lưu mật khẩu cứng trong Git; truyền mật khẩu qua biến psql -v:
--   psql -U postgres -v ON_ERROR_STOP=1 \
--        -v dev_pass='<STRONG_DEV_PASS>' \
--        -v test_pass='<STRONG_TEST_PASS>' \
--        -v bench_pass='<STRONG_BENCH_PASS>' \
--        -f database/scripts/init_databases.sql
-- ============================================================================

SELECT set_config('hms.dev_pass',   :'dev_pass',   false);
SELECT set_config('hms.test_pass',  :'test_pass',  false);
SELECT set_config('hms.bench_pass', :'bench_pass', false);

DO $$
DECLARE
    v_dev   text := current_setting('hms.dev_pass', true);
    v_test  text := current_setting('hms.test_pass', true);
    v_bench text := current_setting('hms.bench_pass', true);
BEGIN
    IF COALESCE(length(trim(v_dev)), 0) < 8
       OR COALESCE(length(trim(v_test)), 0) < 8
       OR COALESCE(length(trim(v_bench)), 0) < 8 THEN
        RAISE EXCEPTION 'Cần truyền đủ 3 mật khẩu >= 8 ký tự qua -v dev_pass=... -v test_pass=... -v bench_pass=...';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hms_dev_user') THEN
        EXECUTE format('CREATE USER hms_dev_user WITH PASSWORD %L', v_dev);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hms_test_user') THEN
        EXECUTE format('CREATE USER hms_test_user WITH PASSWORD %L', v_test);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hms_bench_user') THEN
        EXECUTE format('CREATE USER hms_bench_user WITH PASSWORD %L', v_bench);
    END IF;
END $$;

-- Lưu ý: CREATE DATABASE không thể chạy bên trong khối DO/transaction
DROP DATABASE IF EXISTS hms_dev;
DROP DATABASE IF EXISTS hms_test;
DROP DATABASE IF EXISTS hms_bench;

CREATE DATABASE hms_dev   OWNER hms_dev_user   ENCODING 'UTF8' TEMPLATE template0;
CREATE DATABASE hms_test  OWNER hms_test_user  ENCODING 'UTF8' TEMPLATE template0;
CREATE DATABASE hms_bench OWNER hms_bench_user ENCODING 'UTF8' TEMPLATE template0;

GRANT ALL PRIVILEGES ON DATABASE hms_dev   TO hms_dev_user;
GRANT ALL PRIVILEGES ON DATABASE hms_test  TO hms_test_user;
GRANT ALL PRIVILEGES ON DATABASE hms_bench TO hms_bench_user;
