"use client";

import { getCloudinaryUploadSignatureAction } from "@/actions/upload";

export type CloudinaryResourceType = "image" | "video";

/**
 * Uploads a single File or base64 data URL directly from the browser to Cloudinary
 * using a short-lived server-generated signature, bypassing Server Action body limits.
 */
export async function uploadFileDirectlyToCloudinary(
  fileOrDataUrl: File | string,
  folder: string,
  resourceType: CloudinaryResourceType = "image",
): Promise<string> {
  const sigRes = await getCloudinaryUploadSignatureAction(folder);
  if (!sigRes.success || !sigRes.cloudName || !sigRes.apiKey) {
    throw new Error(
      sigRes.error || `Failed to authenticate Cloudinary ${resourceType} upload.`,
    );
  }

  const formData = new FormData();
  formData.append("file", fileOrDataUrl);
  formData.append("api_key", sigRes.apiKey);
  formData.append("timestamp", String(sigRes.timestamp));
  formData.append("signature", sigRes.signature);
  formData.append("folder", sigRes.folder);

  const uploadRes = await fetch(
    `https://api.cloudinary.com/v1_1/${sigRes.cloudName}/${resourceType}/upload`,
    {
      method: "POST",
      body: formData,
    },
  );

  const data = await uploadRes.json();
  if (!uploadRes.ok || !data.secure_url) {
    throw new Error(
      data.error?.message || `Failed to upload ${resourceType} to Cloudinary.`,
    );
  }

  return data.secure_url as string;
}

/**
 * Uploads any pending base64 data:image/* entries in an image URL array directly to Cloudinary.
 * Already-hosted URLs are preserved in place.
 */
export async function uploadImagesToCloudinary(
  images: string[],
  folder: string,
  onProgress?: (message: string) => void,
): Promise<string[]> {
  const finalImages = [...images];
  const pendingCount = finalImages.filter((img) =>
    img.startsWith("data:image/"),
  ).length;
  let uploadedCount = 0;

  for (let i = 0; i < finalImages.length; i++) {
    const img = finalImages[i];
    if (img.startsWith("data:image/")) {
      uploadedCount++;
      onProgress?.(
        `Uploading image ${uploadedCount} of ${pendingCount} to Cloudinary...`,
      );
      finalImages[i] = await uploadFileDirectlyToCloudinary(img, folder, "image");
    }
  }

  return finalImages;
}

/**
 * Uploads any pending local File objects (keyed by blob: preview URL) directly to Cloudinary,
 * preserving external video links (YouTube, Instagram Reels, existing Cloudinary URLs).
 */
export async function uploadVideosToCloudinary(
  videos: string[],
  pendingFiles: Map<string, File>,
  folder: string,
  onProgress?: (message: string) => void,
): Promise<string[]> {
  const finalVideos = [...videos];
  const totalPending = finalVideos.filter((v) => pendingFiles.has(v)).length;
  let uploadedCount = 0;

  for (let i = 0; i < finalVideos.length; i++) {
    const vUrl = finalVideos[i];
    const pendingFile = pendingFiles.get(vUrl);
    if (pendingFile) {
      uploadedCount++;
      onProgress?.(
        `Uploading video ${uploadedCount} of ${totalPending} to Cloudinary...`,
      );
      finalVideos[i] = await uploadFileDirectlyToCloudinary(
        pendingFile,
        folder,
        "video",
      );
    }
  }

  return finalVideos;
}
