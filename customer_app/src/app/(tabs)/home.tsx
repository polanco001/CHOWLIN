import SettingsModal from "@/components/SettingsModal";
import VendorDetailModal from "@/components/VendorDetailModal";
import { useAuth } from "@/context/AuthContext";
import { Ad, api, API_BASE_URL, Vendor, Zone } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ZONE_STORAGE_KEY = "@chowlin_customer_zone";
const DEFAULT_ZONE = "Eziobodo";

const { width: SCREEN_W } = Dimensions.get("window");
const H_PAD = 20;
const GAP = 12;
const BANNER_W = SCREEN_W - H_PAD * 2;
const SNAP = BANNER_W + GAP;

const CATEGORIES = [
  {
    name: "Rice",
    image: "https://images.unsplash.com/photo-1604329760661-e71dc83f8f26?w=200",
  },
  {
    name: "Soup",
    image: "https://images.unsplash.com/photo-1547592180-85f173990554?w=200",
  },
  {
    name: "Swallow",
    image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=200",
  },
  {
    name: "Snacks",
    image: "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=200",
  },
  {
    name: "Breakfast",
    image: "https://images.unsplash.com/photo-1525351484163-7529414344d8?w=200",
  },
];

function resolveUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (url.startsWith("http")) return url;

  return `${API_BASE_URL.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

export default function HomeScreen() {
  const { theme } = useTheme();
  const { user, token, updateUser } = useAuth();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme);

  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [adsFailed, setAdsFailed] = useState(false);
  const [zonesError, setZonesError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [zone, setZone] = useState(DEFAULT_ZONE);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [zonePickerOpen, setZonePickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Prevent requests from an old screen visit or an older refresh
  // from overwriting newer data.
  const isFocusedRef = useRef(false);
  const contentRequestRef = useRef(0);

  const firstName = user?.name?.split(" ")[0] ?? "Hii";
  const initial = user?.name?.charAt(0)?.toUpperCase() ?? "?";

  /**
   * Load vendors and ads at the same time.
   *
   * Each result updates the screen independently, so the app does not
   * have to wait for ads before displaying vendors, or vice versa.
   */
  const load = useCallback(async () => {
    const requestId = ++contentRequestRef.current;

    const isCurrentRequest = () =>
      isFocusedRef.current && requestId === contentRequestRef.current;

    setError("");

    const vendorsTask = (async () => {
      try {
        const vendorsRes = await api.getVendors();

        if (!isCurrentRequest()) return;

        if (vendorsRes.success) {
          setVendors(
            vendorsRes.data.vendors.filter(
              (vendor) => vendor.isVerified !== false,
            ),
          );
        } else {
          setVendors([]);
          setError(vendorsRes.message ?? "Could not load vendors.");
        }
      } catch {
        if (!isCurrentRequest()) return;

        setVendors([]);
        setError("Could not load vendors.");
      }
    })();

    const adsTask = (async () => {
      try {
        const adsRes = await api.getAds();

        if (!isCurrentRequest()) return;

        if (adsRes.success) {
          setAds(adsRes.data.ads);
          setAdsFailed(false);
        } else {
          setAds([]);
          setAdsFailed(true);
        }
      } catch {
        if (!isCurrentRequest()) return;

        setAds([]);
        setAdsFailed(true);
      }
    })();

    await Promise.all([vendorsTask, adsTask]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      isFocusedRef.current = true;

      const initializeZones = async () => {
        try {
          const [storedZone, zonesRes] = await Promise.all([
            AsyncStorage.getItem(ZONE_STORAGE_KEY),
            api.getZones(),
          ]);

          if (!active) return;

          if (zonesRes.success) {
            const availableZones = zonesRes.data.zones;

            setZones(availableZones);
            setZonesError(false);

            const savedZone = availableZones.find(
              (item) =>
                item.id === user?.lastZone ||
                item.name.toLowerCase() === storedZone?.trim().toLowerCase(),
            );

            if (savedZone) {
              setZone(savedZone.name);
            } else if (storedZone?.trim()) {
              setZone(storedZone.trim());
            } else {
              setZone(DEFAULT_ZONE);
            }
          } else {
            setZones([]);
            setZonesError(true);

            if (storedZone?.trim()) {
              setZone(storedZone.trim());
            } else {
              setZone(DEFAULT_ZONE);
            }
          }
        } catch {
          if (!active) return;

          setZones([]);
          setZonesError(true);
          setError("Could not initialize the home screen.");
        }
      };

      const initialize = async () => {
        setLoading(true);

        try {
          // Zones and local storage now load alongside vendors and ads.
          await Promise.all([initializeZones(), load()]);
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      };

      void initialize();

      return () => {
        active = false;
        isFocusedRef.current = false;

        // Invalidate any content request still running after leaving Home.
        contentRequestRef.current += 1;
      };
    }, [load, user?.lastZone, reloadKey]),
  );

  const onRefresh = async () => {
    setRefreshing(true);

    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return vendors;

    return vendors.filter(
      (vendor) =>
        vendor.name.toLowerCase().includes(query) ||
        vendor.zone.toLowerCase().includes(query) ||
        (vendor.tags ?? []).some((tag) => tag.toLowerCase().includes(query)),
    );
  }, [vendors, searchQuery]);

  const recommended = useMemo(() => {
    const normalizedZone = zone.trim().toLowerCase();

    return vendors
      .filter((vendor) => vendor.zone.trim().toLowerCase() === normalizedZone)
      .sort((a, b) => Number(b.isPopular) - Number(a.isPopular))
      .slice(0, 8);
  }, [vendors, zone]);

  const searching = searchQuery.trim().length > 0;

  // The list under the banners: search results while the person is
  // searching, vendors in their zone otherwise, and every vendor when
  // their zone has none, so the screen is never silently empty.
  const railVendors = searching
    ? filtered
    : recommended.length > 0
      ? recommended
      : vendors.slice(0, 12);

  const railTitle = searching
    ? "SEARCH RESULTS"
    : recommended.length > 0
      ? "POPULAR NEAR YOU"
      : "ALL VENDORS";

  const handleZonePicked = async (selectedZone: Zone) => {
    setZone(selectedZone.name);
    setZonePickerOpen(false);

    try {
      await AsyncStorage.setItem(ZONE_STORAGE_KEY, selectedZone.name);
    } catch {
      setError("Could not save your selected delivery zone.");
    }

    if (!token) return;

    const result = await api.updateProfile(
      {
        default_zone_id: selectedZone.id,
      },
      token,
    );

    if (result.success) {
      updateUser({
        lastZone: selectedZone.id,
      });
    } else {
      setError(result.message ?? "Could not update your delivery zone.");
    }
  };

  const selectedVendor =
    vendors.find((vendor) => vendor._id === selectedVendorId) ?? null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>
              {new Date().getHours() < 12
                ? "Morning"
                : new Date().getHours() < 17
                  ? "Afternoon"
                  : "Evening"}
              , {firstName}
            </Text>

            <Text style={styles.headerPrompt}>
              Hungry? Let's find{"\n"}something good.
            </Text>
          </View>

          <View style={styles.avatarWrap}>
            <Pressable
              style={styles.avatarBtn}
              onPress={() => router.navigate("/(tabs)/more")}
            >
              {user?.avatar ? (
                <Image
                  source={{ uri: resolveUrl(user.avatar) }}
                  style={styles.avatarImg}
                />
              ) : (
                <Text style={styles.avatarInitial}>{initial}</Text>
              )}
            </Pressable>

            <Pressable
              style={styles.settingsBtn}
              onPress={() => setSettingsOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
            >
              <Ionicons name="settings" size={18} color="#FFF" />
            </Pressable>
          </View>
        </View>

        <Pressable
          style={styles.locationChip}
          onPress={() => setZonePickerOpen(true)}
        >
          <View style={styles.locationPin}>
            <Ionicons name="location" size={16} color={theme.primary} />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.locationLabel}>DELIVERING TO</Text>
            <Text style={styles.locationValue}>{zone}</Text>
          </View>

          <Ionicons name="chevron-down" size={18} color={theme.textGray} />
        </Pressable>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.textLight} />

          <TextInput
            style={styles.searchInput}
            placeholder="Search restaurants"
            placeholderTextColor={theme.textLight}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error ? (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>

            <Pressable
              style={styles.retryBtn}
              onPress={() => setReloadKey((key) => key + 1)}
              accessibilityRole="button"
              accessibilityLabel="Try loading again"
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {!loading && !error && adsFailed ? (
          <View style={styles.errorContainer}>
            <Text style={styles.noteText}>
              Featured offers could not load. Pull down to refresh.
            </Text>
          </View>
        ) : null}

        <View style={styles.block}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
          >
            {CATEGORIES.map((category) => (
              <Pressable
                key={category.name}
                style={styles.catItem}
                onPress={() =>
                  router.navigate({
                    pathname: "/(tabs)/explore",
                    params: { q: category.name },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Browse ${category.name}`}
              >
                <View style={styles.catCircle}>
                  <Image
                    source={{ uri: category.image }}
                    style={styles.catImage}
                  />
                </View>

                <Text style={styles.catLabel}>{category.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {ads.length > 0 && (
          <View style={styles.block}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionLabel}>FEATURED</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={SNAP}
              contentContainerStyle={{
                paddingHorizontal: H_PAD,
                gap: GAP,
              }}
            >
              {ads.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.banner}
                  onPress={() => {
                    if (item.vendor_id) {
                      setSelectedVendorId(item.vendor_id);
                    }
                  }}
                >
                  <Image
                    source={{ uri: item.image_url }}
                    style={styles.bannerImage}
                  />

                  <View style={styles.bannerGradientBottom} />

                  <View style={styles.bannerText}>
                    <View style={styles.bannerKickerPill}>
                      <Text style={styles.bannerKicker}>
                        {item.type.toUpperCase()}
                      </Text>
                    </View>

                    <Text style={styles.bannerTitle}>{item.title}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {!loading &&
        !error &&
        !searching &&
        vendors.length > 0 &&
        recommended.length === 0 ? (
          <View style={styles.errorContainer}>
            <Text style={styles.noteText}>
              No vendors in {zone} yet. Showing all vendors.
            </Text>
          </View>
        ) : null}

        {railVendors.length > 0 && (
          <View style={styles.block}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionLabel}>{railTitle}</Text>

              {!searching && recommended.length > 0 ? (
                <Pressable
                  onPress={() => router.navigate("/(tabs)/explore")}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="See all vendors"
                >
                  <Text style={styles.sectionAction}>See all</Text>
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.railRow}
            >
              {railVendors.map((vendor) => (
                <Pressable
                  key={vendor._id}
                  style={styles.railCard}
                  onPress={() => setSelectedVendorId(vendor._id)}
                >
                  <Image
                    source={{ uri: resolveUrl(vendor.image) }}
                    style={styles.railImage}
                  />

                  <Text style={styles.railName} numberOfLines={1}>
                    {vendor.name}
                  </Text>

                  <Text style={styles.railMetaText}>
                    {vendor.rating} ★ • {vendor.time} min
                  </Text>

                  {vendor.isOpen === false ? (
                    <Text style={styles.railClosed}>Closed</Text>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {!loading && !error && filtered.length === 0 && (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              {searching
                ? "No vendors found for this search."
                : "No vendors are available yet."}
            </Text>
          </View>
        )}
      </ScrollView>

      <VendorDetailModal
        vendorId={selectedVendorId}
        vendor={selectedVendor}
        onClose={() => setSelectedVendorId(null)}
      />

      <SettingsModal
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      <Modal
        visible={zonePickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setZonePickerOpen(false)}
      >
        <View style={styles.zoneSheet}>
          <View style={styles.zoneSheetHeader}>
            <Pressable onPress={() => setZonePickerOpen(false)}>
              <Ionicons name="close" size={22} color={theme.textDark} />
            </Pressable>

            <Text style={styles.zoneSheetTitle}>Delivering to</Text>

            <View style={{ width: 40 }} />
          </View>

          <View style={{ padding: 20 }}>
            {zones.length > 0 ? (
              zones.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.zoneRow}
                  onPress={() => {
                    void handleZonePicked(item);
                  }}
                >
                  <Text style={styles.zoneRowLabel}>{item.name}</Text>
                </Pressable>
              ))
            ) : (
              <Text style={styles.emptyText}>
                {zonesError
                  ? "Delivery zones could not load. Check your connection and try again."
                  : "No delivery zones are currently available."}
              </Text>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: "#FFFFFF",
    },
    scroll: {
      flex: 1,
    },
    header: {
      paddingHorizontal: H_PAD,
      paddingBottom: 12,
    },
    headerTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      marginBottom: 24,
    },
    greeting: {
      fontSize: 14,
      color: t.textGray,
      marginBottom: 4,
      fontWeight: "600",
    },
    headerPrompt: {
      fontSize: 28,
      color: "#000",
      letterSpacing: -1,
      lineHeight: 34,
      fontWeight: "800",
    },
    avatarWrap: {
      position: "relative",
      alignItems: "flex-end",
    },
    avatarBtn: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
      overflow: "hidden",
    },
    avatarImg: {
      width: "100%",
      height: "100%",
    },
    avatarInitial: {
      color: "#FFF",
      fontSize: 18,
      fontWeight: "800",
    },
    settingsBtn: {
      position: "absolute",
      top: 35,
      right: 0,
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: "#E5E7EB",
      justifyContent: "center",
      alignItems: "center",
    },
    locationChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: 16,
      backgroundColor: "#FFF",
      borderWidth: 1,
      borderColor: "#F3F4F6",
      marginBottom: 16,
      elevation: 2,
    },
    locationPin: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: t.primary + "10",
      justifyContent: "center",
      alignItems: "center",
    },
    locationLabel: {
      fontSize: 10,
      color: t.textGray,
      fontWeight: "700",
      marginBottom: 2,
    },
    locationValue: {
      fontSize: 16,
      color: "#000",
      fontWeight: "800",
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      height: 56,
      paddingHorizontal: 16,
      backgroundColor: "#FFF",
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#F3F4F6",
      elevation: 2,
    },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: "#000",
    },
    block: {
      marginTop: 20,
    },
    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: H_PAD,
      marginBottom: 16,
    },
    sectionLabel: {
      fontSize: 11,
      letterSpacing: 1.4,
      color: "#9CA3AF",
      fontWeight: "700",
    },
    sectionAction: {
      fontSize: 14,
      color: t.primary,
      fontWeight: "700",
    },
    catRow: {
      paddingHorizontal: H_PAD,
      gap: 16,
    },
    catItem: {
      alignItems: "center",
      width: 70,
    },
    catCircle: {
      width: 70,
      height: 70,
      borderRadius: 35,
      overflow: "hidden",
      borderWidth: 3,
      borderColor: "#FFF",
      elevation: 3,
    },
    catImage: {
      width: "100%",
      height: "100%",
    },
    catLabel: {
      marginTop: 8,
      fontSize: 13,
      color: "#000",
      fontWeight: "600",
    },
    banner: {
      width: BANNER_W,
      height: 200,
      borderRadius: 24,
      overflow: "hidden",
      position: "relative",
    },
    bannerImage: {
      width: "100%",
      height: "100%",
    },
    bannerGradientBottom: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: 120,
      backgroundColor: "rgba(0,0,0,0.7)",
    },
    bannerText: {
      position: "absolute",
      left: 20,
      right: 20,
      bottom: 20,
    },
    bannerKickerPill: {
      alignSelf: "flex-start",
      backgroundColor: "#F5C518",
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      marginBottom: 10,
    },
    bannerKicker: {
      fontSize: 10,
      color: "#0F1A17",
      fontWeight: "700",
    },
    bannerTitle: {
      fontSize: 24,
      color: "#FFF",
      fontWeight: "800",
    },
    railRow: {
      paddingHorizontal: H_PAD,
      gap: 16,
    },
    railCard: {
      width: 160,
    },
    railImage: {
      width: 160,
      height: 120,
      borderRadius: 16,
      marginBottom: 12,
    },
    railName: {
      fontSize: 16,
      color: "#000",
      fontWeight: "800",
      marginBottom: 6,
    },
    railMetaText: {
      fontSize: 12,
      color: "#6B7280",
      fontWeight: "500",
    },
    railClosed: {
      fontSize: 11,
      color: "#B91C1C",
      fontWeight: "700",
      marginTop: 2,
    },
    zoneSheet: {
      flex: 1,
      backgroundColor: t.background,
    },
    zoneSheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      height: 60,
    },
    zoneSheetTitle: {
      fontSize: 17,
      fontWeight: "800",
    },
    zoneRow: {
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: "#F3F4F6",
    },
    zoneRowLabel: {
      fontSize: 16,
      fontWeight: "600",
    },
    errorContainer: {
      paddingHorizontal: H_PAD,
      paddingTop: 12,
    },
    errorText: {
      color: "#B91C1C",
      fontSize: 13,
    },
    noteText: {
      color: "#6B7280",
      fontSize: 13,
    },
    retryBtn: {
      alignSelf: "flex-start",
      marginTop: 10,
      paddingHorizontal: 20,
      height: 40,
      borderRadius: 10,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    retryText: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "800",
    },
    emptyContainer: {
      padding: 20,
      alignItems: "center",
    },
    emptyText: {
      color: "#6B7280",
      fontSize: 14,
    },
  });
}
