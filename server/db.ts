import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import path from "path";
import { InsertRequest, InsertRequestPhoto, InsertUser, requestPhotos, requests, users } from "../drizzle/schema";
import { ENV } from './_core/env';

// The managed database closes a connection after about 340 seconds without
// traffic, and TCP keep-alive does not prevent it. Keep this pool when changing
// the file: it closes idle connections first, so a request after a quiet period
// does not pick up a connection the server already dropped.
const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);

function isConnectionLost(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}

function isReadStatement(query: unknown): boolean {
  const sql = typeof query === "string" ? query : (query as { sql?: unknown } | null)?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}

function createDb(uri: string) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS,
  });

  // Retry a read once on another connection when its connection was lost.
  // Writes are not retried: a lost connection cannot tell whether they applied.
  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (...args: unknown[]) => Promise<unknown>;
    const runWithRetry = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }

  return drizzle(pool);
}

let _db: ReturnType<typeof createDb> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function migrateDbIfConfigured(): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL is configured but the database could not be initialized");
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
}

function getAffectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  const affectedRows = (header as { affectedRows?: unknown } | null)?.affectedRows;
  return typeof affectedRows === "number" ? affectedRows : 0;
}

function isDuplicateEntryError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const candidate = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062) return true;
    current = candidate.cause;
  }
  return false;
}

function safeDbErrorCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const candidate = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (typeof candidate.code === "string" && /^[A-Z0-9_]{1,40}$/.test(candidate.code)) {
      return candidate.code;
    }
    if (typeof candidate.errno === "number" && Number.isInteger(candidate.errno)) {
      return `ERRNO_${candidate.errno}`;
    }
    current = candidate.cause;
  }
  return "UNKNOWN";
}

function buildUserWrite(user: InsertUser): {
  values: InsertUser;
  updateSet: Record<string, unknown>;
} {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const values: InsertUser = {
    openId: user.openId,
  };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod", "teamRole"] as const;
  type TextField = (typeof textFields)[number];

  const assignNullable = (field: TextField) => {
    const value = user[field];
    if (value === undefined) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  };

  textFields.forEach(assignNullable);

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = 'admin';
    updateSet.role = 'admin';
  }

  if (!values.lastSignedIn) {
    values.lastSignedIn = new Date();
  }

  if (Object.keys(updateSet).length === 0) {
    updateSet.lastSignedIn = new Date();
  }

  return { values, updateSet };
}

export async function upsertUser(user: InsertUser): Promise<void> {
  const { values, updateSet } = buildUserWrite(user);
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }

  try {
    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error(`[Database] Failed to upsert user (${safeDbErrorCode(error)})`);
    throw error;
  }
}

// First-time JWT/Preview sync: insert only when absent so a concurrent OAuth or
// first sync on another instance is never overwritten.
export async function createUserIfAbsent(
  user: InsertUser,
): Promise<{ inserted: boolean }> {
  const { values } = buildUserWrite(user);
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  try {
    await db.insert(users).values(values);
    return { inserted: true };
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      return { inserted: false };
    }
    console.error(`[Database] Failed to create user (${safeDbErrorCode(error)})`);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// Conditional role update: called only when teamRole changes or 401 clears it,
// so unchanged refreshes never write DB or invalidate other instances' TTL.
// The existing unique openId bounds this update to at most one row.
export async function updateUserTeamRole(
  openId: string,
  expectedRole: string | null,
  teamRole: string | null,
  lastSignedIn: Date,
): Promise<{ updated: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db.update(users).set({ teamRole, lastSignedIn }).where(and(
    eq(users.openId, openId),
    expectedRole === null ? isNull(users.teamRole) : eq(users.teamRole, expectedRole),
  ));
  return { updated: getAffectedRows(result) === 1 };
}

async function getRequiredDb() {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  return db;
}

export async function createRequest(
  request: InsertRequest,
  photos: Pick<InsertRequestPhoto, "photoData" | "photoMimeType">[],
): Promise<void> {
  const db = await getRequiredDb();
  await db.transaction(async tx => {
    const [{ id: requestId }] = await tx.insert(requests).values(request).$returningId();
    await tx.insert(requestPhotos).values(photos.map(photo => ({ ...photo, requestId })));
  });
}

export async function listApprovedRequests() {
  const db = await getRequiredDb();
  return db
    .select({
      id: requests.id,
      lookingFor: requests.lookingFor,
      gender: requests.gender,
      preferredGender: requests.preferredGender,
      age: requests.age,
      desiredAge: requests.desiredAge,
      desiredAgeMin: requests.desiredAgeMin,
      desiredAgeMax: requests.desiredAgeMax,
      location: requests.location,
      offers: requests.offers,
      description: requests.description,
      createdAt: requests.createdAt,
    })
    .from(requests)
    .where(eq(requests.status, "approved"))
    .orderBy(desc(requests.createdAt))
    .limit(200);
}

export async function listRequestsForAdmin() {
  const db = await getRequiredDb();
  const records = await db
    .select({
      id: requests.id,
      lookingFor: requests.lookingFor,
      gender: requests.gender,
      preferredGender: requests.preferredGender,
      age: requests.age,
      desiredAge: requests.desiredAge,
      desiredAgeMin: requests.desiredAgeMin,
      desiredAgeMax: requests.desiredAgeMax,
      location: requests.location,
      offers: requests.offers,
      description: requests.description,
      phone: requests.phone,
      privacyConsentAt: requests.privacyConsentAt,
      status: requests.status,
      createdAt: requests.createdAt,
    })
    .from(requests)
    .orderBy(desc(requests.createdAt))
    .limit(200);
  if (records.length === 0) return [];

  const photoCounts = await db
    .select({ requestId: requestPhotos.requestId, count: count() })
    .from(requestPhotos)
    .where(inArray(requestPhotos.requestId, records.map(record => record.id)))
    .groupBy(requestPhotos.requestId);
  const countsByRequestId = new Map(photoCounts.map(row => [row.requestId, row.count]));
  return records.map(({ desiredAge, desiredAgeMin, desiredAgeMax, ...record }) => ({
    ...record,
    desiredAgeMin: desiredAgeMin ?? desiredAge,
    desiredAgeMax: desiredAgeMax ?? desiredAge,
    photoCount: countsByRequestId.get(record.id) ?? 0,
  }));
}

export async function getRequestPhoto(id: number, photoIndex: number) {
  const db = await getRequiredDb();
  const [record] = await db
    .select({ photoData: requestPhotos.photoData, photoMimeType: requestPhotos.photoMimeType })
    .from(requestPhotos)
    .where(eq(requestPhotos.requestId, id))
    .orderBy(asc(requestPhotos.id))
    .limit(1)
    .offset(photoIndex);
  return record;
}

export async function setRequestStatus(
  id: number,
  status: "approved" | "rejected",
): Promise<boolean> {
  const db = await getRequiredDb();
  const result = await db
    .update(requests)
    .set({ status, reviewedAt: new Date() })
    .where(eq(requests.id, id));
  return getAffectedRows(result) === 1;
}

export async function deleteRequest(id: number): Promise<boolean> {
  const db = await getRequiredDb();
  const result = await db.delete(requests).where(eq(requests.id, id));
  return getAffectedRows(result) === 1;
}
