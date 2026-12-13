import "server-only";
import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getAttendanceContext, isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";

const hhmm = (v: unknown) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const int = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function parse(body: any, partial: boolean): { error: string } | { out: Record<string, any> } {
  const out: Record<string, any> = {};
  if (!partial || "name" in body) {
    const n = typeof body.name === "string" ? body.name.trim() : "";
    if (!n || n.length > 120) return { error: "Invalid name." };
    out.name = n;
  }
  if (!partial || "startTime" in body) {
    if (!hhmm(body.startTime)) return { error: "Invalid start time." };
    out.start_time = `${body.startTime}:00`;
  }
  if (!partial || "endTime" in body) {
    if (!hhmm(body.endTime)) return { error: "Invalid end time." };
    out.end_time = `${body.endTime}:00`;
  }
  if (!partial || "workDays" in body) {
    const d = body.workDays;
    if (!Array.isArray(d) || d.length < 1 || d.length > 7 || !d.every((x) => int(x, 0, 6)) || new Set(d).size !== d.length) {
      return { error: "Invalid work days." };
    }
    out.work_days = [...d].sort();
  }
  const nums: [string, string, number, number, number][] = [
    ["graceMinutes", "grace_minutes", 0, 240, 0],
    ["breakMinutes", "break_minutes", 0, 480, 0],
    ["earlyCheckinMinutes", "early_checkin_minutes", 0, 600, 120],
  ];
  for (const [k, col, min, max, def] of nums) {
    if (!partial || k in body) {
      const v = body[k] ?? def;
      if (!int(v, min, max)) return { error: `Invalid ${k}.` };
      out[col] = v;
    }
  }
  if ("locationId" in body) {
    if (body.locationId !== null && !isUuid(body.locationId)) return { error: "Invalid location." };
    out.location_id = body.locationId;
  }

  if ("deviceId" in body) {
    if (body.deviceId !== null && !isUuid(body.deviceId)) return { error: "Invalid device." };
    out.device_id = body.deviceId;
  }

  if (!partial || "isFlexible" in body) out.is_flexible = body.isFlexible === true;
  if ("flexLatestStart" in body) {
    if (body.flexLatestStart !== null && !hhmm(body.flexLatestStart)) return { error: "Invalid latest start time." };
    out.flex_latest_start = body.flexLatestStart ? `${body.flexLatestStart}:00` : null;
  }
  if ("requiredMinutes" in body) {
    if (body.requiredMinutes !== null && !int(body.requiredMinutes, 30, 960)) return { error: "Invalid required hours." };
    out.required_minutes = body.requiredMinutes;
  }

  if ("isActive" in body) out.is_active = body.isActive === true;
  return { out };
}

/** يحسب end_time للمرنة ويصفّر الحقول عند الوردية العادية. يرجع رسالة خطأ أو null */
function normalizeFlex(o: Record<string, any>): string | null {
  if (o.is_flexible !== true) {
    o.flex_latest_start = null;
    o.required_minutes = null;
    return null;
  }
  if (!o.flex_latest_start || !o.required_minutes) {
    return "A flexible shift needs a latest start time and required hours.";
  }
  if (o.flex_latest_start < o.start_time) {
    return "Latest start time cannot be before the earliest start time.";
  }
  const [h, m] = (o.flex_latest_start as string).split(":").map(Number);
  const endMin = h * 60 + m + o.required_minutes;
  o.end_time = `${String(Math.floor(endMin / 60) % 24).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}:00`;
  o.crosses_midnight = endMin >= 1440;
  o.break_minutes = 0;
  return null;
}

