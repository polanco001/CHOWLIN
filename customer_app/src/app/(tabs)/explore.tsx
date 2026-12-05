import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import VendorDetailModal from "@/components/VendorDetailModal";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { api, API_BASE_URL, MenuItem, Vendor } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

function resolveUrl(url: string | null | undefined): string {
  if (!url) return "";

  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }

  return `${API_BASE_URL.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

export default function ExploreScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { cart, addItem, updateQuantity, clearCart } = useCart();

  const styles = createStyles(theme);

  const [query, setQuery] = useState("");
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadExploreData = async () => {
      setLoading(true);

      try {
        const [vendorsResult, menuResult] = await Promise.all([
          api.getVendors(),
          api.getAllMenuItems(),
        ]);

        if (!mounted) return;

        if (vendorsResult.success) {
          setVendors(
            vendorsResult.data.vendors.filter(
              (vendor) => vendor.isVerified !== false,
            ),
          );
        } else {
          setVendors([]);
        }

        if (menuResult.success) {
          setItems(menuResult.data.items);
        } else {
          setItems([]);
        }
      } catch {
        if (!mounted) return;

        setVendors([]);
        setItems([]);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void loadExploreData();

    return () => {
      mounted = false;
    };
  }, [token]);

  const q = query.trim().toLowerCase();
  const hasQuery = q.length > 0;

  const filteredVendors = useMemo(() => {
    if (!hasQuery) return [];

    return vendors.filter(
      (vendor) =>
        vendor.name.toLowerCase().includes(q) ||
        vendor.zone.toLowerCase().includes(q) ||
        (vendor.tags ?? []).some((tag) => tag.toLowerCase().includes(q)),
    );
  }, [vendors, q, hasQuery]);

  const filteredDishes = useMemo(() => {
    if (!hasQuery) return [];

    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.vendorName ?? "").toLowerCase().includes(q),
    );
  }, [items, q, hasQuery]);

  const getQty = (id: string): number => {
    return cart.find((cartItem) => cartItem.id === id)?.quantity ?? 0;
  };

  const handleAddDish = (item: MenuItem): void => {
    const payload = {
      id: item._id,
      name: item.name,
      vendorId: item.vendorId,
      vendor: item.vendorName || "Vendor",
      image: item.image,
      price: item.price,
    };

    const result = addItem(payload);

    if (!result.ok) {
      Alert.alert(
        "Different Vendor",
        "Your cart contains items from another vendor. Clear the cart to order from this vendor?",
        [
          {
            text: "Cancel",
            style: "cancel",
          },
          {
            text: "Clear Cart",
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

  const selectedVendor =
    vendors.find((vendor) => vendor._id === selectedVendorId) ?? null;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Explore</Text>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={theme.textLight} />

          <TextInput
            style={styles.searchInput}
            placeholder="Search food, vendors..."
            placeholderTextColor={theme.textLight}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            returnKeyType="search"
          />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody}>
        {loading ? (
          <ActivityIndicator size="large" color={theme.primary} />
        ) : !hasQuery ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>What are you craving?</Text>
            <Text style={styles.emptySubtitle}>
              Search for a meal or vendor.
            </Text>
          </View>
        ) : (
          <>
            {filteredVendors.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>VENDORS</Text>

                {filteredVendors.map((vendor) => (
                  <Pressable
                    key={vendor._id}
                    style={styles.vendorRow}
                    onPress={() => setSelectedVendorId(vendor._id)}
                  >
                    <Image
                      source={{ uri: resolveUrl(vendor.image) }}
                      style={styles.vendorThumb}
                    />

                    <View style={{ flex: 1 }}>
                      <Text style={styles.vendorName}>{vendor.name}</Text>

                      <Text style={styles.vendorMeta}>{vendor.zone}</Text>
                    </View>

                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={theme.textLight}
                    />
                  </Pressable>
                ))}
              </View>
            )}

            {filteredDishes.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>DISHES</Text>

                {filteredDishes.map((item) => {
                  const quantity = getQty(item._id);

                  return (
                    <View key={item._id} style={styles.dishRow}>
                      <Image
                        source={{ uri: resolveUrl(item.image) }}
                        style={styles.dishThumb}
                      />

                      <View style={styles.dishInfo}>
                        <Text style={styles.dishName}>{item.name}</Text>

                        {item.vendorName ? (
                          <Text style={styles.dishVendor}>
                            {item.vendorName}
                          </Text>
                        ) : null}

                        <Text style={styles.dishPrice}>
                          ₦{item.price.toLocaleString()}
                        </Text>
                      </View>

                      {quantity === 0 ? (
                        <Pressable
                          style={styles.addBtn}
                          onPress={() => handleAddDish(item)}
                        >
                          <Ionicons name="add" size={18} color="#FFFFFF" />
                        </Pressable>
                      ) : (
                        <View style={styles.qtyRow}>
                          <Pressable
                            onPress={() => updateQuantity(item._id, -1)}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="remove"
                              size={16}
                              color={theme.primary}
                            />
                          </Pressable>

                          <Text style={styles.quantityText}>{quantity}</Text>

                          <Pressable
                            onPress={() => handleAddDish(item)}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="add"
                              size={16}
                              color={theme.primary}
                            />
                          </Pressable>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {filteredVendors.length === 0 && filteredDishes.length === 0 && (
              <View style={styles.emptyWrap}>
                <Ionicons
                  name="search-outline"
                  size={34}
                  color={theme.textLight}
                />

                <Text style={styles.emptyTitle}>No results found</Text>

                <Text style={styles.emptySubtitle}>
                  Try another food or vendor name.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <VendorDetailModal
        vendorId={selectedVendorId}
        vendor={selectedVendor}
        onClose={() => setSelectedVendorId(null)}
      />
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.background,
    },
    header: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 16,
    },
    headerTitle: {
      fontSize: 32,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 16,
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
    },
    searchInput: {
      flex: 1,
      fontSize: 15,
      color: t.textDark,
    },
    scrollBody: {
      paddingHorizontal: 20,
      paddingBottom: 30,
    },
    emptyWrap: {
      alignItems: "center",
      paddingTop: 60,
      gap: 10,
    },
    emptyTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: t.textDark,
      textAlign: "center",
    },
    emptySubtitle: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
    },
    section: {
      marginBottom: 24,
    },
    sectionTitle: {
      fontSize: 11,
      fontWeight: "800",
      color: t.textGray,
      marginBottom: 12,
    },
    vendorRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    vendorThumb: {
      width: 60,
      height: 60,
      borderRadius: 12,
      marginRight: 12,
      backgroundColor: t.border,
    },
    vendorName: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textDark,
    },
    vendorMeta: {
      fontSize: 12,
      color: t.textGray,
      marginTop: 4,
    },
    dishRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    dishThumb: {
      width: 64,
      height: 64,
      borderRadius: 12,
      marginRight: 12,
      backgroundColor: t.border,
    },
    dishInfo: {
      flex: 1,
    },
    dishName: {
      fontSize: 15,
      fontWeight: "700",
      color: t.textDark,
    },
    dishVendor: {
      fontSize: 12,
      color: t.textGray,
      marginTop: 3,
    },
    dishPrice: {
      fontSize: 14,
      fontWeight: "800",
      color: t.textDark,
      marginTop: 4,
    },
    addBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    qtyRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 8,
    },
    quantityText: {
      color: t.textDark,
      fontWeight: "700",
    },
  });
}
