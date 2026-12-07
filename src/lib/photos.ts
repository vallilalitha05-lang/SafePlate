export type PhotoBucket = "inspection-photos" | "remediation-evidence";

/** The part of a Supabase client this needs, so any client instance fits. */
type StorageClient = { storage: { from(bucket: string): { remove(paths: string[]): PromiseLike<unknown> } } };

/**
 * Deletes photos that were uploaded for a submission that then failed, so no
 * unused files are left in storage. Storage policies only allow deleting a
 * photo in the uploader's own folder that no saved record refers to. A failed
 * clean-up is ignored: the person still sees the original error.
 */
export async function removeUnusedPhotos(supabase: StorageClient, bucket: PhotoBucket, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(bucket).remove(paths);
  } catch {
    // Best effort only.
  }
}
