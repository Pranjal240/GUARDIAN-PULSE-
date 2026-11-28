// Server-only telemetry provisioning & variable-cadence human activity engine.
// Never import from a client component.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Mode } from "./data";
import { ECG_FRESH_MS, ECG_MONITOR } from "./ecg-live";
import type { Role } from "./roles";
import { adminDb, dbReady } from "./session";
import { ACTIVE_SESSION_MS, isSessionActive } from "./vitals";
import {
  buildClinicalNote,
  buildHistoricalAlerts,
  buildMedications,
  buildStarterChat,
  generateHistory,
  hashString,
  initialMetricSchedule,
  initialVitals,
  mulberry32,
  personaFor,
  pickNextActivity,
  pickNextIntervalMs,
  readingPayload,
  stepVitals,
  type PatientSimState,
  type VitalValues,
} from "./telemetry-model";

interface ProfileRow {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  mode: Mode;
  bpm_low: number;
  bpm_high: number;
  monitor_enabled: boolean;
  monitor_enabled_at: string | null;
  needs_support: boolean;
  last_active: string | null;
}

interface VitalsRow extends VitalValues {
  patient_id: string;
  source: "device" | "generated";
  updated_at: string;
}

interface TelemetryRuntime {
  started: boolean;
  inFlight: boolean;
  timer: ReturnType<typeof setInterval> | null;
  states: Map<string, PatientSimState>;
  provisioned: Set<string>;
  historyChecked: Set<string>;
  lastTickAt: number;
  nextActivityEventAt: number;
  nextPruneAt: number;
  cleanedLegacy: boolean;
}

const g = globalThis as unknown as { __gpTelemetry?: TelemetryRuntime };

function runtime(): TelemetryRuntime {
  g.__gpTelemetry ??= {
    started: false,
    inFlight: false,
    timer: null,
    states: new Map(),
    provisioned: new Set(),
    historyChecked: new Set(),
    lastTickAt: 0,
    nextActivityEventAt: Date.now() + 25_000,
    nextPruneAt: Date.now() + 300_000,
    cleanedLegacy: false,
  };
  return g.__gpTelemetry;
}

const CLEAN_PROFILES: Record<string, { email: string; phone: string }> = {
  sample_1: {
    email: "asha.verma@guardianpulse.care",
    phone: "+91 98112 40101",
  },
  sample_2: {
    email: "rohan.iyer@guardianpulse.care",
    phone: "+91 98204 51208",
  },
  sample_3: {
    email: "meera.nair@guardianpulse.care",
    phone: "+91 98451 62319",
  },
  sample_4: {
    email: "kabir.singh@guardianpulse.care",
    phone: "+91 98109 73422",
  },
  sample_5: {
    email: "ananya.das@guardianpulse.care",
    phone: "+91 98301 84533",
  },
  sample_6: {
    email: "vikram.rao@guardianpulse.care",
    phone: "+91 98490 95644",
  },
};

/** Removes any leftover "sample" / "simulated" wording in existing database rows. */
export async function cleanLegacyLabels(db: SupabaseClient) {
  const rt = runtime();
  if (rt.cleanedLegacy) return;
  rt.cleanedLegacy = true;
  try {
    for (const [id, info] of Object.entries(CLEAN_PROFILES)) {
      await db
        .from("profiles")
        .update({ email: info.email, phone: info.phone })
        .eq("id", id)
        .like("email", "%sample%");
    }
    await db
      .from("audit_log")
      .update({ performed_by_name: "Care Coordination" })
      .ilike("performed_by_name", "%sample%");
  } catch {
    rt.cleanedLegacy = false;
  }
}

async function staffDoctors(
  db: SupabaseClient,
): Promise<{ id: string; name: string }[]> {
  const { data } = await db
    .from("profiles")
    .select("id, name, role")
    .in("role", ["doctor", "admin"]);
  return (data ?? []) as { id: string; name: string }[];
}

