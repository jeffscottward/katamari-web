import type { ScoreSubmissionInput } from '@jeffscottward/katamari-net';
import { validateScoreSubmission } from '@jeffscottward/katamari-net';
import { WORKER_CATALOG } from './catalog.js';

const MAX_SCORE_BODY_BYTES = 140 * 1024;
/**
 * Stored after the level ID. Raise it when start sizes or pickup rules change: runs under other rules are
 * not comparable, so they get a new board. Older rows stay in the table.
 */
const RULESET = '@r2';
const MAX_GHOSTS_PER_LEVEL = 50;
const MAX_SCORES_PER_LEVEL = 500;
const BURST_WINDOW_MS = 15_000;
const BURST_LIMIT = 3;
const LONG_WINDOW_MS = 5 * 60_000;
const LONG_LIMIT = 12;

interface ScoreRow {
  id: string;
  level_id: string;
  nickname: string;
  character_id: string;
  final_diameter_cm: number;
  points: number;
  collected_count: number;
  easter_eggs_found: number;
  elapsed_sec: number;
  grade: string;
  mode: string;
  has_ghost: number;
  created_at: string;
}

/**
 * Reads a request body as UTF-8 text, aborting once it exceeds `maxBytes` (never buffers an
 * oversized upload in the single global DO). Returns null when the body is too large.
 */
