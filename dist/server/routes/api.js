import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db, sqlite } from '../database/db.js';
import { algorithmMeta, favorites, preferences, scrambles, sessions, solveRecords, trainingProgress, } from '../database/schema.js';
export const apiRouter = Router();
const VALID_PUZZLES = new Set(['2x2', '3x3', '4x4', '5x5', 'megaminx']);
const VALID_PENALTIES = new Set(['OK', '+2', 'DNF']);
const DEFAULT_SESSION_IDS = new Set([
    'default-2x2',
    'default-3x3',
    'default-4x4',
    'default-5x5',
    'default-megaminx',
]);
function sanitizeStr(val, maxLen = 500) {
    if (typeof val !== 'string')
        return '';
    return val.trim().slice(0, maxLen);
}
function isValidPuzzle(val) {
    return typeof val === 'string' && VALID_PUZZLES.has(val);
}
apiRouter.get('/health', (_req, res) => {
    res.json({ status: 'ok', app: 'Rubik Ultimate V2.0' });
});
// Sessions
apiRouter.get('/sessions', async (_req, res) => {
    const rows = await db.select().from(sessions).orderBy(sessions.createdAt);
    res.json(rows);
});
apiRouter.post('/sessions', async (req, res) => {
    const body = req.body ?? {};
    const puzzle = isValidPuzzle(body.puzzle) ? body.puzzle : '3x3';
    const name = sanitizeStr(body.name, 80) || `${puzzle} Session`;
    const id = sanitizeStr(body.id, 64) || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const createdAt = Number.isFinite(Number(body.createdAt)) ? Number(body.createdAt) : Date.now();
    const record = { id, name, puzzle, createdAt };
    await db
        .insert(sessions)
        .values(record)
        .onConflictDoUpdate({
        target: sessions.id,
        set: { name: record.name, puzzle: record.puzzle },
    });
    res.status(201).json(record);
});
apiRouter.delete('/sessions/:id', async (req, res) => {
    const id = sanitizeStr(req.params.id, 64);
    if (DEFAULT_SESSION_IDS.has(id)) {
        res.status(400).json({ error: 'Cannot delete default puzzle session' });
        return;
    }
    await db.delete(solveRecords).where(eq(solveRecords.sessionId, id));
    await db.delete(sessions).where(eq(sessions.id, id));
    res.json({ deleted: true });
});
// Solve Records
apiRouter.get('/solves', async (req, res) => {
    const sessionId = typeof req.query.sessionId === 'string' ? sanitizeStr(req.query.sessionId, 64) : undefined;
    const rows = sessionId
        ? await db
            .select()
            .from(solveRecords)
            .where(eq(solveRecords.sessionId, sessionId))
            .orderBy(desc(solveRecords.createdAt))
        : await db.select().from(solveRecords).orderBy(desc(solveRecords.createdAt));
    res.json(rows);
});
apiRouter.post('/solves', async (req, res) => {
    const body = req.body ?? {};
    if (!isValidPuzzle(body.puzzle)) {
        res.status(400).json({ error: 'Invalid puzzle type (must be 2x2, 3x3, or 4x4)' });
        return;
    }
    const rawTimeMs = Math.round(Number(body.rawTimeMs));
    if (!Number.isFinite(rawTimeMs) || rawTimeMs < 0 || rawTimeMs > 86400000) {
        res.status(400).json({ error: 'Invalid rawTimeMs' });
        return;
    }
    const penalty = typeof body.penalty === 'string' && VALID_PENALTIES.has(body.penalty) ? body.penalty : 'OK';
    const effectiveTimeMs = penalty === 'DNF' ? null : penalty === '+2' ? rawTimeMs + 2000 : rawTimeMs;
    const record = {
        id: sanitizeStr(body.id, 64) || `solve_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        puzzle: body.puzzle,
        sessionId: sanitizeStr(body.sessionId, 64) || `default-${body.puzzle}`,
        scramble: sanitizeStr(body.scramble, 600),
        rawTimeMs,
        penalty,
        effectiveTimeMs,
        notes: body.notes ? sanitizeStr(body.notes, 500) : null,
        createdAt: Number.isFinite(Number(body.createdAt)) ? Number(body.createdAt) : Date.now(),
    };
    await db.insert(solveRecords).values(record);
    res.status(201).json(record);
});
apiRouter.patch('/solves/:id', async (req, res) => {
    const id = sanitizeStr(req.params.id, 64);
    const existing = await db.select().from(solveRecords).where(eq(solveRecords.id, id));
    if (existing.length === 0) {
        res.status(404).json({ error: 'Solve not found' });
        return;
    }
    const body = req.body ?? {};
    const baseRaw = body.rawTimeMs !== undefined && Number.isFinite(Number(body.rawTimeMs)) && Number(body.rawTimeMs) >= 0
        ? Math.round(Number(body.rawTimeMs))
        : existing[0].rawTimeMs;
    const nextPenalty = typeof body.penalty === 'string' && VALID_PENALTIES.has(body.penalty)
        ? body.penalty
        : existing[0].penalty;
    const nextNotes = body.notes !== undefined ? sanitizeStr(body.notes, 500) : existing[0].notes;
    const effectiveTimeMs = nextPenalty === 'DNF' ? null : nextPenalty === '+2' ? baseRaw + 2000 : baseRaw;
    await db
        .update(solveRecords)
        .set({ penalty: nextPenalty, rawTimeMs: baseRaw, effectiveTimeMs, notes: nextNotes })
        .where(eq(solveRecords.id, id));
    res.json({
        ...existing[0],
        penalty: nextPenalty,
        rawTimeMs: baseRaw,
        effectiveTimeMs,
        notes: nextNotes,
    });
});
apiRouter.delete('/solves/:id', async (req, res) => {
    const id = sanitizeStr(req.params.id, 64);
    await db.delete(solveRecords).where(eq(solveRecords.id, id));
    res.json({ deleted: true });
});
// Scrambles
apiRouter.get('/scrambles', async (_req, res) => {
    const rows = await db
        .select()
        .from(scrambles)
        .orderBy(desc(scrambles.createdAt))
        .limit(50);
    res.json(rows);
});
apiRouter.post('/scrambles', async (req, res) => {
    const body = req.body ?? {};
    if (!isValidPuzzle(body.puzzle)) {
        res.status(400).json({ error: 'Invalid puzzle type' });
        return;
    }
    const record = {
        id: sanitizeStr(body.id, 64) || `scr_${Date.now()}`,
        puzzle: body.puzzle,
        scramble: sanitizeStr(body.scramble, 600),
        createdAt: Number.isFinite(Number(body.createdAt)) ? Number(body.createdAt) : Date.now(),
    };
    await db.insert(scrambles).values(record);
    res.status(201).json(record);
});
// Preferences
apiRouter.get('/preferences', async (_req, res) => {
    const rows = await db.select().from(preferences).where(eq(preferences.id, 'user'));
    if (rows.length === 0) {
        res.json(null);
        return;
    }
    res.json(JSON.parse(rows[0].dataJson));
});
apiRouter.put('/preferences', async (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Preferences payload must be an object' });
        return;
    }
    const dataJson = JSON.stringify(req.body);
    if (dataJson.length > 20000) {
        res.status(400).json({ error: 'Preferences payload too large' });
        return;
    }
    const updatedAt = Date.now();
    await db
        .insert(preferences)
        .values({ id: 'user', dataJson, updatedAt })
        .onConflictDoUpdate({
        target: preferences.id,
        set: { dataJson, updatedAt },
    });
    res.json(req.body);
});
// Favorites
apiRouter.get('/favorites', async (_req, res) => {
    const rows = await db.select().from(favorites);
    res.json(rows);
});
apiRouter.post('/favorites', async (req, res) => {
    const body = req.body ?? {};
    const algId = sanitizeStr(body.algId, 64);
    if (!algId) {
        res.status(400).json({ error: 'algId is required' });
        return;
    }
    const puzzle = isValidPuzzle(body.puzzle) ? body.puzzle : '3x3';
    const record = { algId, puzzle, createdAt: Date.now() };
    await db.insert(favorites).values(record).onConflictDoNothing();
    res.status(201).json(record);
});
apiRouter.delete('/favorites/:algId', async (req, res) => {
    const algId = sanitizeStr(req.params.algId, 64);
    await db.delete(favorites).where(eq(favorites.algId, algId));
    res.json({ deleted: true });
});
// Algorithm learned status & personal notes
apiRouter.get('/algorithms/meta', async (_req, res) => {
    const rows = await db.select().from(algorithmMeta);
    res.json(rows.map((r) => ({
        algId: r.algId,
        isLearned: r.isLearned === 1,
        notes: r.notes || '',
        updatedAt: r.updatedAt,
    })));
});
apiRouter.put('/algorithms/meta/:algId', async (req, res) => {
    const algId = sanitizeStr(req.params.algId, 64);
    if (!algId) {
        res.status(400).json({ error: 'algId is required' });
        return;
    }
    const body = req.body ?? {};
    const isLearned = body.isLearned ? 1 : 0;
    const notes = sanitizeStr(body.notes, 500);
    const updatedAt = Date.now();
    await db
        .insert(algorithmMeta)
        .values({ algId, isLearned, notes, updatedAt })
        .onConflictDoUpdate({
        target: algorithmMeta.algId,
        set: { isLearned, notes, updatedAt },
    });
    res.json({ algId, isLearned: isLearned === 1, notes, updatedAt });
});
// Training progress with SM-2 Spaced Repetition System (SRS)
apiRouter.get('/training', async (_req, res) => {
    const rows = await db.select().from(trainingProgress);
    res.json(rows);
});
apiRouter.post('/training', async (req, res) => {
    const body = req.body ?? {};
    if (!isValidPuzzle(body.puzzle)) {
        res.status(400).json({ error: 'Invalid puzzle type' });
        return;
    }
    const mode = sanitizeStr(body.mode, 64);
    const caseId = sanitizeStr(body.caseId, 64);
    if (!mode || !caseId) {
        res.status(400).json({ error: 'mode and caseId are required' });
        return;
    }
    const key = sanitizeStr(body.id, 128) || `${body.puzzle}:${mode}:${caseId}`;
    const success = Boolean(body.success);
    const rawTime = Number(body.timeMs);
    const timeMs = Number.isFinite(rawTime) && rawTime > 0 ? Math.round(rawTime) : null;
    const existing = await db
        .select()
        .from(trainingProgress)
        .where(eq(trainingProgress.id, key));
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    if (existing.length === 0) {
        const easeFactor = success ? 2.5 : 2.1;
        const intervalDays = success ? 1 : 0.25;
        const rec = {
            id: key,
            puzzle: body.puzzle,
            mode,
            caseId,
            attempts: 1,
            successes: success ? 1 : 0,
            mistakeCount: success ? 0 : 1,
            bestTimeMs: success && timeMs ? timeMs : null,
            avgTimeMs: success && timeMs ? timeMs : null,
            easeFactor,
            intervalDays,
            nextReviewAt: now + Math.round(intervalDays * dayMs),
            lastPracticedAt: now,
        };
        await db.insert(trainingProgress).values(rec);
        res.status(201).json(rec);
    }
    else {
        const cur = existing[0];
        const nextBest = success && timeMs
            ? cur.bestTimeMs === null
                ? timeMs
                : Math.min(cur.bestTimeMs, timeMs)
            : cur.bestTimeMs;
        const nextAvg = success && timeMs
            ? cur.avgTimeMs === null
                ? timeMs
                : Math.round((cur.avgTimeMs * cur.successes + timeMs) / (cur.successes + 1))
            : cur.avgTimeMs;
        // SM-2 inspired scheduling: slow or failed cases get shorter intervals
        const quality = !success ? 2 : timeMs && timeMs > 6000 ? 3 : 5;
        const nextEase = Math.max(1.3, Math.min(2.8, (cur.easeFactor ?? 2.5) + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))));
        const nextInterval = !success
            ? 0.25
            : cur.intervalDays < 1
                ? 1
                : cur.intervalDays < 3
                    ? 3
                    : Math.round(cur.intervalDays * nextEase * 10) / 10;
        const updated = {
            attempts: cur.attempts + 1,
            successes: cur.successes + (success ? 1 : 0),
            mistakeCount: (cur.mistakeCount ?? 0) + (success ? 0 : 1),
            bestTimeMs: nextBest,
            avgTimeMs: nextAvg,
            easeFactor: nextEase,
            intervalDays: nextInterval,
            nextReviewAt: now + Math.round(nextInterval * dayMs),
            lastPracticedAt: now,
        };
        await db
            .update(trainingProgress)
            .set(updated)
            .where(eq(trainingProgress.id, key));
        res.json({ ...cur, ...updated });
    }
});
// Export JSON & CSV
apiRouter.get('/export/json', async (_req, res) => {
    const [sess, solves, favs, algMetaRows, train, prefs] = await Promise.all([
        db.select().from(sessions),
        db.select().from(solveRecords),
        db.select().from(favorites),
        db.select().from(algorithmMeta),
        db.select().from(trainingProgress),
        db.select().from(preferences),
    ]);
    res.json({
        exportedAt: new Date().toISOString(),
        version: '2.0',
        sessions: sess,
        solves,
        favorites: favs,
        algorithmMeta: algMetaRows,
        trainingProgress: train,
        preferences: prefs[0] ? JSON.parse(prefs[0].dataJson) : null,
    });
});
apiRouter.get('/export/csv', async (_req, res) => {
    const solves = await db
        .select()
        .from(solveRecords)
        .orderBy(desc(solveRecords.createdAt));
    const header = 'id,puzzle,sessionId,rawTimeMs,penalty,effectiveTimeMs,notes,scramble,createdAt\n';
    const lines = solves.map((s) => [
        s.id,
        s.puzzle,
        s.sessionId,
        s.rawTimeMs,
        s.penalty,
        s.effectiveTimeMs ?? 'DNF',
        `"${(s.notes || '').replace(/"/g, '""')}"`,
        `"${(s.scramble || '').replace(/"/g, '""')}"`,
        new Date(s.createdAt).toISOString(),
    ].join(','));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="rubik-ultimate-solves.csv"');
    res.send(header + lines.join('\n'));
});
apiRouter.post('/import/json', async (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        res.status(400).json({ error: 'Invalid JSON backup structure' });
        return;
    }
    let importedSolves = 0;
    let importedSessions = 0;
    const tx = sqlite.transaction(() => {
        if (Array.isArray(data.sessions)) {
            const stmt = sqlite.prepare('INSERT OR IGNORE INTO sessions (id, name, puzzle, created_at) VALUES (?, ?, ?, ?)');
            for (const s of data.sessions) {
                if (!s || !s.id || !isValidPuzzle(s.puzzle))
                    continue;
                stmt.run(sanitizeStr(s.id, 64), sanitizeStr(s.name, 80) || 'Imported Session', s.puzzle, Number.isFinite(Number(s.createdAt)) ? Number(s.createdAt) : Date.now());
                importedSessions++;
            }
        }
        if (Array.isArray(data.solves)) {
            const stmt = sqlite.prepare('INSERT OR IGNORE INTO solve_records (id, puzzle, session_id, scramble, raw_time_ms, penalty, effective_time_ms, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
            for (const r of data.solves) {
                if (!r || !r.id || !isValidPuzzle(r.puzzle))
                    continue;
                const rawTimeMs = Math.round(Number(r.rawTimeMs));
                if (!Number.isFinite(rawTimeMs) || rawTimeMs < 0)
                    continue;
                const penalty = VALID_PENALTIES.has(r.penalty) ? r.penalty : 'OK';
                const effectiveTimeMs = penalty === 'DNF' ? null : penalty === '+2' ? rawTimeMs + 2000 : rawTimeMs;
                stmt.run(sanitizeStr(r.id, 64), r.puzzle, sanitizeStr(r.sessionId, 64) || `default-${r.puzzle}`, sanitizeStr(r.scramble, 600), rawTimeMs, penalty, effectiveTimeMs, r.notes ? sanitizeStr(r.notes, 500) : null, Number.isFinite(Number(r.createdAt)) ? Number(r.createdAt) : Date.now());
                importedSolves++;
            }
        }
        if (Array.isArray(data.favorites)) {
            const stmt = sqlite.prepare('INSERT OR IGNORE INTO favorites (alg_id, puzzle, created_at) VALUES (?, ?, ?)');
            for (const f of data.favorites) {
                if (!f || !f.algId || !isValidPuzzle(f.puzzle))
                    continue;
                stmt.run(sanitizeStr(f.algId, 64), f.puzzle, Number.isFinite(Number(f.createdAt)) ? Number(f.createdAt) : Date.now());
            }
        }
    });
    tx();
    res.json({ imported: true, importedSessions, importedSolves });
});
