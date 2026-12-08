-- SQLite schema for the D1 database behind the tables API. Safe to run again on a fresh or current database.
-- A database made before 2026-12-08 20:30 UTC also needs: ALTER TABLE rooms ADD COLUMN name TEXT;
-- A database made before 2026-12-08 21:30 UTC also needs: ALTER TABLE entries ADD COLUMN kind TEXT;
CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, name TEXT);
CREATE TABLE IF NOT EXISTS members (room TEXT NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (room, uid));
CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, uid TEXT NOT NULL, type TEXT NOT NULL, t INTEGER NOT NULL, ml INTEGER, level INTEGER, note TEXT, kind TEXT);
CREATE INDEX IF NOT EXISTS entries_room ON entries (room, id);
CREATE TABLE IF NOT EXISTS photos (entry_id INTEGER PRIMARY KEY, room TEXT NOT NULL, jpeg BLOB NOT NULL);
-- Alcohol logged per table and clock hour (hour = unix ms / 3600000), as ml of vodka with the same pure alcohol.
-- Kept up to date by the Worker for the tournament.
CREATE TABLE IF NOT EXISTS hourly (room TEXT NOT NULL, hour INTEGER NOT NULL, ml INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (room, hour));
CREATE INDEX IF NOT EXISTS hourly_hour ON hourly (hour, ml);
-- "Наздраве" on an entry: one per person and entry.
CREATE TABLE IF NOT EXISTS cheers (entry_id INTEGER NOT NULL, room TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (entry_id, uid));
CREATE INDEX IF NOT EXISTS cheers_room ON cheers (room);
