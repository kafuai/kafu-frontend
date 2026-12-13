import "server-only";
import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { getAttendanceContext } from "@/src/enterprise/business/attendance/core/attendanceContext";
import { loadUserSchedules, pickFocus, type Candidate } from "@/src/enterprise/business/attendance/core/shiftResolver";
import { evaluateDay, pickEffectiveEvents, runningLateMinutes } from "@/src/enterprise/business/attendance/core/attendanceEvaluator";
import { loadAuthorizedPermissions } from "@/src/enterprise/business/attendance/core/permissionWindows";
import { LeaveManager, toDateKey } from "@/src/enterprise/business/leave";
import { CHECKOUT_GRACE_MINUTES, DEFAULT_TZ, lateAnchor } from "@/src/enterprise/business/attendance/utils/schedule";
import { addDays, dateKeyInTz } from "@/src/enterprise/business/attendance/utils/time";

const MINUTE_MS = 60_000;

export async function GET() {
  try {
    const ctx = await getAttendanceContext(PERMISSIONS.ATTENDANCE_USE);
    if ("error" in ctx) return ctx.error;
    const { supabase, user, organizationId } = ctx;

    const now = Date.now();
    const admin = createSupabaseAdminClient();
    const todayKey = dateKeyInTz(now, DEFAULT_TZ);
    const [holidaysRes, holidayAssignRes, schedules, allLeaves] = await Promise.all([
      admin
        .from("organization_holidays")
        .select("holiday_date,holiday_period_id")
        .eq("organization_id", organizationId)
        .gte("holiday_date", addDays(todayKey, -1))
        .lte("holiday_date", addDays(todayKey, 2)),
      admin
        .from("organization_holiday_assignments")
        .select("holiday_period_id")
        .eq("organization_id", organizationId)
        .eq("user_id", user.id),
      loadUserSchedules(supabase, organizationId, user.id, now),
      new LeaveManager(supabase).list(organizationId, user.id),
    ]);

    if (holidaysRes.error) throw new Error(holidaysRes.error.message);
    if (holidayAssignRes.error) throw new Error(holidayAssignRes.error.message);

    const holidays = (holidaysRes.data ?? []) as { holiday_date: string; holiday_period_id: string | null }[];
    const allowedPeriods = new Set(
      (holidayAssignRes.data ?? []).map((a) => a.holiday_period_id as string),
    );
    const todayIsHoliday = holidays.some((h) => h.holiday_date === todayKey);

    const { hasAssignment, candidates } = schedules;
    if (!hasAssignment) {
      return NextResponse.json({
        userId: user.id,
        blockedReason: todayIsHoliday ? "official_holiday" : "no_assignment",
        current: null, next: null, recent: null,
        isOfficialHoliday: todayIsHoliday,
      });
    }

    const { current, next, recent } = pickFocus(candidates, now);
    const leaves = allLeaves.filter((l) => l.status === "approved");

    const picked = [current, next, recent].filter((c): c is Candidate => c !== null);
    let allEvents: any[] = [];
    if (picked.length > 0) {
      const fromMs = Math.min(...picked.map((c) => c.schedule.start - c.schedule.earlyCheckinMinutes * MINUTE_MS));
      const toMs = Math.max(...picked.map((c) => c.schedule.end + 6 * 3_600_000));
      const { data, error } = await supabase
        .from("attendance_events")
        .select("event_type,source,occurred_at,created_at")
        .eq("organization_id", organizationId).eq("user_id", user.id)
        .gte("occurred_at", new Date(fromMs).toISOString())
        .lte("occurred_at", new Date(toMs).toISOString());
      if (error) throw new Error(error.message);
      allEvents = data ?? [];
    }

    const build = async (c: Candidate | null) => {
      if (!c) return null;
      const s = c.schedule;
      const lo = s.start - s.earlyCheckinMinutes * MINUTE_MS;
      const hi = s.end + 6 * 3_600_000;
      const evs = allEvents.filter((e) => {
        const t = Date.parse(e.occurred_at);
        return t >= lo && t <= hi;
      });

      const { checkIn, checkOut } = pickEffectiveEvents(evs as any, s);
      const onLeave = leaves.some(
        (l) => toDateKey(l.startDate) <= s.workDate && toDateKey(l.endDate) >= s.workDate,
      );

      const holidayRows = holidays.filter((h) => h.holiday_date === s.workDate);
      const isOfficialHoliday = holidayRows.length > 0;
      let holidayWorkAllowed = false;
      if (isOfficialHoliday) {
        const periodIds = holidayRows.map((h) => h.holiday_period_id);
        if (periodIds.every(Boolean)) {
          holidayWorkAllowed = periodIds.some((id) => allowedPeriods.has(id as string));
        }
      }

      const authorized = (
        await loadAuthorizedPermissions(admin, organizationId, [user.id], s.workDate, s.workDate)
      ).get(`${user.id}|${s.workDate}`);

      const live = evaluateDay({
        schedule: s, checkIn, checkOut, now,
        onApprovedLeave: onLeave,
        isHoliday: isOfficialHoliday && !holidayWorkAllowed,
        hasPendingCorrection: false,
        absenceConfirmed: false,
        authorized,
      });

      if (live.status === "scheduled" && checkIn === null &&
        now > lateAnchor(s) + s.graceMinutes * MINUTE_MS && now <= s.end) {
        live.status = "late";
        live.lateMinutes = Math.floor((now - lateAnchor(s)) / MINUTE_MS);
      }

      return {
        shiftName: c.shift.name,
        workDate: s.workDate,
        start: new Date(s.start).toISOString(),
        end: new Date(s.end).toISOString(),
        flexible: s.flexLatestStart !== null,
        flexLatestStart: s.flexLatestStart ? new Date(s.flexLatestStart).toISOString() : null,
        requiredMinutes: s.requiredMinutes,
        expectedEnd: new Date(
          s.flexLatestStart !== null && s.requiredMinutes && checkIn
            ? checkIn + s.requiredMinutes * 60_000
            : s.end,
        ).toISOString(),
        graceMinutes: s.graceMinutes,
        timezone: s.timezone,
        workDays: c.shift.work_days,
        location: c.location
          ? { name: c.location.name, geofenceRequired: c.location.geofence_required, remoteAllowed: c.location.remote_allowed }
          : null,
        locationActive: c.location ? c.location.is_active : true,
        checkIn: checkIn ? new Date(checkIn).toISOString() : null,
        checkOut: checkOut ? new Date(checkOut).toISOString() : null,
        onLeave,
        deviceOnly: Boolean(c.shift.device_id),
        isOfficialHoliday,
        holidayWorkAllowed,
        live,
      };
    };

    const [curView, nextView, recentView] = await Promise.all([
      build(current),
      build(next),
      build(recent),
    ]);

    let blockedReason: string | null = null;
    if (!curView) blockedReason = todayIsHoliday ? "official_holiday" : "no_active_shift";
    else if (curView.isOfficialHoliday && !curView.holidayWorkAllowed) blockedReason = "official_holiday";
    else if (curView.onLeave) blockedReason = "on_leave";
    else if (curView.deviceOnly) blockedReason = "device_only";
    else if (!curView.locationActive) blockedReason = "location_inactive";

    const GRACE_MS = CHECKOUT_GRACE_MINUTES * 60_000;
    let checkoutTarget: "current" | "recent" | null = null;
    let checkoutDeadline: string | null = null;

    if (curView && !blockedReason && curView.checkIn && !curView.checkOut) {
      checkoutTarget = "current";
    } else if (
      recent && recentView && !recentView.deviceOnly &&
      recentView.checkIn && !recentView.checkOut &&
      now <= recent.schedule.end + GRACE_MS
    ) {
      checkoutTarget = "recent";
      checkoutDeadline = new Date(recent.schedule.end + GRACE_MS).toISOString();
    }

    return NextResponse.json({
      userId: user.id,
      blockedReason,
      isOfficialHoliday: todayIsHoliday,
      current: curView,
      next: nextView,
      recent: recentView,
      canCheckIn: Boolean(curView && !blockedReason && !curView.checkIn),
      canCheckOut: checkoutTarget !== null,
      checkoutTarget,
      checkoutDeadline,
    });
  } catch (error) {
    console.error("Attendance today failed:", error);
    return NextResponse.json({ error: "Unable to load attendance." }, { status: 500 });
  }
}