-- Sidebar favourites. Adds one table; changes and reads no existing data.
-- Until it is applied, favourites are kept in each browser instead.
-- Apply:  pnpm exec prisma db execute --file prisma/navigation_favourites.sql --schema prisma/schema.prisma
-- Undo:   prisma/navigation_favourites.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "NavigationPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "favourites" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NavigationPreference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NavigationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NavigationPreference_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "NavigationPreference_userId_restaurantId_key" ON "NavigationPreference"("userId", "restaurantId");
CREATE INDEX IF NOT EXISTS "NavigationPreference_restaurantId_idx" ON "NavigationPreference"("restaurantId");

-- Sends changes to the person's other devices when prisma/realtime.sql is installed.
DO $$
BEGIN
  IF to_regproc('tableos_notify_change') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON "NavigationPreference"
      FOR EACH ROW EXECUTE FUNCTION tableos_notify_change();
  END IF;
END;
$$;

COMMIT;
