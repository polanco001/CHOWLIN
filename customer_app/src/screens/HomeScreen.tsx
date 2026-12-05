import ChowlinCartLoader from "@/components/ChowlinCartLoader";
import VendorDetailModal from "@/components/VendorDetailModal";
import { useAuth } from "@/context/AuthContext";
import { Ad, api, API_BASE_URL, Vendor, Zone } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Dimensions,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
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
const CAT_SIZE = 68;
const RAIL_CARD_W = 160;

type Category = { name: string; image: string };

const CATEGORIES: Category[] = [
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
  {
    name: "Drinks",
    image: "https://images.unsplash.com/photo-1544145945-f90425340c7e?w=200",
  },
  {
    name: "Burgers",
    image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=200",
  },
  {
    name: "Grills",
    image: "https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?w=200",
  },
];

function resolveUrl(url?: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;

  const base = API_BASE_URL.replace(/\/+$/, "");
  const path = url.startsWith("/") ? url : `/${url}`;

  return `${base}${path}`;
}

function greeting(): string {
  const hour = new Date().getHours();

  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";

  return "Evening";
}

export default function HomeScreen() {
  const { theme } = useTheme();
  const { user, token, updateUser } = useAuth();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [zone, setZone] = useState(DEFAULT_ZONE);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [zonePickerOpen, setZonePickerOpen] = useState(false);

  const firstName = user?.name?.split(" ")[0] ?? "there";
  const initial = user?.name?.charAt(0)?.toUpperCase() ?? "?";

  const load = useCallback(async () => {
    setError("");

    try {
      const vendorsRes = await api.getVendors();

      if (vendorsRes.success && vendorsRes.data) {
        const received = vendorsRes.data.vendors ?? [];

        const publicVendors = received.filter(
          (vendor) => vendor.isVerified !== false,
        );

        setVendors(publicVendors);
      } else {
        setVendors([]);
        setError(vendorsRes.message ?? "Could not load vendors");
      }
    } catch (err) {
      setVendors([]);
      setError(err instanceof Error ? err.message : "Could not load vendors");
    }

    api
      .getAds()
      .then((adsRes) => {
        if (adsRes.success && adsRes.data) {
          setAds(adsRes.data.ads ?? []);
        } else {
          setAds([]);
        }
      })
      .catch(() => setAds([]));
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      (async () => {
        setLoading(true);

        try {
          const [stored, zonesRes] = await Promise.all([
            AsyncStorage.getItem(ZONE_STORAGE_KEY),
            api.getZones(),
          ]);

          if (!active) return;

          const availableZones =
            zonesRes.success && zonesRes.data
              ? (zonesRes.data.zones ?? [])
              : [];

          setZones(availableZones);

          const savedZone = stored?.trim();

          const profileZone = user?.lastZone?.trim();

          const selectedZone =
            availableZones.find(
              (item) =>
                item.name.trim().toLowerCase() === savedZone?.toLowerCase(),
            ) ??
            availableZones.find(
              (item) =>
                item.id === savedZone ||
                item.id === profileZone ||
                item.name.trim().toLowerCase() === profileZone?.toLowerCase(),
            ) ??
            availableZones.find(
              (item) =>
                item.name.trim().toLowerCase() === DEFAULT_ZONE.toLowerCase(),
            );

          if (selectedZone) {
            setZone(selectedZone.name);
          } else if (savedZone && !zonesRes.success) {
            setZone(savedZone);
          } else {
            setZone(DEFAULT_ZONE);
          }

          await load();
        } catch (err) {
          if (active) {
            setError(
              err instanceof Error ? err.message : "Could not load vendors",
            );
          }
        } finally {
          if (active) setLoading(false);
        }
      })();

      return () => {
        active = false;
      };
    }, [load, user?.lastZone]),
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
    const q = searchQuery.trim().toLowerCase();

    if (!q) return vendors;

    return vendors.filter((vendor) => {
      const name = vendor.name?.toLowerCase() ?? "";
      const vendorZone = vendor.zone?.toLowerCase() ?? "";
      const description = vendor.description?.toLowerCase() ?? "";

      const tagsMatch = (vendor.tags ?? []).some((tag) =>
        String(tag).toLowerCase().includes(q),
      );

      return (
        name.includes(q) ||
        vendorZone.includes(q) ||
        description.includes(q) ||
        tagsMatch
      );
    });
  }, [vendors, searchQuery]);

  const recommended = useMemo(() => {
    const normalizedCustomerZone = zone.trim().toLowerCase();

    if (!normalizedCustomerZone) return [];

    return vendors
      .filter(
        (vendor) =>
          String(vendor.zone ?? "")
            .trim()
            .toLowerCase() === normalizedCustomerZone,
      )
      .sort((a, b) => {
        const popularDifference =
          Number(Boolean(b.isPopular)) - Number(Boolean(a.isPopular));

        if (popularDifference !== 0) return popularDifference;

        const ratingA = Number(a.rating ?? 0);
        const ratingB = Number(b.rating ?? 0);
        const ratingDifference = ratingB - ratingA;

        if (ratingDifference !== 0) return ratingDifference;

        return Number(Boolean(b.isOpen)) - Number(Boolean(a.isOpen));
      })
      .slice(0, 8);
  }, [vendors, zone]);

  const handleZonePicked = async (selectedZone: Zone) => {
    setZone(selectedZone.name);
    setZonePickerOpen(false);

    try {
      await AsyncStorage.setItem(ZONE_STORAGE_KEY, selectedZone.name);
    } catch {}

    if (token) {
      try {
        const res = await api.updateProfile(
          { default_zone_id: selectedZone.id },
          token,
        );

        if (res.success && res.data?.user) {
          updateUser({
            ...res.data.user,
            role: res.data.user.role as "customer" | "vendor" | "admin",
          });
        }
      } catch {}
    }
  };

  const selectedVendor =
    vendors.find((v) => v._id === selectedVendorId) || null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>
              {greeting()}, {firstName}
            </Text>

            <Text style={styles.headerPrompt}>
              Hungry? Let's find something good.
            </Text>
          </View>

          <Pressable
            onPress={() => router.navigate("/orders")}
            style={styles.headerIconBtn}
            hitSlop={6}
          >
            <Ionicons name="receipt-outline" size={22} color={theme.textDark} />
          </Pressable>

          <Pressable
            style={styles.avatarBtn}
            onPress={() => router.navigate("/(tabs)/more")}
            hitSlop={6}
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
        </View>

        <Pressable
          style={styles.locationChip}
          onPress={() => setZonePickerOpen(true)}
          hitSlop={4}
        >
          <View style={styles.locationPin}>
            <Ionicons name="location" size={14} color={theme.primary} />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.locationLabel}>DELIVERING TO</Text>

            <Text style={styles.locationValue} numberOfLines={1}>
              {zone}
            </Text>
          </View>

          <Ionicons name="chevron-down" size={16} color={theme.textGray} />
        </Pressable>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={theme.textLight} />

          <TextInput
            style={styles.searchInput}
            placeholder="Search restaurants"
            placeholderTextColor={theme.textLight}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            autoCorrect={false}
          />

          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.textLight} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.primary}
          />
        }
      >
        {!searchQuery && (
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
                      pathname: "/explore",
                      params: { q: category.name },
                    })
                  }
                >
                  <View style={styles.catCircle}>
                    <Image
                      source={{ uri: category.image }}
                      style={styles.catImage}
                    />
                  </View>

                  <Text style={styles.catLabel} numberOfLines={1}>
                    {category.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {!searchQuery && ads.length > 0 && (
          <View style={styles.block}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionLabel}>FEATURED</Text>
            </View>

            <Banner
              ads={ads}
              theme={theme}
              styles={styles}
              onOpenVendor={(id) => setSelectedVendorId(id)}
            />
          </View>
        )}

        {!searchQuery && recommended.length > 0 && (
          <View style={styles.block}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionLabel}>POPULAR NEAR YOU</Text>

              <Pressable
                onPress={() => router.navigate("/explore")}
                hitSlop={6}
              >
                <Text style={styles.sectionAction}>See all</Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.railRow}
            >
              {recommended.map((vendor) => {
                const imageUrl = vendor.image ? resolveUrl(vendor.image) : "";

                return (
                  <Pressable
                    key={vendor._id}
                    style={styles.railCard}
                    onPress={() => setSelectedVendorId(vendor._id)}
                  >
                    <View style={styles.railImageWrap}>
                      {imageUrl ? (
                        <Image
                          source={{ uri: imageUrl }}
                          style={styles.railImage}
                        />
                      ) : (
                        <View
                          style={[
                            styles.railImage,
                            styles.imageFallback,
                            { backgroundColor: theme.primary + "12" },
                          ]}
                        >
                          <Ionicons
                            name="restaurant-outline"
                            size={26}
                            color={theme.primary}
                          />
                        </View>
                      )}

                      {!vendor.isOpen && (
                        <View style={styles.railClosedBadge}>
                          <Text style={styles.railClosedText}>CLOSED</Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.railName} numberOfLines={1}>
                      {vendor.name}
                    </Text>

                    <View style={styles.railMeta}>
                      <Ionicons name="star" size={10} color="#F5A623" />

                      <Text style={styles.railMetaStrong}>
                        {Number(vendor.rating ?? 0).toFixed(1)}
                      </Text>

                      <Text style={styles.railMetaDot}>·</Text>

                      <Text style={styles.railMetaText}>
                        {vendor.time ?? "--"} min
                      </Text>

                      <Text style={styles.railMetaDot}>·</Text>

                      <Text style={styles.railMetaText} numberOfLines={1}>
                        {vendor.zone}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        <View style={styles.block}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionLabel}>
              {searchQuery ? "RESULTS" : "ALL RESTAURANTS"}
            </Text>

            {filtered.length > 0 ? (
              <Text style={styles.sectionMeta}>{filtered.length}</Text>
            ) : null}
          </View>

          {loading ? (
            <View style={styles.center}>
              <ChowlinCartLoader size="compact" background="transparent" />
            </View>
          ) : error ? (
            <Pressable style={styles.emptyBox} onPress={onRefresh}>
              <Text style={styles.emptyTitle}>Could not load</Text>

              <Text style={styles.emptyText}>{error}</Text>

              <Text style={styles.emptyAction}>Tap to retry</Text>
            </Pressable>
          ) : filtered.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>
                {searchQuery
                  ? `No results for "${searchQuery}"`
                  : "No verified vendors yet"}
              </Text>

              <Text style={styles.emptyText}>
                {searchQuery
                  ? "Try another restaurant name, zone, tag, or description."
                  : "Verified kitchens will show up here as they join Chowlin."}
              </Text>
            </View>
          ) : (
            <View style={styles.listWrap}>
              {filtered.map((vendor, index) => {
                const imageUrl = vendor.image ? resolveUrl(vendor.image) : "";

                return (
                  <Pressable
                    key={vendor._id}
                    style={[
                      styles.row,
                      index < filtered.length - 1 && styles.rowBorder,
                    ]}
                    onPress={() => setSelectedVendorId(vendor._id)}
                  >
                    <View style={styles.rowThumbWrap}>
                      {imageUrl ? (
                        <Image
                          source={{ uri: imageUrl }}
                          style={styles.rowThumb}
                        />
                      ) : (
                        <View
                          style={[
                            styles.rowThumb,
                            styles.imageFallback,
                            { backgroundColor: theme.primary + "12" },
                          ]}
                        >
                          <Ionicons
                            name="restaurant-outline"
                            size={22}
                            color={theme.primary}
                          />
                        </View>
                      )}

                      {!vendor.isOpen && (
                        <View style={styles.closedOverlay}>
                          <Text style={styles.closedText}>CLOSED</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.rowBody}>
                      <View style={styles.rowNameLine}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {vendor.name}
                        </Text>

                        <Ionicons
                          name="checkmark-circle"
                          size={15}
                          color={theme.primary}
                        />
                      </View>

                      <View style={styles.rowMeta}>
                        <Ionicons name="star" size={11} color="#F5A623" />

                        <Text style={styles.rowMetaStrong}>
                          {Number(vendor.rating ?? 0).toFixed(1)}
                        </Text>

                        <Text style={styles.rowMetaDot}>·</Text>

                        <Text style={styles.rowMetaText}>
                          {vendor.time ?? "--"} min
                        </Text>

                        <Text style={styles.rowMetaDot}>·</Text>

                        <Text style={styles.rowMetaText} numberOfLines={1}>
                          {vendor.zone}
                        </Text>
                      </View>

                      <Text style={styles.rowTags} numberOfLines={1}>
                        {vendor.tags?.length
                          ? vendor.tags.slice(0, 3).join(" · ")
                          : vendor.description || "Local kitchen"}
                      </Text>
                    </View>

                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={theme.textLight}
                    />
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <VendorDetailModal
        vendorId={selectedVendorId}
        vendor={selectedVendor}
        onClose={() => setSelectedVendorId(null)}
      />

      <ZonePickerModal
        visible={zonePickerOpen}
        currentZone={zone}
        zones={zones}
        onClose={() => setZonePickerOpen(false)}
        onPick={handleZonePicked}
      />
    </View>
  );
}

function ZonePickerModal({
  visible,
  currentZone,
  zones,
  onClose,
  onPick,
}: {
  visible: boolean;
  currentZone: string;
  zones: Zone[];
  onClose: () => void;
  onPick: (zone: Zone) => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.zoneSheet}>
        <View style={styles.zoneSheetHeader}>
          <Pressable
            onPress={onClose}
            style={styles.zoneSheetCloseBtn}
            hitSlop={8}
          >
            <Ionicons name="close" size={22} color={theme.textDark} />
          </Pressable>

          <Text style={styles.zoneSheetTitle}>Delivering to</Text>

          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.zoneSheetBody}
          showsVerticalScrollIndicator={false}
        >
          {zones.length === 0 ? (
            <View style={styles.zoneSheetCenter}>
              <Text style={styles.zoneSheetEmptyText}>
                No delivery zones are currently available.
              </Text>
            </View>
          ) : (
            <View style={styles.zoneListCard}>
              {zones.map((zoneItem, index) => {
                const active =
                  zoneItem.name.trim().toLowerCase() ===
                  currentZone.trim().toLowerCase();

                const isLast = index === zones.length - 1;

                return (
                  <Pressable
                    key={zoneItem.id}
                    style={[styles.zoneRow, !isLast && styles.zoneRowBorder]}
                    onPress={() => onPick(zoneItem)}
                    hitSlop={4}
                  >
                    <View
                      style={[
                        styles.zoneRowIconWrap,
                        active && styles.zoneRowIconWrapOn,
                      ]}
                    >
                      <Ionicons
                        name="location"
                        size={14}
                        color={active ? "#FFFFFF" : theme.primary}
                      />
                    </View>

                    <Text
                      style={[
                        styles.zoneRowLabel,
                        active && styles.zoneRowLabelOn,
                      ]}
                    >
                      {zoneItem.name}
                    </Text>

                    {active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={theme.primary}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function Banner({
  ads,
  theme,
  styles,
  onOpenVendor,
}: {
  ads: Ad[];
  theme: Theme;
  styles: any;
  onOpenVendor: (vendorId: string) => void;
}) {
  const [index, setIndex] = useState(0);

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / SNAP);

    setIndex(Math.max(0, Math.min(nextIndex, ads.length - 1)));
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={SNAP}
        snapToAlignment="start"
        decelerationRate="fast"
        onMomentumScrollEnd={onMomentumEnd}
        contentContainerStyle={{ paddingHorizontal: H_PAD, gap: GAP }}
      >
        {ads.map((item) => {
          const imageUrl = item.image_url ? resolveUrl(item.image_url) : "";

          return (
            <Pressable
              key={item.id}
              style={styles.banner}
              onPress={() =>
                item.type === "vendor" &&
                item.vendor_id &&
                onOpenVendor(item.vendor_id)
              }
            >
              {imageUrl ? (
                <Image source={{ uri: imageUrl }} style={styles.bannerImage} />
              ) : (
                <View
                  style={[
                    styles.bannerImage,
                    { backgroundColor: theme.primary },
                  ]}
                />
              )}

              <View style={styles.bannerGradient} />
              <View style={styles.bannerGradientBottom} />

              <View style={styles.bannerText}>
                <View style={styles.bannerKickerPill}>
                  <Text style={styles.bannerKicker}>
                    {item.type === "vendor"
                      ? "SPOTLIGHT"
                      : item.type === "news"
                        ? "NEWS"
                        : "OFFER"}
                  </Text>
                </View>

                <Text style={styles.bannerTitle} numberOfLines={2}>
                  {item.title}
                </Text>

                {item.subtitle ? (
                  <Text style={styles.bannerSubtitle} numberOfLines={2}>
                    {item.subtitle}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {ads.length > 1 && (
        <View style={styles.dotsRow}>
          {ads.map((_, itemIndex) => (
            <View
              key={itemIndex}
              style={[styles.dot, itemIndex === index && styles.dotActive]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    scroll: { flex: 1 },

    header: {
      paddingHorizontal: H_PAD,
      paddingBottom: 12,
      backgroundColor: t.background,
    },

    headerTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      marginBottom: 18,
    },

    headerIconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: t.surfaceMuted,
      justifyContent: "center",
      alignItems: "center",
      marginRight: 10,
    },

    greeting: {
      fontSize: 12,
      color: t.textGray,
      fontFamily: "Inter_600SemiBold",
    },

    headerPrompt: {
      fontSize: 22,
      color: t.textDark,
      letterSpacing: -0.9,
      lineHeight: 28,
      marginTop: 4,
      fontFamily: "Outfit_700Bold",
    },

    avatarBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
      overflow: "hidden",
      borderWidth: 2,
      borderColor: t.primary + "30",
    },

    avatarImg: { width: "100%", height: "100%" },

    avatarInitial: {
      color: "#FFFFFF",
      fontSize: 15,
      fontFamily: "Outfit_700Bold",
    },

    locationChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 18,
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 12,
    },

    locationPin: {
      width: 30,
      height: 30,
      borderRadius: 10,
      backgroundColor: t.primary + "15",
      justifyContent: "center",
      alignItems: "center",
    },

    locationLabel: {
      fontSize: 9,
      letterSpacing: 1.4,
      color: t.textGray,
      fontFamily: "Inter_700Bold",
    },

    locationValue: {
      fontSize: 14,
      color: t.textDark,
      marginTop: 2,
      fontFamily: "Outfit_700Bold",
    },

    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      height: 50,
      paddingHorizontal: 16,
      backgroundColor: t.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: t.border,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 10,
      elevation: 2,
    },

    searchInput: {
      flex: 1,
      fontSize: 14,
      color: t.textDark,
      padding: 0,
      fontFamily: "Inter_400Regular",
    },

    block: { marginTop: 24 },

    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: H_PAD,
      marginBottom: 12,
    },

    sectionLabel: {
      fontSize: 10,
      letterSpacing: 1.4,
      color: t.textGray,
      fontFamily: "Inter_700Bold",
    },

    sectionAction: {
      fontSize: 12,
      color: t.primary,
      fontFamily: "Inter_700Bold",
    },

    sectionMeta: {
      fontSize: 11,
      color: t.textLight,
      fontFamily: "Inter_500Medium",
    },

    catRow: { paddingHorizontal: H_PAD, gap: 14 },

    catItem: { alignItems: "center", width: CAT_SIZE },

    catCircle: {
      width: CAT_SIZE,
      height: CAT_SIZE,
      borderRadius: CAT_SIZE / 2,
      overflow: "hidden",
      backgroundColor: t.surfaceMuted,
      borderWidth: 2,
      borderColor: t.card,
    },

    catImage: { width: "100%", height: "100%" },

    catLabel: {
      marginTop: 9,
      fontSize: 11,
      color: t.textDark,
      fontFamily: "Inter_600SemiBold",
    },

    banner: {
      width: BANNER_W,
      height: 180,
      borderRadius: 24,
      overflow: "hidden",
      position: "relative",
      backgroundColor: t.surfaceMuted,
    },

    bannerImage: { width: "100%", height: "100%" },

    bannerGradient: {
      ...StyleSheet.absoluteFill,
      backgroundColor: "rgba(0,0,0,0.3)",
    },

    bannerGradientBottom: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: 100,
      backgroundColor: "rgba(0,0,0,0.7)",
    },

    bannerText: { position: "absolute", left: 18, right: 18, bottom: 18 },

    bannerKickerPill: {
      alignSelf: "flex-start",
      backgroundColor: "#F5C518",
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      marginBottom: 8,
    },

    bannerKicker: {
      fontSize: 9,
      letterSpacing: 1.2,
      color: "#0F1A17",
      fontFamily: "Inter_700Bold",
    },

    bannerTitle: {
      fontSize: 20,
      color: "#FFFFFF",
      letterSpacing: -0.6,
      lineHeight: 26,
      fontFamily: "Outfit_700Bold",
    },

    bannerSubtitle: {
      fontSize: 12,
      color: "rgba(255,255,255,0.85)",
      lineHeight: 18,
      marginTop: 4,
      fontFamily: "Inter_400Regular",
    },

    dotsRow: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 6,
      marginTop: 12,
    },

    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: t.border,
    },

    dotActive: { backgroundColor: t.primary, width: 18 },

    railRow: { paddingHorizontal: H_PAD, gap: 12 },

    railCard: { width: RAIL_CARD_W },

    railImageWrap: {
      width: RAIL_CARD_W,
      height: 110,
      borderRadius: 18,
      overflow: "hidden",
      backgroundColor: t.surfaceMuted,
      marginBottom: 10,
      position: "relative",
    },

    railImage: { width: "100%", height: "100%" },

    railClosedBadge: {
      position: "absolute",
      left: 8,
      bottom: 8,
      backgroundColor: "rgba(0,0,0,0.75)",
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },

    railClosedText: {
      color: "#FFFFFF",
      fontSize: 8,
      letterSpacing: 0.6,
      fontFamily: "Inter_700Bold",
    },

    railName: {
      fontSize: 14,
      color: t.textDark,
      letterSpacing: -0.3,
      fontFamily: "Outfit_700Bold",
      marginBottom: 4,
    },

    railMeta: { flexDirection: "row", alignItems: "center", gap: 4 },

    railMetaStrong: {
      fontSize: 11,
      color: t.textDark,
      fontFamily: "Inter_700Bold",
    },

    railMetaText: {
      flexShrink: 1,
      fontSize: 11,
      color: t.textGray,
      fontFamily: "Inter_500Medium",
    },

    railMetaDot: {
      fontSize: 11,
      color: t.textLight,
      marginHorizontal: 1,
    },

    listWrap: { paddingHorizontal: H_PAD },

    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 14,
    },

    rowBorder: { borderBottomWidth: 1, borderBottomColor: t.hairline },

    rowThumbWrap: {
      width: 70,
      height: 70,
      borderRadius: 18,
      overflow: "hidden",
      backgroundColor: t.surfaceMuted,
      position: "relative",
    },

    rowThumb: { width: "100%", height: "100%" },

    closedOverlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: "rgba(0,0,0,0.65)",
      justifyContent: "center",
      alignItems: "center",
    },

    closedText: {
      color: "#FFFFFF",
      fontSize: 9,
      letterSpacing: 0.8,
      fontFamily: "Inter_700Bold",
    },

    rowBody: { flex: 1, minWidth: 0 },

    rowNameLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      marginBottom: 5,
    },

    rowName: {
      flexShrink: 1,
      fontSize: 15,
      color: t.textDark,
      letterSpacing: -0.4,
      fontFamily: "Outfit_700Bold",
    },

    rowMeta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginBottom: 5,
    },

    rowMetaStrong: {
      fontSize: 11,
      color: t.textDark,
      fontFamily: "Inter_700Bold",
    },

    rowMetaText: {
      flexShrink: 1,
      fontSize: 11,
      color: t.textGray,
      fontFamily: "Inter_500Medium",
    },

    rowMetaDot: {
      fontSize: 11,
      color: t.textLight,
      marginHorizontal: 1,
    },

    rowTags: {
      fontSize: 11,
      color: t.textLight,
      fontFamily: "Inter_400Regular",
    },

    imageFallback: {
      justifyContent: "center",
      alignItems: "center",
    },

    center: { alignItems: "center", paddingVertical: 60 },

    emptyBox: { paddingHorizontal: H_PAD, paddingTop: 12 },

    emptyTitle: {
      fontSize: 16,
      color: t.textDark,
      fontFamily: "Outfit_700Bold",
    },

    emptyText: {
      fontSize: 13,
      color: t.textGray,
      lineHeight: 19,
      marginTop: 6,
      fontFamily: "Inter_400Regular",
      maxWidth: 300,
    },

    emptyAction: {
      fontSize: 13,
      color: t.primary,
      marginTop: 12,
      fontFamily: "Inter_700Bold",
    },

    zoneSheet: { flex: 1, backgroundColor: t.background },

    zoneSheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      height: 60,
      backgroundColor: t.card,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },

    zoneSheetCloseBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: t.surfaceMuted,
      justifyContent: "center",
      alignItems: "center",
    },

    zoneSheetTitle: {
      flex: 1,
      textAlign: "center",
      fontSize: 16,
      color: t.textDark,
      fontFamily: "Outfit_700Bold",
    },

    zoneSheetBody: { padding: 20, paddingBottom: 40 },

    zoneSheetCenter: { alignItems: "center", paddingVertical: 40 },

    zoneSheetEmptyText: {
      fontSize: 13,
      color: t.textGray,
      fontFamily: "Inter_400Regular",
    },

    zoneListCard: {
      backgroundColor: t.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: t.border,
      overflow: "hidden",
    },

    zoneRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 15,
    },

    zoneRowBorder: { borderBottomWidth: 1, borderBottomColor: t.hairline },

    zoneRowIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
    },

    zoneRowIconWrapOn: { backgroundColor: t.primary },

    zoneRowLabel: {
      flex: 1,
      fontSize: 14,
      color: t.textDark,
      fontFamily: "Inter_600SemiBold",
    },

    zoneRowLabelOn: {
      color: t.primary,
      fontFamily: "Inter_700Bold",
    },
  });
}
