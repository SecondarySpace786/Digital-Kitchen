-- Phase 09: analytics settings, saved reports, targets, scenarios, business alerts and scheduled reports.
-- Adds 8 tables. Changes no existing tables or rows. Safe to run twice.
-- Until it is applied, every analytics figure still works; only saving and scheduling say an update is needed.
-- Apply:  pnpm exec prisma db execute --file prisma/phase09.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase09.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "AnalyticsSettings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AnalyticsSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "SavedReport" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SavedReport_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "BusinessTarget" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessTarget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BusinessTarget_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "SavedScenario" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedScenario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SavedScenario_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "BusinessAlert" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "advice" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'NUMBER',
    "current" DECIMAL(14,2) NOT NULL,
    "comparison" DECIMAL(14,2),
    "day" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessAlert_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BusinessAlert_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportSchedule" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "hour" INTEGER NOT NULL DEFAULT 8,
    "weekday" INTEGER NOT NULL DEFAULT 1,
    "monthDay" INTEGER NOT NULL DEFAULT 1,
    "sections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "pausedReason" TEXT,
    "nextRunAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSchedule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReportSchedule_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportRun" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "periodFrom" TEXT NOT NULL,
    "periodTo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "results" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "nextTryAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReportRun_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReportRun_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ReportSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportExport" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "report" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "periodFrom" TEXT NOT NULL,
    "periodTo" TEXT NOT NULL,
    "rows" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT,
    "userName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportExport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReportExport_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AnalyticsSettings_restaurantId_key" ON "AnalyticsSettings"("restaurantId");
CREATE INDEX IF NOT EXISTS "SavedReport_restaurantId_updatedAt_idx" ON "SavedReport"("restaurantId", "updatedAt");
CREATE INDEX IF NOT EXISTS "BusinessTarget_restaurantId_endDay_idx" ON "BusinessTarget"("restaurantId", "endDay");
CREATE INDEX IF NOT EXISTS "SavedScenario_restaurantId_kind_updatedAt_idx" ON "SavedScenario"("restaurantId", "kind", "updatedAt");
CREATE INDEX IF NOT EXISTS "BusinessAlert_restaurantId_status_createdAt_idx" ON "BusinessAlert"("restaurantId", "status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "BusinessAlert_restaurantId_dedupeKey_key" ON "BusinessAlert"("restaurantId", "dedupeKey");
CREATE INDEX IF NOT EXISTS "ReportSchedule_restaurantId_createdAt_idx" ON "ReportSchedule"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ReportSchedule_active_nextRunAt_idx" ON "ReportSchedule"("active", "nextRunAt");
CREATE INDEX IF NOT EXISTS "ReportRun_restaurantId_createdAt_idx" ON "ReportRun"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ReportRun_status_nextTryAt_idx" ON "ReportRun"("status", "nextTryAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ReportRun_scheduleId_periodKey_key" ON "ReportRun"("scheduleId", "periodKey");
CREATE INDEX IF NOT EXISTS "ReportExport_restaurantId_createdAt_idx" ON "ReportExport"("restaurantId", "createdAt");

-- Live updates, when prisma/realtime.sql is installed.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY[
    'AnalyticsSettings', 'SavedReport', 'BusinessTarget', 'SavedScenario',
    'BusinessAlert', 'ReportSchedule', 'ReportRun'
  ] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION tableos_notify_change()',
      table_name
    );
  END LOOP;
END;
$$;

-- Goals and simple reports saved by the first version of the analytics page are copied. The old copy is left alone.
DO $$
DECLARE
  home RECORD;
  item JSONB;
BEGIN
  FOR home IN SELECT "id", "alertThresholds"->'analyticsHub' AS hub FROM "Restaurant" WHERE jsonb_typeof("alertThresholds"->'analyticsHub') = 'object' LOOP
    IF jsonb_typeof(home.hub->'targets') = 'array' AND NOT EXISTS (SELECT 1 FROM "BusinessTarget" WHERE "restaurantId" = home."id") THEN
      FOR item IN SELECT * FROM jsonb_array_elements(home.hub->'targets') LOOP
        IF item->>'metric' IN ('NET_SALES', 'ORDER_COUNT', 'AOV', 'FOOD_COST_PERCENT') AND jsonb_typeof(item->'targetValue') = 'number'
           AND item->>'startDate' ~ '^\d{4}-\d{2}-\d{2}$' AND item->>'endDate' ~ '^\d{4}-\d{2}-\d{2}$' AND COALESCE(item->>'id', '') <> '' THEN
          INSERT INTO "BusinessTarget" ("id", "restaurantId", "name", "metric", "value", "startDay", "endDay", "updatedAt")
          VALUES (
            'old-' || md5(home."id" || (item->>'id')), home."id", LEFT(COALESCE(NULLIF(item->>'name', ''), 'Goal'), 80),
            CASE item->>'metric' WHEN 'ORDER_COUNT' THEN 'ORDERS' WHEN 'AOV' THEN 'AVERAGE_ORDER' WHEN 'FOOD_COST_PERCENT' THEN 'FOOD_COST' ELSE 'NET_SALES' END,
            LEAST((item->>'targetValue')::numeric, 999999999999), item->>'startDate', item->>'endDate', CURRENT_TIMESTAMP
          ) ON CONFLICT ("id") DO NOTHING;
        END IF;
      END LOOP;
    END IF;

    IF jsonb_typeof(home.hub->'savedReports') = 'array' AND NOT EXISTS (SELECT 1 FROM "SavedReport" WHERE "restaurantId" = home."id") THEN
      FOR item IN SELECT * FROM jsonb_array_elements(home.hub->'savedReports') LOOP
        IF COALESCE(item->>'id', '') <> '' AND (
             (item->>'metric' IN ('Net Sales', 'Order Count', 'Avg Order Value', 'Discounts') AND item->>'dimension' IN ('Date', 'Order Channel'))
             OR (item->>'metric' = 'Operating Expenses' AND item->>'dimension' = 'Date')) THEN
          INSERT INTO "SavedReport" ("id", "restaurantId", "name", "definition", "shared", "updatedAt")
          VALUES (
            'old-' || md5(home."id" || (item->>'id')), home."id", LEFT(COALESCE(NULLIF(item->>'name', ''), 'Report'), 80),
            jsonb_build_object(
              'dataset', CASE item->>'metric' WHEN 'Operating Expenses' THEN 'finance' ELSE 'sales' END,
              'metrics', jsonb_build_array(CASE item->>'metric' WHEN 'Net Sales' THEN 'net' WHEN 'Order Count' THEN 'orders' WHEN 'Avg Order Value' THEN 'average' WHEN 'Discounts' THEN 'discount' ELSE 'expenses' END),
              'dimension', CASE item->>'dimension' WHEN 'Date' THEN 'day' ELSE 'channel' END,
              'filters', '{}'::jsonb, 'period', jsonb_build_object('key', 'this_month'), 'chart', 'columns'),
            true, CURRENT_TIMESTAMP
          ) ON CONFLICT ("id") DO NOTHING;
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END;
$$;

COMMIT;
