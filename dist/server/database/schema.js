import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
export const sessions = sqliteTable('sessions', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    puzzle: text('puzzle').notNull(),
    createdAt: integer('created_at').notNull(),
});
export const solveRecords = sqliteTable('solve_records', {
    id: text('id').primaryKey(),
    puzzle: text('puzzle').notNull(),
    sessionId: text('session_id').notNull(),
    scramble: text('scramble').notNull(),
    rawTimeMs: integer('raw_time_ms').notNull(),
    penalty: text('penalty').notNull(), // 'OK' | '+2' | 'DNF'
    effectiveTimeMs: integer('effective_time_ms'), // null for DNF
    notes: text('notes'),
    createdAt: integer('created_at').notNull(),
});
export const scrambles = sqliteTable('scrambles', {
    id: text('id').primaryKey(),
    puzzle: text('puzzle').notNull(),
    scramble: text('scramble').notNull(),
    createdAt: integer('created_at').notNull(),
});
export const preferences = sqliteTable('preferences', {
    id: text('id').primaryKey(),
    dataJson: text('data_json').notNull(),
    updatedAt: integer('updated_at').notNull(),
});
export const favorites = sqliteTable('favorites', {
    algId: text('alg_id').primaryKey(),
    puzzle: text('puzzle').notNull(),
    createdAt: integer('created_at').notNull(),
});
export const algorithmMeta = sqliteTable('algorithm_meta', {
    algId: text('alg_id').primaryKey(),
    isLearned: integer('is_learned').notNull(), // 0 or 1
    notes: text('notes'),
    updatedAt: integer('updated_at').notNull(),
});
export const trainingProgress = sqliteTable('training_progress', {
    id: text('id').primaryKey(),
    puzzle: text('puzzle').notNull(),
    mode: text('mode').notNull(),
    caseId: text('case_id').notNull(),
    attempts: integer('attempts').notNull(),
    successes: integer('successes').notNull(),
    mistakeCount: integer('mistake_count').notNull(),
    bestTimeMs: integer('best_time_ms'),
    avgTimeMs: integer('avg_time_ms'),
    easeFactor: real('ease_factor').notNull(),
    intervalDays: real('interval_days').notNull(),
    nextReviewAt: integer('next_review_at').notNull(),
    lastPracticedAt: integer('last_practiced_at').notNull(),
});
