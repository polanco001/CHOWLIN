import AsyncStorage from "@react-native-async-storage/async-storage";

export type SavedAddress = {
  id: string;
  label: string;
  address: string;
  zone: string;
};

function storageKey(userId?: string | null): string {
  return `@chowlin_saved_addresses${userId ? `:${userId}` : ""}`;
}

export async function loadSavedAddresses(
  userId?: string | null,
): Promise<SavedAddress[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is SavedAddress =>
        !!item &&
        typeof item.id === "string" &&
        typeof item.label === "string" &&
        typeof item.address === "string" &&
        typeof item.zone === "string",
    );
  } catch {
    return [];
  }
}

export async function saveSavedAddresses(
  userId: string | null | undefined,
  addresses: SavedAddress[],
): Promise<void> {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(addresses));
}
