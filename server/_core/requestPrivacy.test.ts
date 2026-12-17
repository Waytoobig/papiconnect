import { describe, expect, it } from "vitest";
import { MAX_REQUEST_PHOTO_BYTES, MAX_REQUEST_PHOTOS, MIN_REQUEST_PHOTOS } from "../../shared/const";
import { isSupportedPhoto, isValidRequestPhotos, toPublicRequest, type PublicRequestRecord } from "./requestPrivacy";

describe("public request privacy", () => {
  it("only returns approved listing fields, not private contact or photo data", () => {
    const record = {
      id: 1,
      lookingFor: "Casual Dating",
      gender: "Woman",
      preferredGender: "Men",
      age: 30,
      desiredAge: null,
      desiredAgeMin: 25,
      desiredAgeMax: 40,
      location: "Abuja",
      offers: "Good company and conversation",
      description: "A short introduction",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      phone: "+2348000000000",
      photoData: "private-base64-photo",
      photoMimeType: "image/png",
      privacyConsentAt: new Date("2026-01-01T00:00:00.000Z"),
      status: "approved",
      reviewedAt: null,
    };

    const publicListing = toPublicRequest(record satisfies PublicRequestRecord);
    expect(publicListing).toEqual({
      id: 1,
      lookingFor: "Casual Dating",
      gender: "Woman",
      preferredGender: "Men",
      age: 30,
      desiredAgeMin: 25,
      desiredAgeMax: 40,
      location: "Abuja",
      offers: "Good company and conversation",
      description: "A short introduction",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    expect(publicListing).not.toHaveProperty("phone");
    expect(publicListing).not.toHaveProperty("photoData");
  });

  it("uses an existing single desired age for legacy requests", () => {
    const listing = toPublicRequest({
      id: 2,
      lookingFor: "Casual Dating",
      gender: "Woman",
      preferredGender: "Men",
      age: 30,
      desiredAge: 35,
      desiredAgeMin: null,
      desiredAgeMax: null,
      location: "Abuja",
      offers: null,
      description: "",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(listing.desiredAgeMin).toBe(35);
    expect(listing.desiredAgeMax).toBe(35);
  });

  it("accepts supported image signatures and rejects mismatched or unsupported files", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const webp = Buffer.from("RIFF0000WEBP", "ascii");

    expect(isSupportedPhoto(png, "image/png")).toBe(true);
    expect(isSupportedPhoto(jpeg, "image/jpeg")).toBe(true);
    expect(isSupportedPhoto(webp, "image/webp")).toBe(true);
    expect(isSupportedPhoto(png, "image/jpeg")).toBe(false);
    expect(isSupportedPhoto(Buffer.from("<svg/>"), "image/svg+xml")).toBe(false);
  });

  it("requires two to five valid photos per request", () => {
    const photo = { buffer: Buffer.from([0xff, 0xd8, 0xff]), mimetype: "image/jpeg" };

    expect(isValidRequestPhotos([photo])).toBe(false);
    expect(isValidRequestPhotos(Array(MIN_REQUEST_PHOTOS).fill(photo))).toBe(true);
    expect(isValidRequestPhotos(Array(MAX_REQUEST_PHOTOS).fill(photo))).toBe(true);
    expect(isValidRequestPhotos(Array(MAX_REQUEST_PHOTOS + 1).fill(photo))).toBe(false);
    expect(
      isValidRequestPhotos([
        photo,
        { buffer: Buffer.alloc(MAX_REQUEST_PHOTO_BYTES + 1), mimetype: "image/jpeg" },
      ]),
    ).toBe(false);
  });
});
