import type { RequestRecord } from "../../drizzle/schema";
import { MAX_REQUEST_PHOTO_BYTES, MAX_REQUEST_PHOTOS, MIN_REQUEST_PHOTOS } from "../../shared/const";

export type PublicRequestRecord = Pick<
  RequestRecord,
  | "id"
  | "lookingFor"
  | "gender"
  | "preferredGender"
  | "age"
  | "desiredAge"
  | "desiredAgeMin"
  | "desiredAgeMax"
  | "location"
  | "offers"
  | "description"
  | "createdAt"
>;

export const SUPPORTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type SupportedPhotoType = (typeof SUPPORTED_PHOTO_TYPES)[number];
export type UploadedRequestPhoto = { buffer: Buffer; mimetype: string };

export function isSupportedPhotoType(mimeType: string): mimeType is SupportedPhotoType {
  return SUPPORTED_PHOTO_TYPES.some(type => type === mimeType);
}

export function toPublicRequest(record: PublicRequestRecord) {
  return {
    id: record.id,
    lookingFor: record.lookingFor,
    gender: record.gender,
    preferredGender: record.preferredGender,
    age: record.age,
    desiredAgeMin: record.desiredAgeMin ?? record.desiredAge,
    desiredAgeMax: record.desiredAgeMax ?? record.desiredAge,
    location: record.location,
    offers: record.offers,
    description: record.description,
    createdAt: record.createdAt,
  };
}

export function isSupportedPhoto(
  data: Buffer,
  mimeType: string,
): mimeType is SupportedPhotoType {
  if (!isSupportedPhotoType(mimeType)) return false;
  if (mimeType === "image/jpeg") {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return data.length >= 8 &&
      data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === "image/webp") {
    return data.length >= 12 &&
      data.toString("ascii", 0, 4) === "RIFF" &&
      data.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

export function isValidRequestPhotos(files: readonly UploadedRequestPhoto[]): boolean {
  return (
    files.length >= MIN_REQUEST_PHOTOS &&
    files.length <= MAX_REQUEST_PHOTOS &&
    files.every(
      file =>
        file.buffer.length <= MAX_REQUEST_PHOTO_BYTES &&
        isSupportedPhoto(file.buffer, file.mimetype),
    )
  );
}
