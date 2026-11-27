import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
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
import { api, DropoffPoint } from "@/services/api";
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

  const [dropoffPoints, setDropoffPoints] = useState<DropoffPoint[]>([]);
  const [selectedPoint, setSelectedPoint] = useState<DropoffPoint | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [zonesLoading, setZonesLoading] = useState(true);

  const [deliveryFeeKobo, setDeliveryFeeKobo] = useState<number | null>(null);
  const [serviceFeeKobo, setServiceFeeKobo] = useState(0);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");

  // One key per cart screen. A double tap returns the same order.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());

  useEffect(() => {
    api.getDropoffPoints().then((res) => {
      if (res.success) setDropoffPoints(res.data.dropoffPoints);
      setZonesLoading(false);
    });
  }, []);

  // Ask the backend for the fee when the drop-off point or cart changes.
  useEffect(() => {
    if (!selectedPoint || cart.length === 0 || !token) {
      setDeliveryFeeKobo(null);
      setServiceFeeKobo(0);
      return;
    }

    let cancelled = false;
    setQuoting(true);
    setQuoteError("");

    api.getQuote(token, cart[0].vendorId, selectedPoint.id).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) {
        setDeliveryFeeKobo(res.data.fee_kobo);
        setServiceFeeKobo(res.data.service_fee_kobo ?? 0);
      } else {
        setQuoteError(res.message || "Delivery not available");
        setDeliveryFeeKobo(null);
        setServiceFeeKobo(0);
      }
      setQuoting(false);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedPoint, cart, token]);

  const handleCheckout = async () => {
    if (!address.trim()) return alert("Please enter your address details.");
    if (phone.replace(/\D/g, "").length < 10)
      return alert("Please enter a valid phone number.");
    if (!token) return alert("You must be logged in to checkout.");
    if (!selectedPoint) return alert("Please select a drop-off point.");
    if (deliveryFeeKobo === null)
      return alert("Delivery is not available for this route.");

    setLoading(true);

    const payload = {
      vendorId: cart[0].vendorId,
      items: cart.map((item) => ({
        menuItemId: item.id,
        quantity: item.quantity,
      })),
      dropOffPointId: selectedPoint.id,
      deliveryAddress: address.trim(),
      phone: phone.trim(),
      deliveryNote: note.trim() || undefined,
    };

    const result = await api.checkout(token, payload, idempotencyKey);
    setLoading(false);

    if (result.success) {
      clearCart();
      router.replace(
        `/order/${result.data.order_id || result.data.data.order_id}`,
      );
    } else {
      alert(result.message || "Failed to place order.");
    }
  };

  // For display only. The database works out the real total when the order is created.
  const totalNaira =
    cartTotal + ((deliveryFeeKobo ?? 0) + serviceFeeKobo) / 100;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.headerBtn}>
          <Ionicons name="arrow-back" size={24} color={theme.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>Your Cart</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.vendorHeader}>
          <Text style={styles.vendorLabel}>ORDERING FROM</Text>
          <Text style={styles.vendorName}>{cart[0]?.vendor || "Vendor"}</Text>
        </View>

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

        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Delivery Details</Text>

          <Text style={styles.label}>Select Drop-off Point *</Text>
          {zonesLoading ? (
            <ActivityIndicator />
          ) : (
            <Pressable
              style={styles.dropdown}
              onPress={() => setShowDropdown(true)}
            >
              <Text
                style={
                  selectedPoint
                    ? styles.dropdownText
                    : styles.dropdownPlaceholder
                }
              >
                {selectedPoint ? selectedPoint.name : "Choose a location..."}
              </Text>
              <Ionicons name="chevron-down" size={20} color={theme.textGray} />
            </Pressable>
          )}

          <Text style={styles.label}>Block / Room / Landmark *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Block B, Room 12, beside the water tank"
            value={address}
            onChangeText={setAddress}
          />

          <Text style={styles.label}>Phone Number *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 08012345678"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={15}
          />

          <Text style={styles.label}>Delivery Note (Optional)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Call me when you arrive"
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
            {!selectedPoint ? (
              <Text style={styles.summaryHint}>Choose a drop-off point</Text>
            ) : quoting ? (
              <ActivityIndicator size="small" />
            ) : quoteError ? (
              <Text style={styles.errorText}>{quoteError}</Text>
            ) : (
              <Text style={styles.summaryValue}>
                ₦{((deliveryFeeKobo ?? 0) / 100).toLocaleString()}
              </Text>
            )}
          </View>

          {serviceFeeKobo > 0 && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Service Fee</Text>
              <Text style={styles.summaryValue}>
                ₦{(serviceFeeKobo / 100).toLocaleString()}
              </Text>
            </View>
          )}

          <View style={styles.divider} />

          <View style={styles.summaryRow}>
            <Text style={styles.totalLabel}>Total</Text>
            {deliveryFeeKobo === null ? (
              <Text style={styles.summaryHint}>Shown after you choose</Text>
            ) : (
              <Text style={styles.totalValue}>
                ₦{totalNaira.toLocaleString()}
              </Text>
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={[
            styles.checkoutBtn,
            (loading || quoting || deliveryFeeKobo === null) &&
              styles.checkoutBtnDisabled,
          ]}
          onPress={handleCheckout}
          disabled={
            loading || quoting || !!quoteError || deliveryFeeKobo === null
          }
        >
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.checkoutBtnText}>
              {deliveryFeeKobo === null
                ? "Choose a drop-off point"
                : `Place Order • ₦${totalNaira.toLocaleString()}`}
            </Text>
          )}
        </Pressable>
      </View>

      <Modal visible={showDropdown} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Drop-off Point</Text>
            <FlatList
              data={dropoffPoints}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.modalItem}
                  onPress={() => {
                    setSelectedPoint(item);
                    setShowDropdown(false);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalItemText}>{item.name}</Text>
                    <Text style={styles.modalItemZone}>{item.zone_name}</Text>
                  </View>
                  {selectedPoint?.id === item.id && (
                    <Ionicons
                      name="checkmark"
                      size={20}
                      color={theme.primary}
                    />
                  )}
                </Pressable>
              )}
            />
            <Pressable
              style={styles.modalClose}
              onPress={() => setShowDropdown(false)}
            >
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    vendorHeader: { marginVertical: 20 },
    vendorLabel: {
      fontSize: 10,
      fontWeight: "700",
      color: t.textLight,
      letterSpacing: 1.5,
      marginBottom: 4,
    },
    vendorName: { fontSize: 20, fontWeight: "800", color: t.textDark },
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
    dropdown: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: t.card,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 16,
    },
    dropdownText: { fontSize: 15, color: t.textDark },
    dropdownPlaceholder: { fontSize: 15, color: t.textLight },
    summary: {
      marginTop: 10,
      padding: 20,
      backgroundColor: t.surfaceMuted,
      borderRadius: 16,
    },
    summaryRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 12,
    },
    summaryLabel: { fontSize: 14, color: t.textGray },
    summaryValue: { fontSize: 14, fontWeight: "600", color: t.textDark },
    summaryHint: { fontSize: 12, color: t.textLight },
    errorText: {
      color: "#DC2626",
      fontSize: 12,
      flexShrink: 1,
      textAlign: "right",
      marginLeft: 12,
    },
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
    checkoutBtnDisabled: { opacity: 0.5 },
    checkoutBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "flex-end",
    },
    modalContent: {
      backgroundColor: t.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      maxHeight: "70%",
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 16,
      textAlign: "center",
    },
    modalItem: {
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    modalItemText: { fontSize: 16, color: t.textDark },
    modalItemZone: { fontSize: 12, color: t.textLight, marginTop: 2 },
    modalClose: { marginTop: 20, paddingVertical: 16, alignItems: "center" },
    modalCloseText: { fontSize: 16, color: "#DC2626", fontWeight: "700" },
  });
}