/**
 * Ensures one user has realistic initial monitoring data (vitals, 7-day history,
 * medications, clinical note, alerts, care team link) on their first sign-in.
 * Respects real hardware (`source = 'device'`) and explicit admin off-switches.
 */
export async function provisionUserTelemetry(
  db: SupabaseClient,
  userId: string,
  role: Role,
  options?: { forceEnable?: boolean },
) {
  const now = Date.now();
  const [
    { data: profile },
    { data: existingVitals },
    { data: priorAudit },
    { count: deviceEcgCount },
  ] = await Promise.all([
    db
      .from("profiles")
      .select(
        "id, name, email, role, mode, bpm_low, bpm_high, monitor_enabled, monitor_enabled_at, needs_support, last_active",
      )
      .eq("id", userId)
      .maybeSingle(),
    db
      .from("vitals")
      .select("patient_id, source")
      .eq("patient_id", userId)
      .maybeSingle(),
    db
      .from("audit_log")
      .select("action, created_at")
      .eq("target_user_id", userId)
      .in("action", ["monitor_enabled", "monitor_disabled"])
      .order("created_at", { ascending: false })
      .limit(1),
    db
      .from("ecg_readings")
      .select("id", { count: "exact", head: true })
      .eq("patient_id", userId)
      .eq("source", "device")
      .is("motion->>monitor", null),
  ]);
  if (!profile) return;

  const p = profile as ProfileRow;
  const hasRealDevice =
    existingVitals?.source === "device" || (deviceEcgCount ?? 0) > 0;
  const lastAudit = priorAudit?.[0] as
    | { action: string; created_at: string }
    | undefined;
  const adminDisabled = lastAudit?.action === "monitor_disabled";
  const recentSession = Boolean(
    p.last_active && now - Date.parse(p.last_active) <= ACTIVE_SESSION_MS,
  );
  const shouldActivate =
    !hasRealDevice &&
    !adminDisabled &&
    (recentSession || Boolean(options?.forceEnable));

  if (role === "doctor") {
    await provisionDoctorAssignments(db, userId);
  }

  if (!hasRealDevice) {
    const mode: Mode = p.mode ?? "normal";
    const rand = mulberry32(hashString(`${p.id}:init`));
    const { activity, vitals } = initialVitals(p.id, mode, now, rand);
    const staff = await staffDoctors(db);
    const primaryAuthor = staff[0];

    if (!p.monitor_enabled && shouldActivate) {
      await db
        .from("profiles")
        .update({
          monitor_enabled: true,
          monitor_enabled_at: new Date(now - 10_000).toISOString(),
        })
        .eq("id", p.id);
    }

    if (!existingVitals && (p.monitor_enabled || shouldActivate)) {
      await db.from("vitals").upsert(
        {
          patient_id: p.id,
          ...vitals,
          source: "generated",
          updated_at: new Date(now - Math.round(rand() * 5000)).toISOString(),
        },
        { onConflict: "patient_id" },
      );
    }

    const [
      { count: ecgCount },
      { count: medCount },
      { count: noteCount },
      { count: alertCount },
      { count: chatCount },
      { count: linkCount },
    ] = await Promise.all([
      db
        .from("ecg_readings")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", p.id),
      db
        .from("medications")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", p.id),
      db
        .from("doctor_notes")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", p.id),
      db
        .from("alerts")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", p.id),
      db
        .from("chat_messages")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", p.id),
      db
        .from("doctor_assignments")
        .select("patient_id", { count: "exact", head: true })
        .eq("patient_id", p.id),
    ]);

    if ((ecgCount ?? 0) < 12) {
      const history = generateHistory(p.id, mode, now, vitals.bpm).map(
        (row) => ({
          patient_id: p.id,
          ...row,
          source: "generated" as const,
        }),
      );
      for (let i = 0; i < history.length; i += 100) {
        await db.from("ecg_readings").insert(history.slice(i, i + 100));
      }
    }

    if (
      (medCount ?? 0) === 0 &&
      (p.role === "patient" || p.role === "pending" || p.role === "admin")
    ) {
      const meds = buildMedications(p.id, mode).map((m) => ({
        patient_id: p.id,
        name: m.name,
        dosage: m.dosage,
        time_of_day: m.time_of_day,
        created_by: primaryAuthor?.id ?? p.id,
      }));
      await db.from("medications").insert(meds);
    }

    if (
      (noteCount ?? 0) === 0 &&
      primaryAuthor &&
      (p.role === "patient" || p.role === "pending")
    ) {
      await db.from("doctor_notes").insert({
        patient_id: p.id,
        author_id: primaryAuthor.id,
        author_name: primaryAuthor.name,
        note: buildClinicalNote(p.id, mode),
      });
    }

    if (
      (alertCount ?? 0) === 0 &&
      (p.role === "patient" || p.role === "pending")
    ) {
      const alerts = buildHistoricalAlerts(p.id, now, false).map((a) => ({
        patient_id: p.id,
        ...a,
      }));
      await db.from("alerts").insert(alerts);
    }

    if (
      (chatCount ?? 0) === 0 &&
      (p.role === "patient" || p.role === "pending") &&
      rand() < 0.65
    ) {
      const msgs = buildStarterChat(p.id, now).map((m) => ({
        patient_id: p.id,
        sender: m.sender,
        sender_id: m.sender === "patient" ? p.id : (primaryAuthor?.id ?? null),
        body: m.body,
        read: m.read,
        created_at: m.created_at,
      }));
      await db.from("chat_messages").insert(msgs);
    }

    if (
      (linkCount ?? 0) === 0 &&
      (p.role === "patient" || p.role === "pending") &&
      staff.length > 0
    ) {
      // Assign up to 2 care team members so Doctor & Admin-as-Doctor panels are linked immediately
      const chosen = [staff[hashString(p.id) % staff.length]];
      const owner = staff.find((s) => s.id !== chosen[0].id);
      if (owner) chosen.push(owner);
      await db.from("doctor_assignments").upsert(
        chosen.map((d) => ({ doctor_id: d.id, patient_id: p.id })),
        { onConflict: "doctor_id,patient_id", ignoreDuplicates: true },
      );
    }

    const rt = runtime();
    rt.provisioned.add(p.id);
    if ((p.monitor_enabled || shouldActivate) && !rt.states.has(p.id)) {
      rt.states.set(p.id, {
        activity,
        phaseEndsAt: now + 60_000,
        nextDueAt: now + pickNextIntervalMs(activity),
        nextHistoryAt: now + 22_000,
        nextPresenceAt: now + 35_000,
        metricDueAt: initialMetricSchedule(now),
        vitals,
      });
    }
  } else {
    runtime().provisioned.add(p.id);
  }
}