async function readBodyCapped(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    buf.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(buf);
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

export class LeaderboardDurableObject {
  private readonly ctx: CfDurableObjectState;
  private initialized = false;
  // Daily in-memory random 256-bit pepper + in-memory rate-limit buckets (zero PII, zero SQLite write burn!)
  private pepperDay = '';
  private pepperHex = '';
  private readonly rateBuckets = new Map<string, number[]>();

  constructor(ctx: CfDurableObjectState, _env: KatamariWorkerEnv) {
    this.ctx = ctx;
  }

  private ensureSchema(): void {
    if (this.initialized) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS scores (
        id TEXT PRIMARY KEY,
        level_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        character_id TEXT NOT NULL,
        final_diameter_cm REAL NOT NULL,
        points INTEGER NOT NULL,
        collected_count INTEGER NOT NULL,
        easter_eggs_found INTEGER NOT NULL DEFAULT 0,
        elapsed_sec REAL NOT NULL,
        grade TEXT NOT NULL,
        mode TEXT NOT NULL,
        has_ghost INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_scores_rank
        ON scores (level_id, final_diameter_cm DESC, points DESC, elapsed_sec ASC);
      CREATE TABLE IF NOT EXISTS ghosts (
        score_id TEXT PRIMARY KEY,
        level_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
    this.initialized = true;
  }

  private async hashIpForRateLimit(ip: string): Promise<string> {
    const today = new Date().toISOString().slice(0, 10);
    if (this.pepperDay !== today || !this.pepperHex) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      this.pepperHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      this.pepperDay = today;
      this.rateBuckets.clear();
    }
    const data = new TextEncoder().encode(`${ip}:${this.pepperHex}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
  }

  private checkAndRecordRateLimit(ipHash: string, nowMs: number): { allowed: boolean; retryAfterSec: number } {
    const existing = this.rateBuckets.get(ipHash) ?? [];
    const recent = existing.filter((ts) => nowMs - ts < LONG_WINDOW_MS);
    const burst = recent.filter((ts) => nowMs - ts < BURST_WINDOW_MS);

    if (burst.length >= BURST_LIMIT) {
      const oldestBurst = burst[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((BURST_WINDOW_MS - (nowMs - oldestBurst)) / 1000));
      this.rateBuckets.set(ipHash, recent);
      return { allowed: false, retryAfterSec };
    }
    if (recent.length >= LONG_LIMIT) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((LONG_WINDOW_MS - (nowMs - oldest)) / 1000));
      this.rateBuckets.set(ipHash, recent);
      return { allowed: false, retryAfterSec };
    }

    recent.push(nowMs);
    this.rateBuckets.set(ipHash, recent);
    // Prune map size defensively if many distinct clients visit
    if (this.rateBuckets.size > 2000) {
      for (const [k, list] of this.rateBuckets.entries()) {
        if (list.every((ts) => nowMs - ts >= LONG_WINDOW_MS)) {
          this.rateBuckets.delete(k);
        }
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);

    // GET /api/scores?levelId=...&limit=25
    if (request.method === 'GET' && url.pathname === '/api/scores') {
      const levelId = url.searchParams.get('levelId') ?? 'story:sunbeam-study';
      if (!WORKER_CATALOG.levels.has(levelId)) {
        return jsonResponse({ ok: false, error: 'Unknown levelId.' }, 400);
      }
      const rawLimit = Number(url.searchParams.get('limit') ?? '25');
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.floor(rawLimit))) : 25;

      const rows = this.ctx.storage.sql
        .exec<ScoreRow>(
          `SELECT id, level_id, nickname, character_id, final_diameter_cm, points,
                  collected_count, easter_eggs_found, elapsed_sec, grade, mode, has_ghost, created_at
           FROM scores
           WHERE level_id = ?
           ORDER BY final_diameter_cm DESC, points DESC, elapsed_sec ASC
           LIMIT ?`,
          levelId + RULESET,
          limit,
        )
        .toArray();

      const scores = rows.map((r, idx) => ({
        rank: idx + 1,
        id: r.id,
        levelId,
        nickname: r.nickname,
        characterId: r.character_id,
        finalDiameterCm: r.final_diameter_cm,
        points: r.points,
        collectedCount: r.collected_count,
        easterEggsFoundCount: r.easter_eggs_found,
        elapsedSec: r.elapsed_sec,
        grade: r.grade,
        mode: r.mode,
        hasGhost: r.has_ghost === 1,
        createdAt: r.created_at,
      }));

      return jsonResponse({ ok: true, levelId, scores });
    }

    // POST /api/scores
    if (request.method === 'POST' && url.pathname === '/api/scores') {
      const clientIp = request.headers.get('CF-Connecting-IP') ?? 'local';
      const ipHash = await this.hashIpForRateLimit(clientIp);
      const rate = this.checkAndRecordRateLimit(ipHash, Date.now());
      if (!rate.allowed) {
        return jsonResponse(
          {
            ok: false,
            code: 'RATE_LIMITED',
            error: `Too many score submissions. Try again in ${rate.retryAfterSec}s.`,
          },
          429,
          { 'retry-after': String(rate.retryAfterSec) },
        );
      }

      const rawText = await readBodyCapped(request, MAX_SCORE_BODY_BYTES);
      if (rawText === null) {
        return jsonResponse(
          { ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Submission body exceeds 140 KB limit.' },
          413,
        );
      }

      let payload: ScoreSubmissionInput;
      try {
        payload = JSON.parse(rawText) as ScoreSubmissionInput;
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' }, 400);
      }

      const validation = validateScoreSubmission(payload, WORKER_CATALOG);
      if (!validation.ok) {
        return jsonResponse(
          {
            ok: false,
            code: 'SCORE_REJECTED',
            error: validation.reasons[0] ?? 'Score failed server-side sanity checks.',
            reasons: validation.reasons,
          },
          422,
        );
      }

      const rec = validation.record;
      const board = rec.levelId + RULESET;
      const id = `sc_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
      const createdAt = new Date().toISOString();
      const hasGhost = rec.ghost ? 1 : 0;

      this.ctx.storage.sql.exec(
        `INSERT INTO scores (
          id, level_id, nickname, character_id, final_diameter_cm, points,
          collected_count, easter_eggs_found, elapsed_sec, grade, mode, has_ghost, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        board,
        rec.nickname,
        rec.characterId,
        rec.finalDiameterCm,
        rec.points,
        rec.collectedCount,
        rec.easterEggsFoundCount,
        rec.elapsedSec,
        rec.grade,
        rec.mode,
        hasGhost,
        createdAt,
      );

      let ghostSurvived = false;
      if (rec.ghost) {
        const ghostToStore = { ...rec.ghost, id, source: 'global' as const };
        this.ctx.storage.sql.exec(
          `INSERT INTO ghosts (score_id, level_id, payload_json, created_at) VALUES (?, ?, ?, ?)`,
          id,
          board,
          JSON.stringify(ghostToStore),
          createdAt,
        );

        // Keep ghost blobs strictly bounded to Top 50 scores per level (protects Free Tier SQLite cap!)
        this.ctx.storage.sql.exec(
          `DELETE FROM ghosts
           WHERE level_id = ?
             AND score_id NOT IN (
               SELECT id FROM scores
               WHERE level_id = ? AND has_ghost = 1
               ORDER BY final_diameter_cm DESC, points DESC, elapsed_sec ASC
               LIMIT ?
             )`,
          board,
          board,
          MAX_GHOSTS_PER_LEVEL,
        );
        this.ctx.storage.sql.exec(
          `UPDATE scores SET has_ghost = 0
           WHERE level_id = ? AND has_ghost = 1
             AND id NOT IN (SELECT score_id FROM ghosts WHERE level_id = ?)`,
          board,
          board,
        );
        const kept = this.ctx.storage.sql
          .exec<{ score_id: string }>(`SELECT score_id FROM ghosts WHERE score_id = ?`, id)
          .toArray();
        ghostSurvived = kept.length > 0;
      }

      // Keep the scores table bounded too: only the top MAX_SCORES_PER_LEVEL rows per level.
      this.ctx.storage.sql.exec(
        `DELETE FROM scores
         WHERE level_id = ?
           AND id NOT IN (
             SELECT id FROM scores
             WHERE level_id = ?
             ORDER BY final_diameter_cm DESC, points DESC, elapsed_sec ASC
             LIMIT ?
           )`,
        board,
        board,
        MAX_SCORES_PER_LEVEL,
      );

      const rankRow = this.ctx.storage.sql
        .exec<{ better: number }>(
          `SELECT COUNT(*) AS better FROM scores
           WHERE level_id = ?
             AND (
               final_diameter_cm > ?
               OR (final_diameter_cm = ? AND points > ?)
               OR (final_diameter_cm = ? AND points = ? AND elapsed_sec < ?)
             )`,
          board,
          rec.finalDiameterCm,
          rec.finalDiameterCm,
          rec.points,
          rec.finalDiameterCm,
          rec.points,
          rec.elapsedSec,
        )
        .one();

      return jsonResponse(
        {
          ok: true,
          rank: Number(rankRow.better) + 1,
          score: {
            id,
            levelId: rec.levelId,
            nickname: rec.nickname,
            characterId: rec.characterId,
            finalDiameterCm: rec.finalDiameterCm,
            points: rec.points,
            collectedCount: rec.collectedCount,
            easterEggsFoundCount: rec.easterEggsFoundCount,
            elapsedSec: rec.elapsedSec,
            grade: rec.grade,
            mode: rec.mode,
            hasGhost: ghostSurvived,
            createdAt,
          },
        },
        201,
      );
    }

    // GET /api/ghosts/:scoreId
    if (request.method === 'GET' && url.pathname.startsWith('/api/ghosts/')) {
      let scoreId = '';
      try {
        scoreId = decodeURIComponent(url.pathname.slice('/api/ghosts/'.length)).trim();
      } catch {
        return jsonResponse({ ok: false, error: 'Malformed ghost scoreId.' }, 400);
      }
      if (!scoreId || scoreId.length > 64) {
        return jsonResponse({ ok: false, error: 'Invalid ghost scoreId.' }, 400);
      }
      const rows = this.ctx.storage.sql
        .exec<{ payload_json: string }>(`SELECT payload_json FROM ghosts WHERE score_id = ?`, scoreId)
        .toArray();
      if (rows.length === 0) {
        return jsonResponse({ ok: false, error: 'Ghost replay not found.' }, 404);
      }
      return new Response(rows[0]!.payload_json, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=3600, immutable',
        },
      });
    }

    return jsonResponse({ ok: false, error: 'Not found.' }, 404);
  }
}
