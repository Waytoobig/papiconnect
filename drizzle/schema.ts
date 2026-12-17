import { index, int, mediumtext, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  /** Current Manus team role, separate from this site's role. */
  teamRole: varchar("teamRole", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const requests = mysqlTable("requests", {
  id: int("id").autoincrement().primaryKey(),
  lookingFor: varchar("lookingFor", { length: 40 }).notNull(),
  gender: varchar("gender", { length: 40 }).notNull(),
  preferredGender: varchar("preferredGender", { length: 40 }).notNull(),
  age: int("age").notNull(),
  desiredAge: int("desiredAge"),
  desiredAgeMin: int("desiredAgeMin"),
  desiredAgeMax: int("desiredAgeMax"),
  location: varchar("location", { length: 80 }).notNull(),
  offers: text("offers"),
  description: text("description").notNull(),
  phone: varchar("phone", { length: 30 }).notNull(),
  privacyConsentAt: timestamp("privacyConsentAt").notNull(),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  reviewedAt: timestamp("reviewedAt"),
});

export const requestPhotos = mysqlTable(
  "request_photos",
  {
    id: int("id").autoincrement().primaryKey(),
    requestId: int("requestId")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    photoData: mediumtext("photoData").notNull(),
    photoMimeType: varchar("photoMimeType", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("request_photos_request_id_idx").on(table.requestId)],
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type RequestRecord = typeof requests.$inferSelect;
export type InsertRequest = typeof requests.$inferInsert;
export type RequestPhotoRecord = typeof requestPhotos.$inferSelect;
export type InsertRequestPhoto = typeof requestPhotos.$inferInsert;
