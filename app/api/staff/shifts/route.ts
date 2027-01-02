import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { mayEnter } from "@/services/organization/access.service";
import { requireTenantApiSession } from "@/lib/tenant";
import { assertShiftMayEnd, shiftEnded, shiftStarted } from "@/services/delivery/rider-status.service";

const shiftActionSchema = z.object({
  action: z.enum(["CLOCK_IN", "CLOCK_OUT"]),
  notes: z.string().trim().max(200).optional(),
});

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession();

    if (!session.restaurantId) {
      return NextResponse.json({
        activeShift: null,
        myShifts: [],
        teamShifts: [],
        myTotalMinutesToday: 0,
        myTotalMinutesWeek: 0,
        previewMode: true,
      });
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sevenDaysAgo = new Date(startOfDay);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [activeShift, myShifts, teamShifts] = await Promise.all([
      prisma.staffShift.findFirst({
        where: {
          restaurantId: session.restaurantId,
          userId: session.userId,
          clockOutAt: null,
        },
        orderBy: { clockInAt: "desc" },
      }),
      prisma.staffShift.findMany({
        where: {
          restaurantId: session.restaurantId,
          userId: session.userId,
        },
        orderBy: { clockInAt: "desc" },
        take: 20,
      }),
      prisma.staffShift.findMany({
        where: {
          restaurantId: session.restaurantId,
          ...(can(session, "attendance.view_all") ? {} : { userId: session.userId }),
        },
        orderBy: { clockInAt: "desc" },
        take: 50,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              role: true,
            },
          },
        },
      }),
    ]);

    const nowMs = Date.now();
    const calcElapsed = (clockInAt: Date, clockOutAt: Date | null, totalMinutes: number | null) => {
      if (totalMinutes !== null && totalMinutes !== undefined) return totalMinutes;
      const endMs = clockOutAt ? clockOutAt.getTime() : nowMs;
      return Math.max(0, Math.round((endMs - clockInAt.getTime()) / 60000));
    };

    const myTotalMinutesToday = myShifts
      .filter((s) => s.clockInAt >= startOfDay)
      .reduce((sum, s) => sum + calcElapsed(s.clockInAt, s.clockOutAt, s.totalMinutes), 0);

    const myTotalMinutesWeek = myShifts
      .filter((s) => s.clockInAt >= sevenDaysAgo)
      .reduce((sum, s) => sum + calcElapsed(s.clockInAt, s.clockOutAt, s.totalMinutes), 0);

    return NextResponse.json({
      activeShift: activeShift
        ? {
            id: activeShift.id,
            clockInAt: activeShift.clockInAt.toISOString(),
            clockOutAt: null,
            totalMinutes: null,
          }
        : null,
      myShifts: myShifts.map((s) => ({
        id: s.id,
        clockInAt: s.clockInAt.toISOString(),
        clockOutAt: s.clockOutAt ? s.clockOutAt.toISOString() : null,
        totalMinutes: calcElapsed(s.clockInAt, s.clockOutAt, s.totalMinutes),
        notes: s.notes,
      })),
      teamShifts: teamShifts.map((s) => ({
        id: s.id,
        userId: s.user.id,
        userName: s.user.name,
        userRole: s.user.role,
        clockInAt: s.clockInAt.toISOString(),
        clockOutAt: s.clockOutAt ? s.clockOutAt.toISOString() : null,
        totalMinutes: calcElapsed(s.clockInAt, s.clockOutAt, s.totalMinutes),
        notes: s.notes,
      })),
      myTotalMinutesToday,
      myTotalMinutesWeek,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession();
    if (!session.restaurantId) {
      throw new AppError("Connect PostgreSQL to clock in/out on a live staff account.", 400, "VALIDATION_ERROR");
    }

    const userExists = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, restaurantId: true },
    });
    if (!userExists || !(await mayEnter(userExists, session.restaurantId))) {
      throw new AppError(
        "Shift clock-in requires a registered staff account (not PIN preview mode).",
        400,
        "VALIDATION_ERROR"
      );
    }

    const body = await request.json();
    const { action, notes } = shiftActionSchema.parse(body);

    const openShift = await prisma.staffShift.findFirst({
      where: {
        restaurantId: session.restaurantId,
        userId: session.userId,
        clockOutAt: null,
      },
      orderBy: { clockInAt: "desc" },
    });

    if (action === "CLOCK_IN") {
      const elsewhere = openShift ? null : await prisma.staffShift.findFirst({ where: { userId: session.userId, clockOutAt: null, restaurantId: { not: session.restaurantId } }, select: { restaurant: { select: { name: true } } } });
      if (elsewhere) throw new AppError(`You are still clocked in at ${elsewhere.restaurant.name}. Clock out there first.`, 409, "CLOCKED_IN_ELSEWHERE");
      if (openShift) {
        return NextResponse.json({
          shift: {
            id: openShift.id,
            clockInAt: openShift.clockInAt.toISOString(),
            clockOutAt: null,
            totalMinutes: null,
          },
          alreadyClockedIn: true,
        });
      }

      const { created, again } = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${session.userId} FOR UPDATE`;
        const open = await tx.staffShift.findFirst({ where: { userId: session.userId, clockOutAt: null } });
        if (open) return { created: open, again: true };
        const shift = await tx.staffShift.create({
          data: {
            restaurantId: session.restaurantId!,
            userId: session.userId,
            notes: notes || null,
          },
        });

        await recordStaffActivitySafe(tx, {
          restaurantId: session.restaurantId!,
          userId: session.userId,
          action: "Clocked in for shift",
          entityType: "StaffShift",
          entityId: shift.id,
        });

        return { created: shift, again: false };
      });

      if (!again) await shiftStarted(session.userId);
      return NextResponse.json({
        shift: {
          id: created.id,
          clockInAt: created.clockInAt.toISOString(),
          clockOutAt: null,
          totalMinutes: null,
        },
        ...(again ? { alreadyClockedIn: true } : {}),
      });
    }

    // CLOCK_OUT
    if (!openShift) {
      throw new AppError("You are not currently clocked in.", 400, "VALIDATION_ERROR");
    }

    await assertShiftMayEnd(session.userId);
    const now = new Date();
    const totalMinutes = Math.max(
      1,
      Math.round((now.getTime() - openShift.clockInAt.getTime()) / 60000)
    );

    const updated = await prisma.$transaction(async (tx) => {
      const shift = await tx.staffShift.update({
        where: { id: openShift.id, clockOutAt: null },
        data: {
          clockOutAt: now,
          totalMinutes,
          ...(notes ? { notes } : {}),
        },
      });

      await recordStaffActivitySafe(tx, {
        restaurantId: session.restaurantId!,
        userId: session.userId,
        action: `Clocked out (${totalMinutes} mins)`,
        entityType: "StaffShift",
        entityId: shift.id,
      });

      return shift;
    });

    await shiftEnded(session.userId);
    return NextResponse.json({
      shift: {
        id: updated.id,
        clockInAt: updated.clockInAt.toISOString(),
        clockOutAt: updated.clockOutAt?.toISOString() ?? null,
        totalMinutes: updated.totalMinutes,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
