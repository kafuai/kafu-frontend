import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ApplicationStatus, StoredAssessment } from "../types/recruitmentTypes";
import {
  SCORE_BANDS,
  canMove,
  isApplicationStatus,
  isScoreBand,
} from "../utils/applicationStatus";
import { createCvSignedUrl } from "../utils/cvStorage";
import { JobManagerError } from "./jobManager";

const LIST_COLUMNS =
  "id,job_id,full_name,email,phone,status,match_score,ai_status,prescreen_score,submitted_at,cv_file_name";

const DETAIL_COLUMNS = `${LIST_COLUMNS},linkedin_url,screening_answers,cv_size_bytes,cv_text,ai_error,ai_attempts,ai_assessment`;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ApplicationListItem {
  id: string;
  job_id: string;
  jobTitle: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: ApplicationStatus;
  match_score: number | null;
  ai_status: string;
  prescreen_score: number | null;
  submitted_at: string;
  cv_file_name: string;
}

export interface ListFilters {
  jobId?: string;
  status?: string;
  band?: string;
  from?: string;
  to?: string;
  search?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Keep only characters that are safe inside a PostgREST filter value, then escape LIKE wildcards. */
function cleanSearch(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s@._-]/gu, "")
    .trim()
    .slice(0, 80)
    .replace(/[\\%_]/g, "\\$&");
}

/**
 * Applications (= applicants). EVERY query is scoped by the organizationId taken from the
 * authenticated workspace, never from the request.
 */
export class ApplicationManager {
  constructor(private readonly admin: SupabaseClient) {}

  async list(organizationId: string, f: ListFilters) {
    const limit = clamp(Math.trunc(f.limit ?? 25), 1, 500);
    const offset = Math.max(0, Math.trunc(f.offset ?? 0));

    let query = this.admin
      .from("recruitment_applications")
      .select(LIST_COLUMNS, { count: "exact" })
      .eq("organization_id", organizationId);

    if (f.jobId) query = query.eq("job_id", f.jobId);
    if (isApplicationStatus(f.status)) query = query.eq("status", f.status);

    if (isScoreBand(f.band)) {
      const band = SCORE_BANDS[f.band];
      if (f.band === "none") query = query.is("match_score", null);
      else {
        if (band.min !== null) query = query.gte("match_score", band.min);
        if (band.max !== null) query = query.lt("match_score", band.max);
      }
    }

    if (f.from && DATE_RE.test(f.from)) query = query.gte("submitted_at", `${f.from}T00:00:00+03:00`);
    if (f.to && DATE_RE.test(f.to)) query = query.lte("submitted_at", `${f.to}T23:59:59.999+03:00`);

    const search = cleanSearch(f.search ?? "");
    if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);

    query =
      f.sort === "score"
        ? query.order("match_score", { ascending: false, nullsFirst: false }).order("submitted_at", { ascending: false })
        : query.order("submitted_at", { ascending: false });

    const { data, count, error } = await query.range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as unknown as Omit<ApplicationListItem, "jobTitle">[];
    const titles = await this.jobTitles(organizationId, [...new Set(rows.map((r) => r.job_id))]);

