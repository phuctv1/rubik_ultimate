import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../database/db.js';
import { favorites, preferences, scrambles, sessions, solveRecords, trainingProgress, } from '../database/schema.js';
export const apiRouter = Router();
apiRouter.get('/health', (_req, res) => {
    res.json({ status: 'ok', app: 'Rubik Ultimate V1.0' });
});
// Sessions
apiRouter.get('/sessions', async (_req, res) => {
    const rows = await db.select().from(sessions).orderBy(sessions.createdAt);
    res.json(rows);
});
apiRouter.post('/sessions', async (req, res) => {
    const { id, name, puzzle, createdAt } = req.body;
    const record = {
        id: id || `sess_${Date.now()}`,
        name: name || 'New Session',
        puzzle: puzzle || '3x3',
        createdAt: createdAt || Date.now(),
    };
    await db.insert(sessions).values(record).onConflictDoUpdate({
        target: sessions.id,
        set: { name: record.name, puzzle: record.puzzle },
    });
    res.status(201).json(record);
});
apiRouter.delete('/sessions/:id', async (req, res) => {
    await db.delete(solveRecords).where(eq(solveRecords.sessionId, req.params.id));
    await db.delete(sessions).where(eq(sessions.id, req.params.id));
    res.json({ deleted: true });
});
// Solve Records
apiRouter.get('/solves', async (req, res) => {
    const sessionId = req.query.sessionId;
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
    const body = req.body;
    const penalty = body.penalty || 'OK';
    const rawTimeMs = Number(body.rawTimeMs);
    const effectiveTimeMs = penalty === 'DNF' ? null : penalty === '+2' ? rawTimeMs + 2000 : rawTimeMs;
    const record = {
        id: body.id || `solve_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        puzzle: body.puzzle || '3x3',
        sessionId: body.sessionId || `default-${body.puzzle || '3x3'}`,
        scramble: body.scramble || '',
        rawTimeMs,
        penalty,
        effectiveTimeMs,
        createdAt: body.createdAt || Date.now(),
    };
    await db.insert(solveRecords).values(record);
    res.status(201).json(record);
});
apiRouter.patch('/solves/:id', async (req, res) => {
    const { penalty, rawTimeMs } = req.body;
    const existing = await db
        .select()
        .from(solveRecords)
        .where(eq(solveRecords.id, req.params.id));
    if (existing.length === 0) {
        res.status(404).json({ error: 'Solve not found' });
        return;
    }
    const baseRaw = rawTimeMs !== undefined ? Number(rawTimeMs) : existing[0].rawTimeMs;
    const nextPenalty = penalty ?? existing[0].penalty;
    const effectiveTimeMs = nextPenalty === 'DNF' ? null : nextPenalty === '+2' ? baseRaw + 2000 : baseRaw;
    await db
        .update(solveRecords)
        .set({ penalty: nextPenalty, rawTimeMs: baseRaw, effectiveTimeMs })
        .where(eq(solveRecords.id, req.params.id));
    res.json({ ...existing[0], penalty: nextPenalty, rawTimeMs: baseRaw, effectiveTimeMs });
});
apiRouter.delete('/solves/:id', async (req, res) => {
    await db.delete(solveRecords).where(eq(solveRecords.id, req.params.id));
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
    const record = {
        id: req.body.id || `scr_${Date.now()}`,
        puzzle: req.body.puzzle || '3x3',
        scramble: req.body.scramble || '',
        createdAt: req.body.createdAt || Date.now(),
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
    const dataJson = JSON.stringify(req.body);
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
    const { algId, puzzle } = req.body;
    const record = { algId, puzzle: puzzle || '3x3', createdAt: Date.now() };
    await db.insert(favorites).values(record).onConflictDoNothing();
    res.status(201).json(record);
});
apiRouter.delete('/favorites/:algId', async (req, res) => {
    await db.delete(favorites).where(eq(favorites.algId, req.params.algId));
    res.json({ deleted: true });
});
// Training progress
apiRouter.get('/training', async (_req, res) => {
    const rows = await db.select().from(trainingProgress);
    res.json(rows);
});
apiRouter.post('/training', async (req, res) => {
    const { id, puzzle, mode, caseId, success, timeMs } = req.body;
    const key = id || `${puzzle}:${mode}:${caseId}`;
    const existing = await db
        .select()
        .from(trainingProgress)
        .where(eq(trainingProgress.id, key));
    const now = Date.now();
    if (existing.length === 0) {
        const rec = {
            id: key,
            puzzle,
            mode,
            caseId,
            attempts: 1,
            successes: success ? 1 : 0,
            bestTimeMs: success && timeMs ? Number(timeMs) : null,
            lastPracticedAt: now,
        };
        await db.insert(trainingProgress).values(rec);
        res.status(201).json(rec);
    }
    else {
        const cur = existing[0];
        const nextBest = success && timeMs
            ? cur.bestTimeMs === null
                ? Number(timeMs)
                : Math.min(cur.bestTimeMs, Number(timeMs))
            : cur.bestTimeMs;
        const updated = {
            attempts: cur.attempts + 1,
            successes: cur.successes + (success ? 1 : 0),
            bestTimeMs: nextBest,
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
    const [sess, solves, favs, train, prefs] = await Promise.all([
        db.select().from(sessions),
        db.select().from(solveRecords),
        db.select().from(favorites),
        db.select().from(trainingProgress),
        db.select().from(preferences),
    ]);
    res.json({
        exportedAt: new Date().toISOString(),
        version: '1.0',
        sessions: sess,
        solves,
        favorites: favs,
        trainingProgress: train,
        preferences: prefs[0] ? JSON.parse(prefs[0].dataJson) : null,
    });
});
apiRouter.get('/export/csv', async (_req, res) => {
    const solves = await db
        .select()
        .from(solveRecords)
        .orderBy(desc(solveRecords.createdAt));
    const header = 'id,puzzle,sessionId,rawTimeMs,penalty,effectiveTimeMs,scramble,createdAt\n';
    const lines = solves.map((s) => [
        s.id,
        s.puzzle,
        s.sessionId,
        s.rawTimeMs,
        s.penalty,
        s.effectiveTimeMs ?? 'DNF',
        `"${(s.scramble || '').replace(/"/g, '""')}"`,
        new Date(s.createdAt).toISOString(),
    ].join(','));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="rubik-ultimate-solves.csv"');
    res.send(header + lines.join('\n'));
});
apiRouter.post('/import/json', async (req, res) => {
    const data = req.body;
    let importedSolves = 0;
    if (Array.isArray(data.sessions)) {
        for (const s of data.sessions) {
            await db.insert(sessions).values(s).onConflictDoNothing();
        }
    }
    if (Array.isArray(data.solves)) {
        for (const r of data.solves) {
            await db.insert(solveRecords).values(r).onConflictDoNothing();
            importedSolves++;
        }
    }
    if (Array.isArray(data.favorites)) {
        for (const f of data.favorites) {
            await db.insert(favorites).values(f).onConflictDoNothing();
        }
    }
    res.json({ imported: true, importedSolves });
});
