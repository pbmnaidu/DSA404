// src/lib/profileService.ts
// Unified adapter over the active Firestore profile architecture:
//   - users/{uid}                 (public profile fields)
//   - users/{uid}/private/profile (owner-only fields: notes, email)
//   - usernames/{username}        (unique shareable slug index)
//
// Do NOT create a separate competing `profiles/{uid}` collection.

import {
  loadUserProfile,
  loadOwnerProfile,
  saveUserProfile,
  resolveProfileIdentifier,
  type UserProfile,
} from "./db";
import { auth } from "@/integrations/firebase/client";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_INPUT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

// ─── Image validation & compression ───────────────────────────────────────────

export function validateProfileImageFile(
  file: File,
  maxBytes = MAX_INPUT_IMAGE_BYTES
): string | null {
  if (!file) return "No file selected.";
  if (!file.type || !ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    return "Unsupported file type. Please upload a JPEG, PNG, WebP, or GIF image.";
  }
  if (file.size <= 0) {
    return "The selected file is empty.";
  }
  if (file.size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(0);
    return `Image is too large. Please select an image under ${mb} MB.`;
  }
  return null;
}

/**
 * Validates and compresses an image File to a JPEG data-URL (≤ maxSizeKB by default).
 */
export async function compressImageToDataURL(
  file: File,
  maxSizeKB = 50,
  maxDim = 200
): Promise<string> {
  const validationError = validateProfileImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result;
      if (typeof result !== "string") {
        reject(new Error("Could not read image data."));
        return;
      }

      const img = new Image();
      img.onload = () => {
        if (!img.width || !img.height) {
          reject(new Error("Invalid image dimensions."));
          return;
        }
        const canvas = document.createElement("canvas");
        const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas compression is unavailable in this browser."));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Start at quality 0.7, step down until under maxSizeKB
        let quality = 0.7;
        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        const maxLength = maxSizeKB * 1024 * 1.37;
        while (dataUrl.length > maxLength && quality > 0.1) {
          quality = Math.max(0.1, Number((quality - 0.05).toFixed(2)));
          dataUrl = canvas.toDataURL("image/jpeg", quality);
          if (quality <= 0.1) break;
        }
        if (dataUrl.length > maxLength * 1.5) {
          reject(new Error("Could not compress image small enough. Please choose a smaller image."));
          return;
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Failed to decode image file."));
      img.src = result;
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

// ─── Unified Firestore helpers (delegating to src/lib/db.ts) ──────────────────

export async function getProfile(
  uid: string
): Promise<(Partial<UserProfile> & { uid: string }) | null> {
  if (!uid?.trim()) return null;
  const isOwner = auth.currentUser?.uid === uid;
  const profile = isOwner ? await loadOwnerProfile(uid) : await loadUserProfile(uid);
  if (!profile || Object.keys(profile).length === 0) return null;

  // Enforce privacy even on direct UID reads when caller is not the owner.
  if (!isOwner && profile.isPublic === false) {
    return null;
  }

  return { uid, ...profile };
}

export async function upsertProfile(
  uid: string,
  data: Partial<UserProfile>
): Promise<void> {
  if (!uid?.trim()) {
    throw new Error("A valid user ID is required to update a profile.");
  }
  await saveUserProfile(uid, data);
}

/**
 * Look up a profile by username slug or legacy UID while strictly enforcing
 * privacy settings. Direct UID lookups NEVER bypass `isPublic === false`.
 */
export async function getProfileBySlug(
  slug: string
): Promise<(Partial<UserProfile> & { uid: string }) | null> {
  const cleaned = slug?.trim();
  if (!cleaned) return null;

  const uid = await resolveProfileIdentifier(cleaned);
  if (!uid) return null;

  const isOwner = auth.currentUser?.uid === uid;
  const profile = isOwner ? await loadOwnerProfile(uid) : await loadUserProfile(uid);
  if (!profile || Object.keys(profile).length === 0) return null;

  // Strictly block private profiles for non-owner callers — even on direct UID access.
  if (!isOwner && profile.isPublic === false) {
    return null;
  }

  return { uid, ...profile };
}
