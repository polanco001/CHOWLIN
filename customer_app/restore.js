const fs = require("fs");
const path = require("path");

const dirs = ["src/app/(tabs)", "src/app/order"];

dirs.forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Delete the old misplaced files to prevent routing conflicts
const filesToDelete = [
  "src/app/home.tsx",
  "src/app/explore.tsx",
  "src/app/orders.tsx",
];
filesToDelete.forEach((file) => {
  if (fs.existsSync(file)) fs.unlinkSync(file);
});

const files = {
  "src/app/(tabs)/_layout.tsx": `import { Tabs } from "expo-router";
import { CustomTabBar } from "@/components/CustomTabBar";

export default function TabLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <CustomTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="explore" options={{ title: "Explore" }} />
      <Tabs.Screen name="orders" options={{ title: "Orders" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
    </Tabs>
  );
}`,

  "src/app/(tabs)/index.tsx": `import ChowlinCartLoader from "@/components/ChowlinCartLoader";
import VendorDetailModal from "@/components/VendorDetailModal";
import { useAuth } from "@/context/AuthContext";
import { Ad, api, API_BASE_URL, Vendor, Zone } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dimensions, Image, Modal, NativeScrollEvent, NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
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

const CATEGORIES = [
  { name: "Rice", image: "https://images.unsplash.com/photo-1604329760661-e71dc83f8f26?w=200" },
  { name: "Soup", image: "https://images.unsplash.com/photo-1547592180-85f173990554?w=200" },
  { name: "Swallow", image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=200" },
  { name: "Snacks", image: "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=200" },
  { name: "Breakfast", image: "https://images.unsplash.com/photo-1525351484163-7529414344d8?w=200" },
];

function resolveUrl(url) {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  return \`\${API_BASE_URL.replace(/\\/+$/, "")}/\${url.replace(/^\\/+/, "")}\`;
}

export default function HomeScreen() {
  const { theme } = useTheme();
  const { user, token, updateUser } = useAuth();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme);

  const [vendors, setVendors] = useState([]);
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [zone, setZone] = useState(user?.lastZone?.trim() || DEFAULT_ZONE);
  const [selectedVendorId, setSelectedVendorId] = useState(null);
  const [zonePickerOpen, setZonePickerOpen] = useState(false);

  const firstName = user?.name?.split(" ")[0] ?? "Hii";
  const initial = user?.name?.charAt(0)?.toUpperCase() ?? "?";

  const load = useCallback(async () => {
    setError("");
    try {
      const vendorsRes = await api.getVendors();
      if (vendorsRes.success && vendorsRes.data) setVendors(vendorsRes.data.vendors.filter(v => v.isVerified !== false));
      else { setVendors([]); setError(vendorsRes.message ?? "Could not load vendors"); }
    } catch (err) { setVendors([]); setError("Could not load vendors"); }
    api.getAds().then(res => setAds(res.success ? res.data.ads : [])).catch(() => setAds([]));
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const stored = await AsyncStorage.getItem(ZONE_STORAGE_KEY);
      if (active && stored?.trim()) setZone(stored);
      else if (active && user?.lastZone?.trim()) setZone(user.lastZone);
      if (active) await load();
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [load, user?.lastZone]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(v => v.name.toLowerCase().includes(q) || v.zone.toLowerCase().includes(q) || (v.tags ?? []).some(t => t.toLowerCase().includes(q)));
  }, [vendors, searchQuery]);

  const recommended = useMemo(() => {
    const nz = zone.trim().toLowerCase();
    return vendors.filter(v => v.zone.trim().toLowerCase() === nz).sort((a, b) => Number(b.isPopular) - Number(a.isPopular)).slice(0, 8);
  }, [vendors, zone]);

  const handleZonePicked = async (newZone) => {
    setZone(newZone); setZonePickerOpen(false);
    await AsyncStorage.setItem(ZONE_STORAGE_KEY, newZone);
    if (token) {
      const res = await api.updateProfile({ lastZone: newZone }, token);
      if (res.success && res.data?.user) updateUser({ ...res.data.user, role: res.data.user.role });
    }
  };

  const selectedVendor = vendors.find(v => v._id === selectedVendorId) || null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{new Date().getHours() < 12 ? "Morning" : new Date().getHours() < 17 ? "Afternoon" : "Evening"}, {firstName}</Text>
            <Text style={styles.headerPrompt}>Hungry? Let's find{"\\n"}something good.</Text>
          </View>
          <View style={styles.avatarWrap}>
            <Pressable style={styles.avatarBtn} onPress={() => router.navigate("/(tabs)/more")}>
              {user?.avatar ? <Image source={{ uri: resolveUrl(user.avatar) }} style={styles.avatarImg} /> : <Text style={styles.avatarInitial}>{initial}</Text>}
            </Pressable>
            <Pressable style={styles.settingsBtn}><Ionicons name="settings" size={18} color="#FFF" /></Pressable>
          </View>
        </View>

        <Pressable style={styles.locationChip} onPress={() => setZonePickerOpen(true)}>
          <View style={styles.locationPin}><Ionicons name="location" size={16} color={theme.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.locationLabel}>DELIVERING TO</Text>
            <Text style={styles.locationValue}>{zone}</Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={theme.textGray} />
        </Pressable>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.textLight} />
          <TextInput style={styles.searchInput} placeholder="Search restaurants" placeholderTextColor={theme.textLight} value={searchQuery} onChangeText={setSearchQuery} />
        </View>
      </View>

      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <View style={styles.block}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
            {CATEGORIES.map(c => (
              <Pressable key={c.name} style={styles.catItem}>
                <View style={styles.catCircle}><Image source={{ uri: c.image }} style={styles.catImage} /></View>
                <Text style={styles.catLabel}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {ads.length > 0 && (
          <View style={styles.block}>
            <View style={styles.sectionHead}><Text style={styles.sectionLabel}>FEATURED</Text></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={SNAP} contentContainerStyle={{ paddingHorizontal: H_PAD, gap: GAP }}>
              {ads.map(item => (
                <Pressable key={item.id} style={styles.banner} onPress={() => item.vendor_id && setSelectedVendorId(item.vendor_id)}>
                  <Image source={{ uri: item.image_url }} style={styles.bannerImage} />
                  <View style={styles.bannerGradientBottom} />
                  <View style={styles.bannerText}>
                    <View style={styles.bannerKickerPill}><Text style={styles.bannerKicker}>{item.type.toUpperCase()}</Text></View>
                    <Text style={styles.bannerTitle}>{item.title}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {recommended.length > 0 && (
          <View style={styles.block}>
            <View style={styles.sectionHead}><Text style={styles.sectionLabel}>POPULAR NEAR YOU</Text><Text style={styles.sectionAction}>See all</Text></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railRow}>
              {recommended.map(v => (
                <Pressable key={v._id} style={styles.railCard} onPress={() => setSelectedVendorId(v._id)}>
                  <Image source={{ uri: resolveUrl(v.image) }} style={styles.railImage} />
                  <Text style={styles.railName} numberOfLines={1}>{v.name}</Text>
                  <Text style={styles.railMetaText}>{v.rating} ★ • {v.time} min</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>

      <VendorDetailModal vendorId={selectedVendorId} vendor={selectedVendor} onClose={() => setSelectedVendorId(null)} />
      
      <Modal visible={zonePickerOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setZonePickerOpen(false)}>
        <View style={styles.zoneSheet}>
          <View style={styles.zoneSheetHeader}>
            <Pressable onPress={() => setZonePickerOpen(false)}><Ionicons name="close" size={22} color={theme.textDark} /></Pressable>
            <Text style={styles.zoneSheetTitle}>Delivering to</Text>
            <View style={{ width: 40 }} />
          </View>
          <View style={{ padding: 20 }}>
            {["Eziobodo", "Back Gate", "Ihiagwa"].map(z => (
              <Pressable key={z} style={styles.zoneRow} onPress={() => handleZonePicked(z)}>
                <Text style={styles.zoneRowLabel}>{z}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function createStyles(t) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: "#FFFFFF" },
    scroll: { flex: 1 },
    header: { paddingHorizontal: H_PAD, paddingBottom: 12 },
    headerTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 24 },
    greeting: { fontSize: 14, color: t.textGray, marginBottom: 4, fontWeight: "600" },
    headerPrompt: { fontSize: 28, color: "#000", letterSpacing: -1, lineHeight: 34, fontWeight: "800" },
    avatarWrap: { position: "relative", alignItems: "flex-end" },
    avatarBtn: { width: 50, height: 50, borderRadius: 25, backgroundColor: t.primary, justifyContent: "center", alignItems: "center", overflow: "hidden" },
    avatarImg: { width: "100%", height: "100%" },
    avatarInitial: { color: "#FFF", fontSize: 18, fontWeight: "800" },
    settingsBtn: { position: "absolute", top: 35, right: 0, width: 32, height: 32, borderRadius: 16, backgroundColor: "#E5E7EB", justifyContent: "center", alignItems: "center" },
    locationChip: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: "#FFF", borderWidth: 1, borderColor: "#F3F4F6", marginBottom: 16, elevation: 2 },
    locationPin: { width: 36, height: 36, borderRadius: 12, backgroundColor: t.primary + "10", justifyContent: "center", alignItems: "center" },
    locationLabel: { fontSize: 10, color: t.textGray, fontWeight: "700", marginBottom: 2 },
    locationValue: { fontSize: 16, color: "#000", fontWeight: "800" },
    searchBar: { flexDirection: "row", alignItems: "center", gap: 12, height: 56, paddingHorizontal: 16, backgroundColor: "#FFF", borderRadius: 16, borderWidth: 1, borderColor: "#F3F4F6", elevation: 2 },
    searchInput: { flex: 1, fontSize: 16, color: "#000" },
    block: { marginTop: 20 },
    sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: H_PAD, marginBottom: 16 },
    sectionLabel: { fontSize: 11, letterSpacing: 1.4, color: "#9CA3AF", fontWeight: "700" },
    sectionAction: { fontSize: 14, color: t.primary, fontWeight: "700" },
    catRow: { paddingHorizontal: H_PAD, gap: 16 },
    catItem: { alignItems: "center", width: 70 },
    catCircle: { width: 70, height: 70, borderRadius: 35, overflow: "hidden", borderWidth: 3, borderColor: "#FFF", elevation: 3 },
    catImage: { width: "100%", height: "100%" },
    catLabel: { marginTop: 8, fontSize: 13, color: "#000", fontWeight: "600" },
    banner: { width: BANNER_W, height: 200, borderRadius: 24, overflow: "hidden", position: "relative" },
    bannerImage: { width: "100%", height: "100%" },
    bannerGradientBottom: { position: "absolute", left: 0, right: 0, bottom: 0, height: 120, backgroundColor: "rgba(0,0,0,0.7)" },
    bannerText: { position: "absolute", left: 20, right: 20, bottom: 20 },
    bannerKickerPill: { alignSelf: "flex-start", backgroundColor: "#F5C518", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, marginBottom: 10 },
    bannerKicker: { fontSize: 10, color: "#0F1A17", fontWeight: "700" },
    bannerTitle: { fontSize: 24, color: "#FFF", fontWeight: "800" },
    railRow: { paddingHorizontal: H_PAD, gap: 16 },
    railCard: { width: 160 },
    railImage: { width: 160, height: 120, borderRadius: 16, marginBottom: 12 },
    railName: { fontSize: 16, color: "#000", fontWeight: "800", marginBottom: 6 },
    railMetaText: { fontSize: 12, color: "#6B7280", fontWeight: "500" },
    zoneSheet: { flex: 1, backgroundColor: t.background },
    zoneSheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, height: 60 },
    zoneSheetTitle: { fontSize: 17, fontWeight: "800" },
    zoneRow: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
    zoneRowLabel: { fontSize: 16, fontWeight: "600" }
  });
}`,

  "src/app/(tabs)/more.tsx": `import { useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { useRouter } from "expo-router";
import SettingsModal from "@/components/SettingsModal";
import AddressManagerModal from "@/components/AddressManagerModal";
import HelpSupportModal from "@/components/HelpSupportModal";

export default function MoreScreen() {
  const { theme } = useTheme();
  const { user, logout } = useAuth();
  const router = useRouter();
  const styles = createStyles(theme);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addressesOpen, setAddressesOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const handleLogout = () => {
    Alert.alert("Log out", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: () => { logout(); router.replace("/"); } }
    ]);
  };

  const menuItems = [
    { icon: "wallet-outline", label: "Chowlin Credit", desc: "Manage your wallet", onPress: () => router.navigate("/wallet") },
    { icon: "person-outline", label: "Account Settings", desc: "Edit profile", onPress: () => setSettingsOpen(true) },
    { icon: "location-outline", label: "Saved Addresses", desc: "Manage locations", onPress: () => setAddressesOpen(true) },
    { icon: "chatbubbles-outline", label: "Help & Support", desc: "FAQs and contact", onPress: () => setHelpOpen(true) },
  ];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}><Text style={styles.title}>More</Text></View>
      <View style={styles.profileCard}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{user?.name?.charAt(0) || "?"}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.profileName}>{user?.name || "User"}</Text>
          <Text style={styles.profileMeta}>@{user?.username || "username"}</Text>
        </View>
      </View>
      <View style={styles.menuList}>
        {menuItems.map((item, index) => (
          <Pressable key={index} style={styles.menuRow} onPress={item.onPress}>
            <View style={styles.menuIconWrap}><Ionicons name={item.icon as any} size={22} color={theme.primary} /></View>
            <View style={{ flex: 1 }}><Text style={styles.menuLabel}>{item.label}</Text><Text style={styles.menuDesc}>{item.desc}</Text></View>
            <Ionicons name="chevron-forward" size={18} color={theme.textLight} />
          </Pressable>
        ))}
        <Pressable style={[styles.menuRow, { marginTop: 20 }]} onPress={handleLogout}>
          <View style={[styles.menuIconWrap, { backgroundColor: "#FEE2E2" }]}><Ionicons name="log-out-outline" size={22} color="#DC2626" /></View>
          <View style={{ flex: 1 }}><Text style={[styles.menuLabel, { color: "#DC2626" }]}>Log Out</Text></View>
        </Pressable>
      </View>
      <SettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <AddressManagerModal visible={addressesOpen} onClose={() => setAddressesOpen(false)} />
      <HelpSupportModal visible={helpOpen} onClose={() => setHelpOpen(false)} />
    </SafeAreaView>
  );
}

function createStyles(t) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
    title: { fontSize: 32, fontWeight: "800", color: t.textDark, letterSpacing: -1 },
    profileCard: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: t.card, marginHorizontal: 20, padding: 20, borderRadius: 20, borderWidth: 1, borderColor: t.border, marginBottom: 24 },
    avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: t.primary, justifyContent: "center", alignItems: "center" },
    avatarText: { fontSize: 24, fontWeight: "800", color: "#FFF" },
    profileName: { fontSize: 18, fontWeight: "800", color: t.textDark, marginBottom: 4 },
    profileMeta: { fontSize: 14, color: t.textGray },
    menuList: { paddingHorizontal: 20 },
    menuRow: { flexDirection: "row", alignItems: "center", backgroundColor: t.card, padding: 16, borderRadius: 16, marginBottom: 12, borderWidth: 1, borderColor: t.border },
    menuIconWrap: { width: 44, height: 44, borderRadius: 12, backgroundColor: t.primary + "10", justifyContent: "center", alignItems: "center", marginRight: 16 },
    menuLabel: { fontSize: 16, fontWeight: "700", color: t.textDark, marginBottom: 4 },
    menuDesc: { fontSize: 12, color: t.textGray },
  });
}`,

  "src/app/(tabs)/explore.tsx": `import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { api, API_BASE_URL, MenuItem, Vendor } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import VendorDetailModal from "@/components/VendorDetailModal";

function resolveUrl(url) {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  return \`\${API_BASE_URL.replace(/\\/+$/, "")}/\${url.replace(/^\\/+/, "")}\`;
}

export default function ExploreScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { cart, addItem, updateQuantity, clearCart } = useCart();
  const styles = createStyles(theme);

  const [query, setQuery] = useState("");
  const [vendors, setVendors] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedVendorId, setSelectedVendorId] = useState(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      const [vRes, mRes] = await Promise.all([api.getVendors(), api.getAllMenuItems()]);
      if (!mounted) return;
      if (vRes.success && vRes.data) setVendors(vRes.data.vendors.filter(v => v.isVerified !== false));
      if (mRes.success && mRes.data) setItems(mRes.data.items);
      setLoading(false);
    })();
    return () => { mounted = false; };
  }, [token]);

  const q = query.trim().toLowerCase();
  const hasQuery = q.length > 0;

  const filteredVendors = useMemo(() => {
    if (!hasQuery) return [];
    return vendors.filter(v => v.name.toLowerCase().includes(q) || v.zone.toLowerCase().includes(q));
  }, [vendors, q, hasQuery]);

  const filteredDishes = useMemo(() => {
    if (!hasQuery) return [];
    return items.filter(i => i.name.toLowerCase().includes(q) || (i.vendorName || "").toLowerCase().includes(q));
  }, [items, q, hasQuery]);

  const getQty = (id) => cart.find(c => c.id === id)?.quantity ?? 0;

  const handleAddDish = (item) => {
    const payload = { id: item._id, name: item.name, vendorId: item.vendorId, vendor: item.vendorName || "Vendor", image: item.image, price: item.price };
    const res = addItem(payload);
    if (!res.ok) Alert.alert("Different Vendor", "Clear cart to order from here?", [{ text: "Cancel", style: "cancel" }, { text: "Clear", style: "destructive", onPress: () => { clearCart(); addItem(payload, true); } }]);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Explore</Text>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={theme.textLight} />
          <TextInput style={styles.searchInput} placeholder="Search food, vendors..." value={query} onChangeText={setQuery} />
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.scrollBody}>
        {loading ? <ActivityIndicator size="large" color={theme.primary} /> : !hasQuery ? (
          <View style={styles.emptyWrap}><Text style={styles.emptyTitle}>What are you craving?</Text></View>
        ) : (
          <>
            {filteredVendors.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>VENDORS</Text>
                {filteredVendors.map(v => (
                  <Pressable key={v._id} style={styles.vendorRow} onPress={() => setSelectedVendorId(v._id)}>
                    <Image source={{ uri: resolveUrl(v.image) }} style={styles.vendorThumb} />
                    <View style={{ flex: 1 }}><Text style={styles.vendorName}>{v.name}</Text></View>
                  </Pressable>
                ))}
              </View>
            )}
            {filteredDishes.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>DISHES</Text>
                {filteredDishes.map(item => {
                  const qty = getQty(item._id);
                  return (
                    <View key={item._id} style={styles.dishRow}>
                      <Image source={{ uri: resolveUrl(item.image) }} style={styles.dishThumb} />
                      <View style={{ flex: 1 }}><Text style={styles.dishName}>{item.name}</Text><Text style={styles.dishPrice}>₦{item.price}</Text></View>
                      {qty === 0 ? <Pressable style={styles.addBtn} onPress={() => handleAddDish(item)}><Ionicons name="add" size={18} color="#FFF" /></Pressable> : (
                        <View style={styles.qtyRow}>
                          <Pressable onPress={() => updateQuantity(item._id, -1)}><Ionicons name="remove" size={14} color={theme.primary} /></Pressable>
                          <Text>{qty}</Text>
                          <Pressable onPress={() => handleAddDish(item)}><Ionicons name="add" size={14} color={theme.primary} /></Pressable>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
      <VendorDetailModal vendorId={selectedVendorId} vendor={vendors.find(v => v._id === selectedVendorId)} onClose={() => setSelectedVendorId(null)} />
    </SafeAreaView>
  );
}

function createStyles(t) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
    headerTitle: { fontSize: 32, fontWeight: "800", color: t.textDark, marginBottom: 16 },
    searchBar: { flexDirection: "row", alignItems: "center", gap: 10, height: 50, paddingHorizontal: 16, backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.border },
    searchInput: { flex: 1, fontSize: 15 },
    scrollBody: { paddingHorizontal: 20 },
    emptyWrap: { alignItems: "center", paddingTop: 60 },
    emptyTitle: { fontSize: 20, fontWeight: "800", color: t.textDark },
    section: { marginBottom: 24 },
    sectionTitle: { fontSize: 11, fontWeight: "800", color: t.textGray, marginBottom: 12 },
    vendorRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.hairline },
    vendorThumb: { width: 60, height: 60, borderRadius: 12, marginRight: 12 },
    vendorName: { fontSize: 16, fontWeight: "700" },
    dishRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.hairline },
    dishThumb: { width: 64, height: 64, borderRadius: 12, marginRight: 12 },
    dishName: { fontSize: 15, fontWeight: "700" },
    dishPrice: { fontSize: 14, fontWeight: "800", color: t.textDark },
    addBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: t.primary, justifyContent: "center", alignItems: "center" },
    qtyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  });
}`,

  "src/app/order/[id].tsx": `import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { api } from "@/services/api";

const STEPS = [
  { status: "pending_payment", label: "Order Placed", icon: "receipt-outline" },
  { status: "paid", label: "Payment Confirmed", icon: "card-outline" },
  { status: "accepted", label: "Accepted by Vendor", icon: "checkmark-circle-outline" },
  { status: "preparing", label: "Preparing Food", icon: "restaurant-outline" },
  { status: "ready", label: "Ready for Pickup", icon: "bag-check-outline" },
  { status: "picked_up", label: "On the Way", icon: "bicycle-outline" },
  { status: "delivered", label: "Delivered", icon: "home-outline" },
];

export default function OrderTrackingScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { token } = useAuth();
  const { theme } = useTheme();
  const styles = createStyles(theme);

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadOrder = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    const res = await api.getOrderDetails(token, id);
    if (res.success) setOrder(res.data);
    setLoading(false);
  }, [token, id]);

  useFocusEffect(useCallback(() => { loadOrder(); }, [loadOrder]));

  if (loading) return <SafeAreaView style={styles.container}><ActivityIndicator size="large" style={{ marginTop: 50 }} /></SafeAreaView>;
  if (!order) return <SafeAreaView style={styles.container}><Text style={{ padding: 20 }}>Order not found.</Text></SafeAreaView>;

  const currentStepIndex = STEPS.findIndex(s => s.status === order.status);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Ionicons name="arrow-back" size={24} /></Pressable>
        <Text style={styles.headerTitle}>Track Order</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={{ fontSize: 24, fontWeight: "800", marginBottom: 20 }}>{order.vendors?.name}</Text>
        {STEPS.map((step, index) => {
          const done = index <= currentStepIndex;
          return (
            <View key={step.status} style={{ flexDirection: "row", marginBottom: 20 }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: done ? theme.primary : "#EEE", justifyContent: "center", alignItems: "center" }}>
                <Ionicons name={step.icon} size={14} color={done ? "#FFF" : "#999"} />
              </View>
              <Text style={{ marginLeft: 12, fontSize: 16, fontWeight: "600", color: done ? "#000" : "#999" }}>{step.label}</Text>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, height: 60 },
    headerTitle: { fontSize: 18, fontWeight: "800" }
  });
}`,
};

for (const [filePath, content] of Object.entries(files)) {
  fs.writeFileSync(filePath, content);
  console.log(`Created: ${filePath}`);
}

console.log("\\n✅ All missing files have been successfully created!");
console.log("Now run: npx expo start -c");
