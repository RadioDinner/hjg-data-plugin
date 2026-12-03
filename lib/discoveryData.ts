// Discovery-call data access shared by the BROWSER (src/db.ts, the Metrics card)
// and the SERVER (the emailed report: api/send-report, api/report-inbound). Every
// function takes the Supabase client to read with, so both sides run the same
// queries and the emailed numbers can't drift from the card's.
//
// Reads only. Pure math lives in lib/conversion.ts and lib/discoveryReport.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { CONVERSION_OFFERING_IDS } from "./config.js";
import {
  resolveDiscoveryOutcome,
  type DiscoveryOutcomeValue,
  type ResolvedOutcome,
} from "./conversion.js";

export interface DiscoveryApptRow {
  id: number;
  category: "discoveryPhone" | "discoveryZoom";
  name: string;
  // The date the call is COUNTED by: signup/booking date (date_added), falling
  // back to the scheduled date when date_added isn't populated.
  date: string | null;
  client_id: number | null;
  coach_id: number | null;
}

const CHUNK = 200;

// Active discovery appointments counted within [from, to] (inclusive, YYYY-MM-DD).
export async function pageDiscoveryAppointments(
  client: SupabaseClient,
  from: string,
  to: string,
): Promise<DiscoveryApptRow[]> {
  const pageSize = 1000;
  const out: DiscoveryApptRow[] = [];
  for (let f = 0; ; f += pageSize) {
    const { data, error } = await client
      .from("ca_appointments")
      .select("id,category,name,client_id,coach_id,start_date,date_added")
      .in("category", ["discoveryPhone", "discoveryZoom"])
      .eq("status", "A")
      .or(
        `and(date_added.gte.${from},date_added.lte.${to}),and(date_added.is.null,start_date.gte.${from},start_date.lte.${to})`,
      )
      .order("id", { ascending: true })
      .range(f, f + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as Record<string, unknown>[];
    for (const r of batch) {
      out.push({
        id: r.id as number,
        category: r.category as DiscoveryApptRow["category"],
        name: r.name as string,
        date: (r.date_added as string | null) ?? (r.start_date as string | null) ?? null,
        client_id: (r.client_id as number | null) ?? null,
        coach_id: (r.coach_id as number | null) ?? null,
      });
    }
    if (batch.length < pageSize) break;
  }
  return out;
}

// Staff-recorded outcomes for the given appointment ids, keyed by appointment id.
export async function loadManualOutcomes(
  client: SupabaseClient,
  apptIds: number[],
): Promise<Map<number, DiscoveryOutcomeValue>> {
  const out = new Map<number, DiscoveryOutcomeValue>();
  for (let i = 0; i < apptIds.length; i += CHUNK) {
    const slice = apptIds.slice(i, i + CHUNK);
    if (!slice.length) break;
    const { data, error } = await client
      .from("discovery_outcomes")
      .select("appointment_id,outcome")
      .in("appointment_id", slice);
    if (error) throw new Error(error.message);
    for (const o of (data ?? []) as {
      appointment_id: number | null;
      outcome: DiscoveryOutcomeValue;
    }[]) {
      if (o.appointment_id != null) out.set(o.appointment_id, o.outcome);
    }
  }
  return out;
}

// Each client's qualifying (supervised JumpStart) purchase dates, sorted ascending.
export async function loadConversionPurchases(
  client: SupabaseClient,
  clientIds: number[],
): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  if (!clientIds.length || !CONVERSION_OFFERING_IDS.length) return out;
  for (let i = 0; i < clientIds.length; i += CHUNK) {
    const slice = clientIds.slice(i, i + CHUNK);
    const { data, error } = await client
      .from("ca_offering_submissions")
      .select("client_id,date_added")
      .in("offering_id", CONVERSION_OFFERING_IDS)
      .in("client_id", slice)
      .not("date_added", "is", null);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { client_id: number | null; date_added: string | null }[]) {
      if (r.client_id == null || r.date_added == null) continue;
      const arr = out.get(r.client_id);
      if (arr) arr.push(r.date_added);
      else out.set(r.client_id, [r.date_added]);
    }
  }
  for (const arr of out.values()) arr.sort();
  return out;
}

// Resolve each discovery appointment to its outcome (manual override or the
// automatic rule), keyed by appointment id. `today` is YYYY-MM-DD.
export async function loadResolvedOutcomes(
  client: SupabaseClient,
  appts: { id: number; clientId: number | null; date: string | null }[],
  today: string,
): Promise<Map<number, ResolvedOutcome>> {
  const result = new Map<number, ResolvedOutcome>();
  if (!appts.length) return result;
  const clientIds = [
    ...new Set(appts.map((a) => a.clientId).filter((x): x is number => x != null)),
  ];
  const [manualMap, purchasesByClient] = await Promise.all([
    loadManualOutcomes(
      client,
      appts.map((a) => a.id),
    ),
    loadConversionPurchases(client, clientIds),
  ]);
  for (const a of appts) {
    const purchases = a.clientId != null ? (purchasesByClient.get(a.clientId) ?? []) : [];
    result.set(
      a.id,
      resolveDiscoveryOutcome({
        callDate: a.date,
        manual: manualMap.get(a.id) ?? null,
        conversionPurchaseDates: purchases,
        today,
      }),
    );
  }
  return result;
}

// The discovery calls the Metrics card counts for [from, to]: active rows, minus
// clients flagged is_excluded (ca_clients) or is_test (mentees). Server-side
// equivalent of the discovery half of src/db.ts fetchRangeAppointments.
export async function loadCountedDiscoveryCalls(
  client: SupabaseClient,
  from: string,
  to: string,
): Promise<DiscoveryApptRow[]> {
  const rows = await pageDiscoveryAppointments(client, from, to);
  const clientIds = [
    ...new Set(rows.map((r) => r.client_id).filter((x): x is number => x != null)),
  ];
  const excluded = new Set<number>();
  for (let i = 0; i < clientIds.length; i += CHUNK) {
    const { data, error } = await client
      .from("ca_clients")
      .select("id")
      .eq("is_excluded", true)
      .in("id", clientIds.slice(i, i + CHUNK));
    if (error) throw new Error(error.message);
    for (const c of (data ?? []) as { id: number }[]) excluded.add(c.id);
  }
  // Fail-open like the browser: no is_test column yet => nobody is a test mentee.
  const tests = await client.from("mentees").select("client_id").eq("is_test", true);
  if (!tests.error)
    for (const r of (tests.data ?? []) as { client_id: number | null }[])
      if (r.client_id != null) excluded.add(r.client_id);
  return rows.filter((r) => r.client_id == null || !excluded.has(r.client_id));
}