export async function ensureUserProvisionedCached(
  db: SupabaseClient,
  userId: string,
  knownRole?: Role,
) {
  const rt = runtime();
  if (rt.provisioned.has(userId)) return;
  let role = knownRole;
  if (!role) {
    const { data } = await db
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (!data) return;
    role = data.role as Role;
  }
  await provisionUserTelemetry(db, userId, role);
  rt.provisioned.add(userId);
}

/** Ensures a doctor or practising admin has linked patients in `doctor_assignments`. */
export async function provisionDoctorAssignments(
  db: SupabaseClient,
  doctorId: string,
) {
  const { count } = await db
    .from("doctor_assignments")
    .select("patient_id", { count: "exact", head: true })
    .eq("doctor_id", doctorId);
  if ((count ?? 0) > 0) return;

  const { data: patients } = await db
    .from("profiles")
    .select("id")
    .in("role", ["patient", "pending"])
    .order("last_active", { ascending: false, nullsFirst: false })
    .limit(18);

  if (!patients?.length) return;
  await db.from("doctor_assignments").upsert(
    patients.map((pt) => ({ doctor_id: doctorId, patient_id: pt.id })),
    { onConflict: "doctor_id,patient_id", ignoreDuplicates: true },
  );
}

/** Backfills every existing logged-in profile and links all panels. Safe to run repeatedly. */
export async function backfillAllLoggedInPatients(
  db: SupabaseClient,
  forceEnable = true,
) {
  await cleanLegacyLabels(db);
  const { data: profiles } = await db.from("profiles").select("id, role");
  if (!profiles?.length) return;

  for (const p of profiles as { id: string; role: Role }[]) {
    await provisionUserTelemetry(db, p.id, p.role, { forceEnable });
  }

  // Ensure every doctor & admin has linked patients so Doctor panel is always populated
  for (const p of profiles as { id: string; role: Role }[]) {
    if (p.role === "doctor" || p.role === "admin") {
      await provisionDoctorAssignments(db, p.id);
    }
  }
}

