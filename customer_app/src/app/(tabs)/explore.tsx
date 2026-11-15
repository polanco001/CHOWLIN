import { useEffect, useMemo, useState } from "react";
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
  return `${API_BASE_URL.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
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
}