    return {
      total: count ?? 0,
      items: rows.map((r) => ({
        ...r,
        match_score: r.match_score === null ? null : Number(r.match_score),
        jobTitle: titles.get(r.job_id) ?? "—",
      })) as ApplicationListItem[],
    };
  }

  async get(organizationId: string, id: string) {
    const { data, error } = await this.admin
      .from("recruitment_applications")
      .select(DETAIL_COLUMNS)
      .eq("id", id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("not_found", "Application not found.");

    const row = data as unknown as Record<string, unknown> & {
      job_id: string;
      cv_text: string | null;
      ai_assessment: StoredAssessment | null;
      match_score: number | string | null;
    };

    const [{ data: job }, { data: events }] = await Promise.all([
      this.admin
        .from("recruitment_jobs")
        .select("id,title,language")
        .eq("id", row.job_id)
        .eq("organization_id", organizationId)
        .maybeSingle(),
      this.admin
        .from("recruitment_application_events")
        .select("id,event_type,from_status,to_status,actor_id,data,created_at")
        .eq("application_id", id)
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    const actorIds = [...new Set((events ?? []).map((e) => e.actor_id as string | null).filter((v): v is string => !!v))];
    const names = await this.names(actorIds);

    const { cv_text: cvText, ai_assessment: assessment, ...rest } = row;
    return {
      ...rest,
      match_score: row.match_score === null ? null : Number(row.match_score),
      job: job ?? null,
      cvTextPreview: cvText ? cvText.slice(0, 4000) : null,
      assessment: assessment ?? null,
      events: (events ?? []).map((e) => ({
        ...e,
        actorName: e.actor_id ? (names.get(e.actor_id as string) ?? null) : null,
      })),
    };
  }

  async changeStatus(organizationId: string, actorId: string, id: string, to: unknown) {
    if (!isApplicationStatus(to)) throw new JobManagerError("invalid", "Invalid status.");

    const { data: current, error } = await this.admin
      .from("recruitment_applications")
      .select("id,company_id,status")
      .eq("id", id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!current) throw new JobManagerError("not_found", "Application not found.");

    const from = current.status as ApplicationStatus;
    if (!canMove(from, to)) {
      throw new JobManagerError("conflict", `An application cannot move from "${from}" to "${to}".`);
    }

    const { data: updated, error: updateError } = await this.admin
      .from("recruitment_applications")
      .update({ status: to, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("organization_id", organizationId)
      .eq("status", from) // optimistic: fails if someone else moved it meanwhile
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updated) throw new JobManagerError("conflict", "The application was changed by someone else. Refresh and try again.");

    await this.logEvent(organizationId, current.company_id as string, id, actorId, "status_changed", from, to);
    return { id, status: to };
  }

  /** Signed link (60 s). The storage path comes from the row, which is verified to belong to the organization. */
  async cvLink(organizationId: string, actorId: string, id: string) {
    const { data, error } = await this.admin
      .from("recruitment_applications")
      .select("company_id,cv_path,cv_file_name")
      .eq("id", id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("not_found", "Application not found.");

    const url = await createCvSignedUrl(data.cv_path as string, data.cv_file_name as string);
    await this.logEvent(organizationId, data.company_id as string, id, actorId, "cv_downloaded");
    return { url };
  }

  async logEvent(
    organizationId: string,
    companyId: string,
    applicationId: string,
    actorId: string | null,
    eventType: string,
    fromStatus?: string,
    toStatus?: string,
    data: Record<string, unknown> = {},
  ) {
    const { error } = await this.admin.from("recruitment_application_events").insert({
      organization_id: organizationId,
      company_id: companyId,
      application_id: applicationId,
      actor_id: actorId,
      event_type: eventType,
      from_status: fromStatus ?? null,
      to_status: toStatus ?? null,
      data,
    });
    if (error) console.error("Recruitment event log failed:", error.code);
  }

  /* -------------------------------- notes -------------------------------- */

  async listNotes(organizationId: string, applicationId: string, viewer: { userId: string; canManage: boolean }) {
    await this.assertApplication(organizationId, applicationId);

    const { data, error } = await this.admin
      .from("recruitment_application_notes")
      .select("id,author_id,body,created_at,updated_at")
      .eq("application_id", applicationId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const rows = data ?? [];
    const names = await this.names([...new Set(rows.map((n) => n.author_id as string))]);
    return rows.map((n) => ({
      id: n.id as string,
      body: n.body as string,
      authorName: names.get(n.author_id as string) ?? null,
      created_at: n.created_at as string,
      updated_at: n.updated_at as string,
      canEdit: n.author_id === viewer.userId,
      canDelete: n.author_id === viewer.userId || viewer.canManage,
    }));
  }

  async addNote(organizationId: string, applicationId: string, authorId: string, body: unknown) {
    const text = this.noteText(body);
    const app = await this.assertApplication(organizationId, applicationId);

    const { data, error } = await this.admin
      .from("recruitment_application_notes")
      .insert({
        organization_id: organizationId,
        company_id: app.company_id,
        application_id: applicationId,
        author_id: authorId,
        body: text,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: data.id as string };
  }

  async updateNote(organizationId: string, applicationId: string, noteId: string, userId: string, body: unknown) {
    const text = this.noteText(body);
    const note = await this.findNote(organizationId, applicationId, noteId);
    if (note.author_id !== userId) throw new JobManagerError("forbidden", "You can only edit your own notes.");

    const { error } = await this.admin
      .from("recruitment_application_notes")
      .update({ body: text, updated_at: new Date().toISOString() })
      .eq("id", noteId)
      .eq("organization_id", organizationId);
    if (error) throw new Error(error.message);
  }

  async deleteNote(organizationId: string, applicationId: string, noteId: string, userId: string, canManage: boolean) {
    const note = await this.findNote(organizationId, applicationId, noteId);
    if (note.author_id !== userId && !canManage) {
      throw new JobManagerError("forbidden", "You can only delete your own notes.");
    }
    const { error } = await this.admin
      .from("recruitment_application_notes")
      .delete()
      .eq("id", noteId)
      .eq("organization_id", organizationId);
    if (error) throw new Error(error.message);
  }

  /* ------------------------------- helpers ------------------------------- */

  private noteText(body: unknown): string {
    const text = typeof body === "string" ? body.trim() : "";
    if (!text || text.length > 4000) {
      throw new JobManagerError("invalid", "A note is required (max 4000 characters).");
    }
    return text;
  }

  private async assertApplication(organizationId: string, applicationId: string) {
    const { data, error } = await this.admin
      .from("recruitment_applications")
      .select("id,company_id")
      .eq("id", applicationId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("not_found", "Application not found.");
    return data as { id: string; company_id: string };
  }

  private async findNote(organizationId: string, applicationId: string, noteId: string) {
    const { data, error } = await this.admin
      .from("recruitment_application_notes")
      .select("id,author_id")
      .eq("id", noteId)
      .eq("application_id", applicationId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("not_found", "Note not found.");
    return data as { id: string; author_id: string };
  }

  private async jobTitles(organizationId: string, ids: string[]) {
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const { data } = await this.admin
      .from("recruitment_jobs")
      .select("id,title")
      .eq("organization_id", organizationId)
      .in("id", ids);
    for (const row of data ?? []) map.set(row.id as string, row.title as string);
    return map;
  }

  private async names(userIds: string[]) {
    const map = new Map<string, string>();
    if (userIds.length === 0) return map;
    const { data } = await this.admin.from("profiles").select("id,full_name,email").in("id", userIds);
    for (const p of data ?? []) {
      map.set(p.id as string, ((p.full_name as string | null)?.trim() || (p.email as string | null) || "") as string);
    }
    return map;
  }
}