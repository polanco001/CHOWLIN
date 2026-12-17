import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useCart } from "@/context/CartContext";
import { api, API_BASE_URL, MenuItem, Vendor } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import FloatingCart from "./FloatingCart"; // <-- IMPORTED HERE

function resolveUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  return `${API_BASE_URL}${url}`;
}

export default function VendorDetailModal({
  vendorId,
  vendor,
  onClose,
}: {
  vendorId: string | null;
  vendor: Vendor | null;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { addItem, updateQuantity, cart, clearCart } = useCart();

  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!vendorId) {
      setItems([]);
      setError("");
      return;
    }

    let cancelled = false;

    (async () => {
      setLoading(true);
      setError("");
      // Clear the previous vendor's items so they can never be shown
      // (or added to the cart) under a different vendor.
      setItems([]);

      try {
        const res = await api.getVendorMenu(vendorId);

        if (cancelled) return;

        if (res.success) {
          setItems(res.data.items);
        } else {
          setError(res.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [vendorId, reloadKey]);

  const isClosed = vendor?.isOpen === false;

  const getQty = (id: string) => cart.find((c) => c.id === id)?.quantity ?? 0;

  const handleAdd = (item: MenuItem) => {
    if (!vendor) return;

    if (isClosed) {
      Alert.alert(
        "Vendor is closed",
        `${vendor.name} is not accepting orders right now.`,
      );
      return;
    }

    const payload = {
      id: item._id,
      name: item.name,
      vendorId: vendor._id,
      vendor: vendor.name,
      image: item.image,
      price: item.price,
    };

    const result = addItem(payload);

    if (!result.ok) {
      Alert.alert(
        "Different Vendor",
        `Your cart has items from ${result.currentVendor}. Clear it to order from ${vendor.name}?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Clear and Add",
            style: "destructive",
            onPress: () => {
              clearCart();
              addItem(payload, true);
            },
          },
        ],
      );
    }
  };

  return (
    <Modal
      visible={!!vendorId}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn} hitSlop={8}>
            <Ionicons name="close" size={24} color={theme.textDark} />
          </Pressable>
          <Text style={styles.headerTitle}>Menu</Text>
          <View style={{ width: 40 }} />
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Ionicons
              name="alert-circle-outline"
              size={44}
              color={theme.textGray}
            />
            <Text style={styles.errorTitle}>Couldn't load this menu</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => setReloadKey((k) => k + 1)}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollBody}
            showsVerticalScrollIndicator={false}
          >
            {vendor && (
              <View style={styles.vendorHeader}>
                <Image
                  source={{ uri: resolveUrl(vendor.image) }}
                  style={styles.vendorImage}
                />
                <View style={styles.vendorOverlay}>
                  <Text style={styles.vendorName}>{vendor.name}</Text>
                  <View style={styles.vendorMetaRow}>
                    <Ionicons name="star" size={12} color="#F5A623" />
                    <Text style={styles.vendorMetaText}>
                      {vendor.rating} ({vendor.time} min)
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {isClosed && (
              <View style={styles.closedBanner}>
                <Ionicons name="time-outline" size={16} color="#8A5A12" />
                <Text style={styles.closedBannerText}>
                  This vendor is closed right now. You can browse the menu, but
                  ordering is unavailable.
                </Text>
              </View>
            )}

            <View style={styles.menuList}>
              {items.length === 0 && (
                <Text style={styles.emptyText}>
                  This vendor has no menu items yet.
                </Text>
              )}

              {items.map((item) => {
                const qty = getQty(item._id);

                return (
                  <View key={item._id} style={styles.menuItem}>
                    <Image
                      source={{ uri: resolveUrl(item.image) }}
                      style={styles.menuImage}
                    />
                    <View style={styles.menuInfo}>
                      <Text style={styles.menuName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.menuDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                      <Text style={styles.menuPrice}>
                        ₦{item.price.toLocaleString()}
                      </Text>
                    </View>

                    {qty === 0 ? (
                      <Pressable
                        style={[
                          styles.addBtn,
                          isClosed && styles.addBtnDisabled,
                        ]}
                        onPress={() => handleAdd(item)}
                        disabled={isClosed}
                        accessibilityLabel={`Add ${item.name}`}
                      >
                        <Ionicons name="add" size={20} color="#FFFFFF" />
                      </Pressable>
                    ) : (
                      <View style={styles.qtyRow}>
                        <Pressable
                          style={styles.qtyBtn}
                          onPress={() => updateQuantity(item._id, -1)}
                        >
                          <Ionicons
                            name="remove"
                            size={16}
                            color={theme.primary}
                          />
                        </Pressable>
                        <Text style={styles.qtyText}>{qty}</Text>
                        <Pressable
                          style={[
                            styles.qtyBtn,
                            isClosed && styles.qtyBtnDisabled,
                          ]}
                          onPress={() => handleAdd(item)}
                          disabled={isClosed}
                          accessibilityLabel={`Add another ${item.name}`}
                        >
                          <Ionicons
                            name="add"
                            size={16}
                            color={isClosed ? theme.textLight : theme.primary}
                          />
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            <View style={{ height: 80 }} />
          </ScrollView>
        )}

        {/* THIS MAKES THE FLOATING CART SHOW UP INSIDE THE MODAL */}
        <FloatingCart />
      </SafeAreaView>
    </Modal>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      height: 60,
    },
    headerBtn: {
      width: 40,
      height: 40,
      justifyContent: "center",
      alignItems: "center",
    },
    headerTitle: { fontSize: 18, fontWeight: "800", color: t.textDark },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    scrollBody: { paddingBottom: 40 },

    errorTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textDark,
      marginTop: 12,
    },
    errorText: {
      fontSize: 13,
      color: t.textGray,
      textAlign: "center",
      marginTop: 6,
      paddingHorizontal: 32,
      lineHeight: 18,
    },
    retryBtn: {
      marginTop: 18,
      paddingHorizontal: 24,
      height: 44,
      borderRadius: 12,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
    emptyText: {
      textAlign: "center",
      color: t.textGray,
      fontSize: 14,
      paddingVertical: 32,
    },

    vendorHeader: {
      height: 200,
      width: "100%",
      position: "relative",
      marginBottom: 20,
    },
    vendorImage: { width: "100%", height: "100%", resizeMode: "cover" },
    vendorOverlay: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      padding: 20,
      backgroundColor: "rgba(0,0,0,0.5)",
    },
    vendorName: {
      fontSize: 28,
      fontWeight: "800",
      color: "#FFFFFF",
      letterSpacing: -0.5,
    },
    vendorMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: 6,
    },
    vendorMetaText: {
      fontSize: 13,
      color: "rgba(255,255,255,0.9)",
      fontWeight: "600",
    },

    closedBanner: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      marginHorizontal: 20,
      marginBottom: 16,
      padding: 12,
      borderRadius: 12,
      backgroundColor: "#FDF5E6",
    },
    closedBannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      color: "#8A5A12",
      fontWeight: "600",
    },

    menuList: { paddingHorizontal: 20 },
    menuItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    menuImage: {
      width: 80,
      height: 80,
      borderRadius: 14,
      backgroundColor: t.surfaceMuted,
    },
    menuInfo: { flex: 1 },
    menuName: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textDark,
      marginBottom: 4,
    },
    menuDesc: {
      fontSize: 12,
      color: t.textGray,
      lineHeight: 18,
      marginBottom: 8,
    },
    menuPrice: { fontSize: 15, fontWeight: "800", color: t.textDark },

    addBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    addBtnDisabled: { backgroundColor: t.textLight },
    qtyBtnDisabled: { opacity: 0.4 },
    qtyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    qtyBtn: {
      width: 28,
      height: 28,
      borderRadius: 8,
      backgroundColor: t.primary + "15",
      justifyContent: "center",
      alignItems: "center",
    },
    qtyText: {
      fontSize: 15,
      fontWeight: "800",
      color: t.textDark,
      minWidth: 16,
      textAlign: "center",
    },
  });
}
