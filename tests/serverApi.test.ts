import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express, { Express } from 'express';
import { EventEmitter } from 'events';
import path from 'path';
import fs from 'fs';

const tmpDb = path.resolve(process.cwd(), 'data', `test_${Date.now()}.db`);
process.env.RUBIK_DB_PATH = tmpDb;

async function callApp(
  app: Express,
  method: string,
  url: string,
  body?: unknown
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req: any = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { 'content-type': 'application/json' };
    req.body = body;
    req.query = {};
    req.params = {};
    req.socket = {};
    req.connection = {};

    const resHeaders: Record<string, string> = {};
    let chunks = '';
    const res: any = new EventEmitter();
    res.statusCode = 200;
    res.setHeader = (k: string, v: string) => {
      resHeaders[k.toLowerCase()] = String(v);
    };
    res.getHeader = (k: string) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k: string) => {
      delete resHeaders[k.toLowerCase()];
    };
    res.status = (code: number) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data: unknown) => {
      resolve({ status: res.statusCode, body: data });
      return res;
    };
    res.send = (data: unknown) => {
      if (typeof data === 'string') chunks += data;
      resolve({ status: res.statusCode, body: chunks || data });
      return res;
    };
    res.end = (data?: unknown) => {
      if (typeof data === 'string') chunks += data;
      resolve({ status: res.statusCode, body: chunks });
      return res;
    };

    (app as any)(req, res, (err?: Error) => {
      if (err) reject(err);
      else resolve({ status: 404, body: { error: 'Not found' } });
    });
  });
}

describe('Express + SQLite Persistence & Validation API', () => {
  let app: Express;

  beforeAll(async () => {
    const { apiRouter } = await import('@server/routes/api');
    app = express();
    app.use('/api', apiRouter);
  });

  afterAll(async () => {
    const { sqlite } = await import('@server/database/db');
    sqlite.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(tmpDb + suffix)) fs.unlinkSync(tmpDb + suffix);
    }
  });

  it('persists sessions, solves, notes, SRS training, algorithm meta, and rejects invalid inputs', async () => {
    const health = await callApp(app, 'GET', '/api/health');
    expect(health.status).toBe(200);

    // Input validation checks (7x7 unsupported)
    const badSolve = await callApp(app, 'POST', '/api/solves', {
      puzzle: '7x7',
      rawTimeMs: 1000,
    });
    expect(badSolve.status).toBe(400);

    // 5x5 and Megaminx valid solves & default sessions
    const solve5 = await callApp(app, 'POST', '/api/solves', {
      puzzle: '5x5',
      sessionId: 'default-5x5',
      scramble: 'Rw Uw Fw',
      rawTimeMs: 68500,
      penalty: 'OK',
    });
    expect(solve5.status).toBe(201);

    const solveMega = await callApp(app, 'POST', '/api/solves', {
      puzzle: 'megaminx',
      sessionId: 'default-megaminx',
      scramble: "R++ D-- U'",
      rawTimeMs: 74200,
      penalty: 'OK',
    });
    expect(solveMega.status).toBe(201);

    const protectDefaultSess = await callApp(app, 'DELETE', '/api/sessions/default-3x3');
    expect(protectDefaultSess.status).toBe(400);

    // Valid solve + note update
    const created = await callApp(app, 'POST', '/api/solves', {
      puzzle: '3x3',
      sessionId: 'default-3x3',
      scramble: "R U R' U'",
      rawTimeMs: 9500,
      penalty: 'OK',
    });
    expect(created.status).toBe(201);

    const patched = await callApp(app, 'PATCH', `/api/solves/${created.body.id}`, {
      penalty: '+2',
      notes: 'Great F2L lookahead',
    });
    expect(patched.body.effectiveTimeMs).toBe(11500);
    expect(patched.body.notes).toBe('Great F2L lookahead');

    // Algorithm metadata
    const metaPut = await callApp(app, 'PUT', '/api/algorithms/meta/pll-t', {
      isLearned: true,
      notes: 'Fingertrick U2 with left',
    });
    expect(metaPut.status).toBe(200);
    expect(metaPut.body.isLearned).toBe(true);

    // SRS Training attempt
    const tr = await callApp(app, 'POST', '/api/training', {
      puzzle: '3x3',
      mode: '3x3-pll-full',
      caseId: 'pll-t',
      success: true,
      timeMs: 1450,
    });
    expect(tr.status).toBe(201);
    expect(tr.body.intervalDays).toBeGreaterThan(0);

    // Export CSV & JSON
    const csv = await callApp(app, 'GET', '/api/export/csv');
    expect(String(csv.body)).toContain(created.body.id);
    expect(String(csv.body)).toContain('Great F2L lookahead');

    const jsonExport = await callApp(app, 'GET', '/api/export/json');
    expect(jsonExport.body.solves.some((s: { id: string }) => s.id === created.body.id)).toBe(true);
    expect(jsonExport.body.algorithmMeta.some((m: { algId: string }) => m.algId === 'pll-t')).toBe(true);
  });
});