async function checkDevice(organizationId: string, deviceId: string) {
  const { data, error } = await createSupabaseAdminClient().from("attendance_devices")
    .select("id,is_active").eq("id", deviceId).eq("organization_id", organizationId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return NextResponse.json({ error: "Device not found." }, { status: 400 });
  if (!data.is_active) return NextResponse.json({ error: "This device is disabled. Enable it before using it in a shift." }, { status: 409 });
  return null;
}

export async function GET() {
  try {
    const ctx = await getAttendanceContext(PERMISSIONS.ATTENDANCE_USE);
    if ("error" in ctx) return ctx.error;
    const { data, error } = await ctx.supabase.from("shifts").select("*")
      .eq("organization_id", ctx.organizationId).order("name");
    if (error) throw new Error(error.message);
    return NextResponse.json({ data });
  } catch (e) {
    console.error("Shifts load failed:", e);
    return NextResponse.json({ error: "Unable to load shifts." }, { status: 500 });
  }
}

const dbErr = (e: { code?: string }) =>
  e.code === "23505" ? NextResponse.json({ error: "A shift with this name already exists." }, { status: 409 })
  : e.code === "23503" ? NextResponse.json({ error: "Invalid work location." }, { status: 400 })
  : e.code === "23514" ? NextResponse.json({ error: "Invalid shift settings." }, { status: 400 })
  : null;

export async function POST(request: Request) {
  try {
    const ctx = await getAttendanceContext(PERMISSIONS.ATTENDANCE_MANAGE);
    if ("error" in ctx) return ctx.error;
    const body = await request.json().catch(() => ({}));
    const parsed = parse(body, false);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const o = parsed.out;

    const flexErr = normalizeFlex(o);
    if (flexErr) return NextResponse.json({ error: flexErr }, { status: 400 });

    if (o.location_id && o.device_id) {
      return NextResponse.json({ error: "A shift can use a work location or a fingerprint device, not both." }, { status: 400 });
    }
    if (o.device_id) {
      const bad = await checkDevice(ctx.organizationId, o.device_id);
      if (bad) return bad;
    }

    const { data, error } = await ctx.supabase.from("shifts")
      .insert({
        ...o,
        location_id: o.location_id ?? null,
        device_id: o.device_id ?? null,
        crosses_midnight: o.crosses_midnight ?? o.end_time < o.start_time,
        organization_id: ctx.organizationId,
        created_by: ctx.user.id,
      })
      .select("*").single();
    if (error) return dbErr(error) ?? Promise.reject(new Error(error.message));
    return NextResponse.json({ data }, { status: 201 });
  } catch (e) {
    console.error("Shift create failed:", e);
    return NextResponse.json({ error: "Unable to create shift." }, { status: 500 });
  }
}

/** PATCH { id, ... }  — الأوقات وأيام العمل والسماح لا تتغير بعد وجود سجلات */
export async function PATCH(request: Request) {
  try {
    const ctx = await getAttendanceContext(PERMISSIONS.ATTENDANCE_MANAGE);
    if ("error" in ctx) return ctx.error;
    const body = await request.json().catch(() => ({}));
    if (!isUuid(body.id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const parsed = parse(body, true);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const o = parsed.out;
    if (Object.keys(o).length === 0) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

    if (o.device_id && !("location_id" in o)) o.location_id = null;
    if (o.location_id && !("device_id" in o)) o.device_id = null;
    if (o.location_id && o.device_id) {
      return NextResponse.json({ error: "A shift can use a work location or a fingerprint device, not both." }, { status: 400 });
    }
    if (o.device_id) {
      const bad = await checkDevice(ctx.organizationId, o.device_id);
      if (bad) return bad;
    }

    const scheduleKeys = ["start_time","end_time","work_days","grace_minutes","break_minutes",
    "early_checkin_minutes","location_id","device_id","is_flexible","flex_latest_start","required_minutes"];
    if (scheduleKeys.some((k) => k in o)) {
      const [days, events] = await Promise.all([
        ctx.supabase.from("attendance_days").select("id", { count: "exact", head: true })
          .eq("organization_id", ctx.organizationId).eq("shift_id", body.id),
        ctx.supabase.from("attendance_events").select("id", { count: "exact", head: true })
          .eq("organization_id", ctx.organizationId).eq("shift_id", body.id),
      ]);
      if ((days.count ?? 0) + (events.count ?? 0) > 0) {
        return NextResponse.json(
          { error: "This shift already has attendance history. Create a new shift and assign it from a future date." },
          { status: 409 },
        );
      }
      if ("start_time" in o || "end_time" in o) {
        const { data: cur } = await ctx.supabase.from("shifts").select("start_time,end_time")
          .eq("id", body.id).eq("organization_id", ctx.organizationId).maybeSingle();
        if (!cur) return NextResponse.json({ error: "Not found." }, { status: 404 });
        const s = (o.start_time ?? cur.start_time) as string;
        const e = (o.end_time ?? cur.end_time) as string;
        o.crosses_midnight = e < s;
      }
    }

    if (["is_flexible", "flex_latest_start", "required_minutes", "start_time"].some((k) => k in o)) {
    const { data: cur } = await ctx.supabase.from("shifts")
      .select("start_time,end_time,is_flexible,flex_latest_start,required_minutes,break_minutes")
      .eq("id", body.id).eq("organization_id", ctx.organizationId).maybeSingle();
    if (!cur) return NextResponse.json({ error: "Not found." }, { status: 404 });

    const merged: Record<string, any> = { ...cur, ...o };
    const err = normalizeFlex(merged);
    if (err) return NextResponse.json({ error: err }, { status: 400 });

    o.flex_latest_start = merged.flex_latest_start;
    o.required_minutes = merged.required_minutes;
    if (merged.is_flexible) {
      o.end_time = merged.end_time;
      o.crosses_midnight = merged.crosses_midnight;
      o.break_minutes = 0;
    }
  }

    const { data, error } = await ctx.supabase.from("shifts")
      .update({ ...o, updated_at: new Date().toISOString() })
      .eq("id", body.id).eq("organization_id", ctx.organizationId)
      .select("*").maybeSingle();
    if (error) return dbErr(error) ?? Promise.reject(new Error(error.message));
    if (!data) return NextResponse.json({ error: "Not found." }, { status: 404 });
    return NextResponse.json({ data });
  } catch (e) {
    console.error("Shift update failed:", e);
    return NextResponse.json({ error: "Unable to update shift." }, { status: 500 });
  }
}