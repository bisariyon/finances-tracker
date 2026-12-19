import { revalidatePath, revalidateTag, updateTag } from "next/cache";

export const CACHE_REVALIDATE_SECONDS = 3600;

export const ALL_APP_PATHS = [
  "/",
  "/dashboard",
  "/transactions",
  "/accounts",
  "/categories",
  "/analytics",
  "/monthly-balances",
  "/settings",
] as const;

export function userCacheTags(userId: string) {
  return {
    accounts: `accounts:${userId}`,
    categories: `categories:${userId}`,
    merchants: `merchants:${userId}`,
    transactions: `transactions:${userId}`,
  };
}

/**
 * Immediate read-your-own-writes cache invalidation for Server Actions.
 */
export function invalidateTagsAndPaths(tags: string[], paths: readonly string[]) {
  for (const tag of tags) {
    updateTag(tag);
  }
  for (const path of paths) {
    revalidatePath(path);
  }
}

/**
 * Immediate cache invalidation for Route Handlers (where updateTag cannot be called).
 */
export function revalidateTagsFromRoute(tags: string[], paths: readonly string[]) {
  for (const tag of tags) {
    revalidateTag(tag, { expire: 0 });
  }
  for (const path of paths) {
    revalidatePath(path);
  }
}