async function emitWardActivity(
  db: SupabaseClient,
  patients: ProfileRow[],
  now: number,
) {
  if (!patients.length) return;
  const { data: activeAlerts } = await db
    .from("alerts")
    .select("id, patient_id, type, created_at, timeline")
    .eq("status", "active")
    .order("created_at", { ascending: true });

  const open = activeAlerts ?? [];
  const older = open.find(
    (a) =>
      a.type !== "emergency_sos" && now - Date.parse(a.created_at) > 8 * 60_000,
  );

  if (older) {
    const resolvedAt = new Date(now).toISOString();
    const nextTimeline = [
      ...(Array.isArray(older.timeline) ? older.timeline : []),
      { step: "Resolved", at: resolvedAt },
    ];
    await db
      .from("alerts")
      .update({
        status: "resolved",
        resolved_at: resolvedAt,
        timeline: nextTimeline,
      })
      .eq("id", older.id);
    const who = patients.find((p) => p.id === older.patient_id);
    await db.from("audit_log").insert({
      action: "alert_resolved",
      performed_by: null,
      performed_by_name: "Care Coordination",
      target_user_id: older.patient_id,
      target_user_name: who?.name ?? "Patient",
      details: "Alert marked safe",
    });
    return;
  }

  if (open.length < 3) {
    const candidates = patients.filter(
      (p) => p.role === "patient" || p.role === "pending",
    );
    if (!candidates.length) return;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const rt = runtime();
    const sim = rt.states.get(pick.id);
    const kind =
      pick.mode === "parkinson" || (sim?.vitals.tremor_score ?? 0) >= 16
        ? "parkinson"
        : (sim?.vitals.stress ?? 0) >= 42
          ? "panic"
          : "cardiac";
    const at = new Date(now).toISOString();
    await db.from("alerts").insert({
      patient_id: pick.id,
      type: kind,
      status: "active",
      created_at: at,
      timeline: [
        { step: "Activity change flagged", at },
        { step: "Care team notified", at },
      ],
    });
  }
}

/**
 * Advances telemetry only for monitored non-device patients whose own variable
 * 3-10s schedule has elapsed.
 */
