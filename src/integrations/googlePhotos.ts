import { supabase } from "./supabase/client";

export interface GooglePhotosMediaSource {
  id: string;
  displayName: string;
}

export interface GooglePhotosStatus {
  configured: boolean;
  connected: boolean;
  pendingAuthorization?: GooglePhotosAuthorization;
  displayName?: string;
  providerEmail?: string;
  settingsUri?: string;
  mediaSourcesSet: boolean;
  mediaSources: GooglePhotosMediaSource[];
}

export interface GooglePhotosAuthorization {
  attemptId: string;
  userCode: string;
  verificationUrl: string;
  intervalSeconds: number;
  expiresAt: string;
}

export interface GooglePhotosMediaItem {
  id: string;
  createTime?: string;
  mimeType: string;
  width?: number;
  height?: number;
  mediaToken: string;
}

type PhotosAction = "status" | "begin" | "poll" | "disconnect" | "mediaItems" | "image";

async function invokePhotos<T>(action: PhotosAction, input: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("google-photos", {
    body: { action, ...input },
  });
  if (error) {
    const context = "context" in error ? error.context : null;
    if (context instanceof Response) {
      const body = await context.json().catch(() => null) as { error?: string } | null;
      if (body?.error) throw new Error(body.error);
    }
    throw error;
  }
  if (!data) throw new Error("The Google Photos service returned no data");
  return data;
}

export function getGooglePhotosStatus(householdId: string) {
  return invokePhotos<GooglePhotosStatus>("status", { householdId });
}

export function beginGooglePhotosConnection(householdId: string) {
  return invokePhotos<GooglePhotosAuthorization>("begin", { householdId });
}

export function pollGooglePhotosConnection(householdId: string, attemptId: string) {
  return invokePhotos<
    | { state: "pending"; intervalSeconds: number }
    | { state: "expired" }
    | { state: "denied" }
    | ({ state: "connected" } & GooglePhotosStatus)
  >("poll", { householdId, attemptId });
}

export function disconnectGooglePhotos(householdId: string) {
  return invokePhotos<GooglePhotosStatus>("disconnect", { householdId });
}

export async function listGooglePhotosMediaPage(householdId: string, mediaSourceId?: string, pageToken?: string) {
  return invokePhotos<{ mediaItems: GooglePhotosMediaItem[]; nextPageToken?: string }>("mediaItems", {
    householdId,
    pageToken,
    ...(mediaSourceId ? { mediaSourceId } : {}),
  });
}

export async function listGooglePhotosMedia(householdId: string, mediaSourceId?: string) {
  return (await listGooglePhotosMediaPage(householdId, mediaSourceId)).mediaItems;
}

export async function loadGooglePhotosImage(householdId: string, mediaToken: string) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<Blob>("google-photos", {
    body: { action: "image", householdId, mediaToken },
  });
  if (error) throw error;
  if (!(data instanceof Blob)) throw new Error("The Google Photos service returned no image");
  return data;
}
