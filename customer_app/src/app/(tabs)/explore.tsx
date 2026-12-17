import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  const { q: qParam } = useLocalSearchParams<{ q?: string }>();

  const styles = createStyles(theme);

  const [query, setQuery] = useState("");
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dishesUnavailable, setDishesUnavailable] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  const incomingQuery = Array.isArray(qParam) ? qParam[0] : qParam;

  useEffect(() => {
    if (incomingQuery) setQuery(incomingQuery);
  }, [incomingQuery]);

  useFocusEffect(
    useCallback(() => {
    let mounted = true;

    const loadExploreData = async () => {
      setLoading(true);
      setError("");
      setDishesUnavailable(false);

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
          setError(vendorsResult.message);
        }

        if (menuResult.success) {
          setItems(menuResult.data.items);
        } else {
          setItems([]);
          setDishesUnavailable(true);
        }
      } catch {
        if (!mounted) return;

        setVendors([]);
        setItems([]);
        setError("Could not load vendors.");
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
    }, [token, reloadKey]),
  );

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

  // With no search typed, the screen lists every vendor grouped by zone,
  // so it is useful before the person has typed anything.
  const vendorsByZone = useMemo(() => {
    const groups = new Map<string, Vendor[]>();

    for (const vendor of vendors) {
      const list = groups.get(vendor.zone) ?? [];
      list.push(vendor);
      groups.set(vendor.zone, list);
    }

    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [vendors]);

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
        "Start a new cart?",
        `Your cart has items from another vendor. Clear it to order from ${payload.vendor}?`,
        [
          {
            text: "Keep cart",
            style: "cancel",
          },
          {
            text: "Clear and add",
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

  const renderSectionHeader = (label: string, count?: number) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{label}</Text>
      {count !== undefined ? (
        <Text style={styles.sectionCount}>{count}</Text>
      ) : null}
    </View>
  );

  const renderVendor = (vendor: Vendor, showZone: boolean) => {
    const meta = [
      ...(showZone ? [vendor.zone] : []),
      ...(vendor.tags ?? []).slice(0, 2),
    ].join(", ");

    return (
      <Pressable
        key={vendor._id}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        onPress={() => setSelectedVendorId(vendor._id)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${vendor.name}`}
      >
        <Image
          source={{ uri: resolveUrl(vendor.image) }}
          style={styles.thumb}
        />

        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {vendor.name}
          </Text>

          {meta ? (
            <Text style={styles.rowMeta} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const renderDish = (item: MenuItem) => {
    const quantity = getQty(item._id);

    return (
      <View key={item._id} style={styles.row}>
        <Image source={{ uri: resolveUrl(item.image) }} style={styles.thumb} />

        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {item.name}
          </Text>

          {item.vendorName ? (
            <Text style={styles.rowMeta} numberOfLines={1}>
              {item.vendorName}
            </Text>
          ) : null}

          <Text style={styles.price}>₦{item.price.toLocaleString()}</Text>
        </View>

        {quantity === 0 ? (
          <Pressable
            style={({ pressed }) => [
              styles.addBtn,
              pressed && styles.rowPressed,
            ]}
            onPress={() => handleAddDish(item)}
            accessibilityRole="button"
            accessibilityLabel={`Add ${item.name} to cart`}
          >
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        ) : (
          <View style={styles.stepper}>
            <Pressable
              style={styles.stepBtn}
              onPress={() => updateQuantity(item._id, -1)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Remove one ${item.name}`}
            >
              <Ionicons name="remove" size={16} color={theme.primary} />
            </Pressable>

            <Text style={styles.quantityText}>{quantity}</Text>

            <Pressable
              style={styles.stepBtn}
              onPress={() => handleAddDish(item)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Add one more ${item.name}`}
            >
              <Ionicons name="add" size={16} color={theme.primary} />
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  const renderBody = () => {
    if (loading) {
      return <ActivityIndicator style={styles.loader} color={theme.primary} />;
    }

    if (error) {
      return (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>Couldn't load vendors</Text>
          <Text style={styles.emptyBody}>{error}</Text>

          <Pressable
            style={({ pressed }) => [
              styles.retryBtn,
              pressed && styles.rowPressed,
            ]}
            onPress={() => setReloadKey((key) => key + 1)}
            accessibilityRole="button"
            accessibilityLabel="Try loading vendors again"
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      );
    }

    if (!hasQuery) {
      if (vendorsByZone.length === 0) {
        return (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No vendors open yet</Text>
            <Text style={styles.emptyBody}>
              Check back soon. Vendors show up here once they're verified.
            </Text>
          </View>
        );
      }

      return vendorsByZone.map(([zone, zoneVendors]) => (
        <View key={zone} style={styles.section}>
          {renderSectionHeader(zone, zoneVendors.length)}
          {zoneVendors.map((vendor) => renderVendor(vendor, false))}
        </View>
      ));
    }

    if (filteredVendors.length === 0 && filteredDishes.length === 0) {
      return (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>
            Nothing matches "{query.trim()}"
          </Text>
          <Text style={styles.emptyBody}>
            Check the spelling, or try a vendor name or zone.
          </Text>
          {dishesUnavailable ? (
            <Text style={styles.noteText}>
              Dish search is unavailable right now.
            </Text>
          ) : null}
        </View>
      );
    }

    return (
      <>
        {filteredVendors.length > 0 && (
          <View style={styles.section}>
            {renderSectionHeader("Vendors", filteredVendors.length)}
            {filteredVendors.map((vendor) => renderVendor(vendor, true))}
          </View>
        )}

        {filteredDishes.length > 0 && (
          <View style={styles.section}>
            {renderSectionHeader("Dishes", filteredDishes.length)}
            {filteredDishes.map(renderDish)}
          </View>
        )}

        {dishesUnavailable ? (
          <Text style={styles.noteText}>
            Dish search is unavailable right now.
          </Text>
        ) : null}
      </>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Explore</Text>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={theme.textLight} />

          <TextInput
            style={styles.searchInput}
            placeholder="Search dishes, vendors or zones"
            placeholderTextColor={theme.textLight}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search dishes, vendors or zones"
          />

          {query.length > 0 && (
            <Pressable
              onPress={() => setQuery("")}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={theme.textLight} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollBody}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {renderBody()}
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
      paddingBottom: 12,
    },
    headerTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 28,
      letterSpacing: -0.6,
      color: t.textDark,
      marginBottom: 14,
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      height: 46,
      paddingHorizontal: 14,
      backgroundColor: t.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: t.border,
    },
    searchInput: {
      flex: 1,
      fontFamily: "Inter_400Regular",
      fontSize: 15,
      color: t.textDark,
    },
    scrollBody: {
      paddingHorizontal: 20,
      paddingBottom: 40,
    },
    loader: {
      marginTop: 48,
    },
    section: {
      marginTop: 12,
      marginBottom: 12,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    sectionTitle: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: t.textDark,
    },
    sectionCount: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    rowPressed: {
      opacity: 0.55,
    },
    thumb: {
      width: 56,
      height: 56,
      borderRadius: 8,
      backgroundColor: t.border,
    },
    rowInfo: {
      flex: 1,
    },
    rowTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 16,
      color: t.textDark,
    },
    rowMeta: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
      marginTop: 2,
    },
    price: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: t.textDark,
      marginTop: 6,
    },
    addBtn: {
      width: 76,
      height: 32,
      borderRadius: 8,
      backgroundColor: t.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    addBtnText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 13,
      color: "#FFFFFF",
    },
    stepper: {
      width: 76,
      height: 32,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: 8,
      borderWidth: 1,
      borderColor: t.primary,
    },
    stepBtn: {
      width: 26,
      height: 30,
      alignItems: "center",
      justifyContent: "center",
    },
    quantityText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: t.textDark,
    },
    emptyWrap: {
      paddingTop: 56,
      gap: 6,
    },
    emptyTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 20,
      color: t.textDark,
    },
    emptyBody: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      lineHeight: 20,
      color: t.textGray,
    },
    noteText: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
      marginTop: 12,
    },
    retryBtn: {
      alignSelf: "flex-start",
      marginTop: 16,
      paddingHorizontal: 22,
      height: 44,
      borderRadius: 10,
      backgroundColor: t.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    retryText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: "#FFFFFF",
    },
  });
}