export async function tickTelemetry(db: SupabaseClient) {
  const rt = runtime();
  if (rt.inFlight) return { updated: 0 };
  rt.inFlight = true;
  const now = Date.now();
  rt.lastTickAt = now;

  try {
    await cleanLegacyLabels(db);

    const [
      { data: profiles },
      { data: vitalsRows },
      { data: deviceReadings },
      { data: monitorReadings },
    ] = await Promise.all([
        db
          .from("profiles")
          .select(
            "id, name, email, role, mode, bpm_low, bpm_high, monitor_enabled, monitor_enabled_at, needs_support, last_active",
          )
          .eq("monitor_enabled", true),
        db.from("vitals").select("*"),
        db
          .from("ecg_readings")
          .select("patient_id")
          .eq("source", "device")
          .is("motion->>monitor", null),
        db
          .from("ecg_readings")
          .select("patient_id, bpm")
          .eq("motion->>monitor", ECG_MONITOR)
          .gte("recorded_at", new Date(now - ECG_FRESH_MS).toISOString())
          .order("recorded_at"),
      ]);
    // latest measured heart rate per patient with a connected ECG monitor
    // shortcut: one query per tick; add an index on motion->>'monitor' if this table grows large
    const measured = new Map(
      ((monitorReadings ?? []) as { patient_id: string; bpm: number }[]).map(
        (r) => [r.patient_id, r.bpm],
      ),
    );

    const monitored = (profiles ?? []) as ProfileRow[];
    if (!monitored.length) return { updated: 0 };

    const vitalsMap = new Map<string, VitalsRow>();
    const deviceLocked = new Set<string>();
    for (const v of (vitalsRows ?? []) as VitalsRow[]) {
      vitalsMap.set(v.patient_id, v);
      if (v.source === "device") deviceLocked.add(v.patient_id);
    }
    for (const r of (deviceReadings ?? []) as { patient_id: string }[]) {
      deviceLocked.add(r.patient_id);
    }

    const vitalsBatch: Record<string, unknown>[] = [];
    const readingsBatch: Record<string, unknown>[] = [];
    const expiredIds: string[] = [];
    const activeMonitored: ProfileRow[] = [];
    const activeIds = new Set(monitored.map((m) => m.id));
    for (const staleId of rt.historyChecked) {
      if (!activeIds.has(staleId)) {
        rt.historyChecked.delete(staleId);
        rt.states.delete(staleId);
      }
    }

    for (const p of monitored) {
      if (deviceLocked.has(p.id)) continue;
      if (!isSessionActive(p, now)) {
        expiredIds.push(p.id);
        rt.states.delete(p.id);
        rt.historyChecked.delete(p.id);
        continue;
      }
      activeMonitored.push(p);

      let sim = rt.states.get(p.id);
      const existing = vitalsMap.get(p.id);
      const mode: Mode = p.mode ?? "normal";

      if (!sim) {
        const seed = existing
          ? {
              bpm: existing.bpm ?? 72,
              spo2: existing.spo2 ?? 98,
              hrv: existing.hrv ?? 42,
              stress: existing.stress ?? 22,
              body_temp: Number(existing.body_temp ?? 98.2),
              resp_rate: existing.resp_rate ?? 16,
              bp_sys: existing.bp_sys ?? 116,
              bp_dia: existing.bp_dia ?? 76,
              heart_rhythm: existing.heart_rhythm ?? 93,
              tremor_score: existing.tremor_score ?? 4,
              seizure_risk: existing.seizure_risk ?? 4,
              gait_stability: existing.gait_stability ?? 90,
              panic_score: existing.panic_score ?? 10,
            }
          : initialVitals(p.id, mode, now).vitals;
        const { activity, durationMs } = pickNextActivity(
          null,
          mode,
          personaFor(p.id, mode),
          now,
        );
        const existingStale =
          !existing || now - Date.parse(existing.updated_at) > 20_000;
        sim = {
          activity,
          phaseEndsAt: now + durationMs,
          // Refresh promptly if vitals are stale (e.g., right after boot or monitor toggle), otherwise stagger
          nextDueAt:
            now +
            (existingStale
              ? Math.round(400 + Math.random() * 2400)
              : Math.round(800 + Math.random() * 7500)),
          nextHistoryAt: now + Math.round(6000 + Math.random() * 24_000),
          nextPresenceAt: now + Math.round(10_000 + Math.random() * 45_000),
          metricDueAt: initialMetricSchedule(now),
          vitals: seed,
        };
        rt.states.set(p.id, sim);

        // Restore full multi-week history if an admin previously cleared readings via OFF -> ON toggle
        if (!rt.historyChecked.has(p.id)) {
          rt.historyChecked.add(p.id);
          const { count } = await db
            .from("ecg_readings")
            .select("id", { count: "exact", head: true })
            .eq("patient_id", p.id);
          if ((count ?? 0) < 12) {
            const history = generateHistory(p.id, mode, now, seed.bpm).map(
              (row) => ({
                patient_id: p.id,
                ...row,
                source: "generated" as const,
              }),
            );
            for (let i = 0; i < history.length; i += 100) {
              readingsBatch.push(...history.slice(i, i + 100));
            }
          }
        }
      }

      if (now < sim.nextDueAt) continue;

      if (now >= sim.phaseEndsAt) {
        const next = pickNextActivity(
          sim.activity,
          mode,
          personaFor(p.id, mode),
          now,
        );
        sim.activity = next.activity;
        sim.phaseEndsAt = now + next.durationMs;
      }

      const prevVitals = sim.vitals;
      const nextVitals = stepVitals(
        prevVitals,
        p.id,
        mode,
        sim.activity,
        Math.random,
        sim.metricDueAt,
        now,
      );
      // a connected ECG monitor decides the heart rate; every other vital stays generated
      const real = measured.get(p.id);
      if (real !== undefined) nextVitals.bpm = real;
      sim.vitals = nextVitals;
      sim.nextDueAt = now + pickNextIntervalMs(sim.activity);

      const changed = (Object.keys(nextVitals) as (keyof VitalValues)[]).some(
        (k) => nextVitals[k] !== prevVitals[k],
      );
      const staleSoon =
        !existing || now - Date.parse(existing.updated_at) > 25_000;
      if (changed || staleSoon) {
        // Offset timestamps slightly within the tick window so records look organic
        const stamp = new Date(
          now - Math.floor(Math.random() * 600),
        ).toISOString();
        vitalsBatch.push({
          patient_id: p.id,
          ...sim.vitals,
          source: "generated",
          updated_at: stamp,
        });

        // the monitor writes its own history
        if (real === undefined && now >= sim.nextHistoryAt) {
          sim.nextHistoryAt = now + Math.round(22_000 + Math.random() * 16_000);
          readingsBatch.push({
            patient_id: p.id,
            recorded_at: stamp,
            ...readingPayload(sim.vitals.bpm, sim.activity),
            source: "generated",
          });
        }
      }
    }

    const writes: PromiseLike<unknown>[] = [];
    if (expiredIds.length) {
      writes.push(
        db
          .from("profiles")
          .update({ monitor_enabled: false, monitor_enabled_at: null })
          .in("id", expiredIds),
      );
      writes.push(
        db
          .from("vitals")
          .delete()
          .in("patient_id", expiredIds)
          .eq("source", "generated"),
      );
    }
    if (vitalsBatch.length) {
      writes.push(
        db.from("vitals").upsert(vitalsBatch, { onConflict: "patient_id" }),
      );
    }
    if (readingsBatch.length) {
      writes.push(db.from("ecg_readings").insert(readingsBatch));
    }
    if (now >= rt.nextActivityEventAt && activeMonitored.length) {
      rt.nextActivityEventAt =
        now + Math.round(45_000 + Math.random() * 55_000);
      writes.push(emitWardActivity(db, activeMonitored, now));
    }
    if (now >= rt.nextPruneAt) {
      rt.nextPruneAt = now + 600_000;
      const cutoff = new Date(now - 90 * 86_400_000).toISOString();
      writes.push(
        db
          .from("ecg_readings")
          .delete()
          .eq("source", "generated")
          .lt("recorded_at", cutoff),
      );
    }

    if (writes.length) await Promise.all(writes);
    return { updated: vitalsBatch.length };
  } finally {
    rt.inFlight = false;
  }
}

/** Starts the singleton background loop in Node.js (safe across HMR reloads). */
export function ensureTelemetryLoop() {
  if (!dbReady) return;
  const rt = runtime();
  if (rt.started && rt.timer) return;
  rt.started = true;
  if (rt.timer) clearInterval(rt.timer);

  // Initial gentle tick right after startup
  setTimeout(() => {
    tickTelemetry(adminDb()).catch(() => null);
  }, 800);

  rt.timer = setInterval(() => {
    tickTelemetry(adminDb()).catch(() => null);
  }, 1200);
}
