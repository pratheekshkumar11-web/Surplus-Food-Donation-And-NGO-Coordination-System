import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import env from "../config/env.js";
import { AppError } from "../utils/AppError.js";

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

/**
 * Inspect binary file magic bytes so spoofed MIME types or renamed scripts
 * are rejected before touching disk.
 */
export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: ".jpg", mimeType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: ".png", mimeType: "image/png" };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: ".webp", mimeType: "image/webp" };
  }

  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
      return cb(
        AppError.badRequest(
          "Only JPEG, PNG, and WEBP food images are allowed",
          "INVALID_IMAGE_TYPE"
        )
      );
    }
    return cb(null, true);
  },
});

/**
 * Parse multipart/form-data (with optional single `image` file) only when
 * Content-Type is multipart; JSON requests pass straight through.
 */
export function handleOptionalDonationImageUpload(req, res, next) {
  if (!req.is("multipart/form-data")) {
    return next();
  }

  return upload.single("image")(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(
            AppError.badRequest(
              "Food image must be 5 MB or smaller",
              "IMAGE_TOO_LARGE"
            )
          );
        }
        return next(
          AppError.badRequest(
            `Image upload error: ${err.message}`,
            "INVALID_IMAGE_UPLOAD"
          )
        );
      }
      return next(err);
    }

    if (req.file) {
      const detected = detectImageFormat(req.file.buffer);
      if (!detected) {
        return next(
          AppError.badRequest(
            "Uploaded file content does not match a valid JPEG, PNG, or WEBP image",
            "INVALID_IMAGE_CONTENT"
          )
        );
      }
      req.validatedImage = {
        ...detected,
        buffer: req.file.buffer,
        originalName: path.basename(req.file.originalname || "food-image"),
      };
    }

    return next();
  });
}

/**
 * Persist a validated image buffer to backend/uploads/donations/ using a
 * randomized UUID filename (never trusting user filenames).
 */
export async function saveValidatedDonationImage(validatedImage) {
  if (!validatedImage) {
    return null;
  }

  const donationsDir = path.join(env.uploadsDir, "donations");
  await fs.promises.mkdir(donationsDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}${validatedImage.ext}`;
  const fullPath = path.join(donationsDir, fileName);
  await fs.promises.writeFile(fullPath, validatedImage.buffer);

  return {
    imageUrl: `/uploads/donations/${fileName}`,
    imageMimeType: validatedImage.mimeType,
    imageOriginalName: validatedImage.originalName,
  };
}

/**
 * Clean up an uploaded donation image file if a database transaction fails or
 * when an image is replaced.
 */
export async function deleteDonationImageFile(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith("/uploads/donations/")) {
    return;
  }

  const fileName = path.basename(imageUrl);
  const fullPath = path.join(env.uploadsDir, "donations", fileName);
  try {
    await fs.promises.unlink(fullPath);
  } catch {
    // Ignore missing files during cleanup
  }
}
