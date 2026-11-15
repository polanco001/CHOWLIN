import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { api, Zone } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

export default function CartScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { token } = useAuth();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { cart, updateQuantity, cartTotal, clearCart } = useCart();

  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  // NEW: State for delivery zones
  const [zones, setZones] = useState<Zone[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  // NEW: Fetch the real zones from the backend on mount
  useEffect(() => {
    api.getZones().then((res) => {
      if (res.success && res.data.zones.length > 0) {
        setZones(res.data.zones);
        setSelectedZoneId(res.data.zones[0].id); // Default to first zone
      }
    });
  }, []);

  const selectedZone = zones.find((z) => z.id === selectedZoneId);
  const deliveryFeeNaira = selectedZone ? selectedZone.fee_kobo / 100 : 0;

  // Calculate total dynamically based on selected zone
  const finalTotal = cartTotal + (cart.length > 0 ? deliveryFeeNaira : 0);

  const handleClearCart = () => {
    Alert.alert(
      "Clear Cart",
      "Are you sure you want to remove all items from your cart?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Clear", style: "destructive", onPress: () => clearCart() },
      ],
    );
  };

  const handleCheckout = async () => {
    if (!address.trim()) {
      alert("Please enter your delivery address.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 10) {
      alert("Please enter a valid phone number (at least 10 digits).");
      return;
    }
    if (!token) {
      alert("You must be logged in to checkout.");
      return;
    }
    if (!selectedZoneId) {
      alert("Please select a delivery zone.");
      return;
    }

    setLoading(true);

    // Send the deliveryZoneId to the backend. NO delivery fee is sent.
    const payload = {
      vendorId: cart[0].vendorId,
      items: cart.map((item) => ({
        menuItemId: item.id,
        quantity: item.quantity,
      })),
      deliveryZoneId: selectedZoneId, // NEW
      deliveryAddress: address.trim(),
      phone: phone.trim(),
      deliveryNote: note.trim() || undefined,
    };

    const result = await api.checkout(token, payload);

    setLoading(false);

    if (result.success) {
      clearCart();
      const newOrderId = result.data?.order_id || result.data?.data?.order_id;

      if (newOrderId) {
        router.replace(`/order/${newOrderId}`);
      } else {
        router.replace("/(tabs)/orders");
      }
    } else {
      alert(result.message || "Failed to place order.");
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.headerBtn}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={24} color={theme.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>Your Cart</Text>

        {cart.length > 0 ? (
          <Pressable
            onPress={handleClearCart}
            style={styles.headerBtn}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={22} color="#DC2626" />
          </Pressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        {cart.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="cart-outline" size={64} color={theme.textLight} />
            <Text style={styles.emptyTitle}>Your cart is empty</Text>
            <Pressable onPress={() => router.back()} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>Browse Vendors</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.vendorHeader}>
              <Text style={styles.vendorLabel}>ORDERING FROM</Text>
              <Text style={styles.vendorName}>{cart[0].vendor}</Text>
            </View>

            <View style={styles.itemsList}>
              {cart.map((item) => (
                <View key={item.id} style={styles.cartItem}>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.itemPrice}>
                      ₦{item.price.toLocaleString()}
                    </Text>
                  </View>

                  <View style={styles.qtyRow}>
                    <Pressable
                      style={styles.qtyBtn}
                      onPress={() => updateQuantity(item.id, -1)}
                    >
                      <Ionicons name="remove" size={16} color={theme.primary} />
                    </Pressable>
                    <Text style={styles.qtyText}>{item.quantity}</Text>
                    <Pressable
                      style={styles.qtyBtn}
                      onPress={() => updateQuantity(item.id, 1)}
                    >
                      <Ionicons name="add" size={16} color={theme.primary} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>

            <View style={styles.formSection}>
              <Text style={styles.sectionTitle}>Delivery Details</Text>

              {/* NEW: Zone Selection */}
              <Text style={styles.label}>Select Delivery Zone *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 10, marginBottom: 16 }}
              >
                {zones.map((z) => (
                  <Pressable
                    key={z.id}
                    style={[
                      styles.zoneChip,
                      selectedZoneId === z.id && styles.zoneChipActive,
                    ]}
                    onPress={() => setSelectedZoneId(z.id)}
                  >
                    <Text
                      style={[
                        styles.zoneChipText,
                        selectedZoneId === z.id && styles.zoneChipTextActive,
                      ]}
                    >
                      {z.name} (₦{z.fee_kobo / 100})
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.label}>Delivery Address *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Hostel B, Room 12"
                placeholderTextColor={theme.textLight}
                value={address}
                onChangeText={setAddress}
              />

              <Text style={styles.label}>Phone Number *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 08012345678"
                placeholderTextColor={theme.textLight}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                maxLength={15}
              />

              <Text style={styles.label}>Delivery Note (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Call me when you arrive"
                placeholderTextColor={theme.textLight}
                value={note}
                onChangeText={setNote}
              />
            </View>

            <View style={styles.summary}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Subtotal</Text>
                <Text style={styles.summaryValue}>
                  ₦{cartTotal.toLocaleString()}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Delivery Fee</Text>
                <Text style={styles.summaryValue}>
                  ₦{deliveryFeeNaira.toLocaleString()}
                </Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.summaryRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>
                  ₦{finalTotal.toLocaleString()}
                </Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {cart.length > 0 && (
        <View style={styles.footer}>
          <Pressable
            style={styles.checkoutBtn}
            onPress={handleCheckout}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.checkoutBtnText}>
                Place Order • ₦{finalTotal.toLocaleString()}
              </Text>
            )}
          </Pressable>
        </View>
      )}
    </SafeAreaView>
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
    scrollBody: { paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 },

    emptyBox: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 100,
    },
    emptyTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: t.textDark,
      marginTop: 20,
    },
    emptyBtn: {
      marginTop: 24,
      paddingVertical: 14,
      paddingHorizontal: 24,
      backgroundColor: t.primary + "15",
      borderRadius: 12,
    },
    emptyBtnText: { color: t.primary, fontWeight: "800", fontSize: 15 },

    vendorHeader: { marginVertical: 20 },
    vendorLabel: {
      fontSize: 10,
      fontWeight: "700",
      color: t.textLight,
      letterSpacing: 1.5,
      marginBottom: 4,
    },
    vendorName: { fontSize: 20, fontWeight: "800", color: t.textDark },

    itemsList: { marginBottom: 20 },
    cartItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    itemInfo: { flex: 1, paddingRight: 16 },
    itemName: {
      fontSize: 16,
      fontWeight: "600",
      color: t.textDark,
      marginBottom: 4,
    },
    itemPrice: { fontSize: 14, fontWeight: "800", color: t.primary },

    qtyRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    qtyBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: t.primary + "10",
      justifyContent: "center",
      alignItems: "center",
    },
    qtyText: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      minWidth: 16,
      textAlign: "center",
    },

    formSection: { marginTop: 10, marginBottom: 20 },
    sectionTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 16,
    },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textGray,
      marginBottom: 8,
    },
    input: {
      backgroundColor: t.card,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: t.textDark,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 16,
    },

    // NEW STYLES FOR ZONES
    zoneChip: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
    },
    zoneChipActive: {
      backgroundColor: t.primary,
      borderColor: t.primary,
    },
    zoneChipText: {
      fontSize: 14,
      fontWeight: "600",
      color: t.textDark,
    },
    zoneChipTextActive: {
      color: "#FFFFFF",
    },

    summary: {
      marginTop: 10,
      padding: 20,
      backgroundColor: t.surfaceMuted,
      borderRadius: 16,
    },
    summaryRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    summaryLabel: { fontSize: 14, color: t.textGray },
    summaryValue: { fontSize: 14, fontWeight: "600", color: t.textDark },
    divider: { height: 1, backgroundColor: t.border, marginVertical: 12 },
    totalLabel: { fontSize: 18, fontWeight: "800", color: t.textDark },
    totalValue: { fontSize: 20, fontWeight: "800", color: t.primary },

    footer: {
      padding: 20,
      paddingBottom: 20,
      borderTopWidth: 1,
      borderTopColor: t.hairline,
      backgroundColor: t.background,
    },
    checkoutBtn: {
      backgroundColor: t.primary,
      height: 56,
      borderRadius: 16,
      justifyContent: "center",
      alignItems: "center",
    },
    checkoutBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  });
}
