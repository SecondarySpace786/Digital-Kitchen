import "server-only";
import { recordStaffActivitySafe } from "@/lib/activity";
import { parseWorkProfile } from "@/lib/employee";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/rbac";
import {
  calculateEmployeePayroll,
  calculateOvertimeMinutes,
  calculateShiftMinutes,
  DEFAULT_ROLE_BASE_SALARY_PKR,
} from "@/lib/workforce-calc";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";
import { riderPayroll } from "@/services/delivery/payroll.service";

export async function getWorkforceDashboardData(restaurantId: string, { pay = true } = {}) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [restaurant, users, shifts30d, recentLogs, shiftsElsewhere] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, name: true, slug: true, currency: true, timezone: true },
    }),
    prisma.user.findMany({
      where: { restaurantId },
      orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        avatarUrl: true,
        employeeCode: true,
        isActive: true,
        assignedZone: true,
        joinedAt: true,
        lastLoginAt: true,
        workProfile: true,
        assignedStation: { select: { name: true, code: true } },
        customRole: { select: { name: true, color: true } },
        assignedTables: { select: { number: true } },
      },
    }),
    prisma.staffShift.findMany({
      where: { restaurantId, clockInAt: { gte: thirtyDaysAgo } },
      orderBy: { clockInAt: "desc" },
      include: {
        user: { select: { id: true, name: true, role: true, employeeCode: true } },
      },
    }),
    prisma.staffActivityLog.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { user: { select: { name: true, role: true } } },
    }),
    // Somebody is paid by their own branch, also for the hours they worked in another one.
    prisma.staffShift.findMany({
      where: { user: { restaurantId }, restaurantId: { not: restaurantId }, clockInAt: { gte: thirtyDaysAgo } },
      select: { userId: true, clockInAt: true, clockOutAt: true, totalMinutes: true },
    }),
  ]);

  const nowMs = Date.now();
  const activeShiftByUser = new Map<string, string>();
  const presentTodaySet = new Set<string>();
  const totalMinutesByUser = new Map<string, number>();
  const overtimeMinutesByUser = new Map<string, number>();

  for (const s of [...shifts30d, ...shiftsElsewhere]) {
    const mins =
      s.totalMinutes ?? calculateShiftMinutes(s.clockInAt, s.clockOutAt, 0, nowMs);
    totalMinutesByUser.set(s.userId, (totalMinutesByUser.get(s.userId) ?? 0) + mins);
    overtimeMinutesByUser.set(
      s.userId,
      (overtimeMinutesByUser.get(s.userId) ?? 0) + calculateOvertimeMinutes(mins, 480)
    );
  }
  for (const s of shifts30d) {
    if (!s.clockOutAt) activeShiftByUser.set(s.userId, s.clockInAt.toISOString());
    if (s.clockInAt >= startOfDay) presentTodaySet.add(s.userId);
  }

  const riderPay = await riderPayroll(restaurantId, thirtyDaysAgo);
  const employees = users.map((u) => {
    const profile = parseWorkProfile(u.workProfile);
    const clockInAt = activeShiftByUser.get(u.id) ?? null;
    const totalMinutes30d = totalMinutesByUser.get(u.id) ?? 0;
    const overtimeMinutes30d = overtimeMinutesByUser.get(u.id) ?? 0;
    const rider = riderPay.get(u.id);
    const basicSalary = rider ? rider.salary : (DEFAULT_ROLE_BASE_SALARY_PKR[u.role] ?? 40000);
    const payroll = calculateEmployeePayroll({
      basicSalary,
      bonus: rider?.earnings,
      overtimeHours: Number((overtimeMinutes30d / 60).toFixed(2)),
    });

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      roleLabel: u.customRole?.name ?? ROLE_LABELS[u.role] ?? u.role,
      employeeCode: u.employeeCode ?? "—",
      phone: u.phone,
      avatarUrl: u.avatarUrl,
      isActive: u.isActive,
      onShift: Boolean(clockInAt),
      clockInAt,
      presentToday: presentTodaySet.has(u.id),
      assignment:
        u.assignedStation?.name ??
        u.assignedZone ??
        (u.assignedTables.length > 0
          ? `Tables: ${u.assignedTables.map((t) => t.number).join(", ")}`
          : "General"),
      schedule: profile.schedule,
      documents: profile.documents,
      joinedAt: u.joinedAt ? u.joinedAt.toISOString() : null,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      totalMinutes30d,
      overtimeMinutes30d,
      payroll: pay ? payroll : null,
    };
  });

  const activeEmployees = employees.filter((e) => e.isActive);
  const roleMap = new Map<string, number>();
  for (const e of activeEmployees) {
    roleMap.set(e.roleLabel, (roleMap.get(e.roleLabel) ?? 0) + 1);
  }

  const totalOvertimeMinutes = employees.reduce(
    (s, e) => s + e.overtimeMinutes30d,
    0
  );
  const monthlyLabourCost = employees
    .filter((e) => e.isActive && e.role !== "OWNER")
    .reduce((s, e) => s + (e.payroll?.netSalary ?? 0), 0);

  const allDocuments = employees.flatMap((e) =>
    e.documents.map((doc) => ({
      ...doc,
      employeeId: e.id,
      employeeName: e.name,
      employeeCode: e.employeeCode,
      employeeRole: e.roleLabel,
    }))
  );

  return {
    restaurant: restaurant ?? {
      id: restaurantId,
      name: "Restaurant",
      slug: "",
      currency: "PKR",
      timezone: "Asia/Karachi",
    },
    kpis: {
      totalEmployees: activeEmployees.length,
      onShiftNow: activeEmployees.filter((e) => e.onShift).length,
      presentToday: activeEmployees.filter((e) => e.presentToday).length,
      absentToday: Math.max(
        0,
        activeEmployees.length - activeEmployees.filter((e) => e.presentToday).length
      ),
      overtimeHours30d: Number((totalOvertimeMinutes / 60).toFixed(1)),
      monthlyLabourCost: pay ? Math.round(monthlyLabourCost) : null,
      documentsUploaded: allDocuments.length,
      missingCvCount: activeEmployees.filter(
        (e) => e.role !== "OWNER" && !e.documents.some((d) => d.category === "CV_RESUME")
      ).length,
    },
    roleDistribution: Array.from(roleMap.entries())
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count),
    employees,
    shifts: shifts30d.slice(0, 60).map((s) => ({
      id: s.id,
      userId: s.userId,
      userName: s.user.name,
      userRole: ROLE_LABELS[s.user.role] ?? s.user.role,
      employeeCode: s.user.employeeCode ?? "—",
      clockInAt: s.clockInAt.toISOString(),
      clockOutAt: s.clockOutAt ? s.clockOutAt.toISOString() : null,
      durationMinutes:
        s.totalMinutes ?? calculateShiftMinutes(s.clockInAt, s.clockOutAt, 0, nowMs),
      status: s.clockOutAt ? "COMPLETED" : "ON_SHIFT",
    })),
    documents: allDocuments,
    recentLogs: recentLogs.map((l) => ({
      id: l.id,
      action: l.action,
      entityType: l.entityType,
      userName: l.user.name,
      userRole: ROLE_LABELS[l.user.role] ?? l.user.role,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

export async function recordWorkforceLog(params: {
  restaurantId: string;
  userId: string;
  action: string;
  entityType: string;
}) {
  const safeUserId =
    params.userId && params.userId !== PIN_DEV_USER_ID ? params.userId : null;
  if (!safeUserId) return { logged: false };
  await recordStaffActivitySafe(prisma, {
    restaurantId: params.restaurantId,
    userId: safeUserId,
    action: params.action,
    entityType: params.entityType,
  });
  return { logged: true };
}
