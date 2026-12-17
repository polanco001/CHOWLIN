import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { loadSavedAddresses, type SavedAddress } from "@/lib/addresses";
import { api, DropoffPoint } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

function normaliseNigerianPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("234")) return `0${digits.slice(3)}`;
  return digits;
}

export default function CheckoutScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const { token, user, updateUser } = useAuth();
  const { cart, cartTotal, clearCart } = useCart();

  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);

  const [dropoffPoints, setDropoffPoints] = useState<DropoffPoint[]>([]);
  const [selectedPoint, setSelectedPoint] = useState<DropoffPoint | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [zonesLoading, setZonesLoading] = useState(true);

  const [deliveryFeeKobo, setDeliveryFeeKobo] = useState<number | null>(null);
  const [serviceFeeKobo, setServiceFeeKobo] = useState(0);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [loading, setLoading] = useState(false);

  const [idempotencyKey] = useState(() => Crypto.randomUUID());

  const formatNaira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

  useEffect(() => {
    if (user?.phone) {
      setPhone((current) => current || user.phone || "");
    }
  }, [user?.phone]);

  useEffect(() => {
    let active = true;

    (async () => {
      const stored = await loadSavedAddresses(user?.id);
      if (active) setSavedAddresses(stored);
    })();

    return () => {
      active = false;
    };
  }, [user?.id]);

  const sortedDropoffPoints = useMemo(() => {
    if (!user?.lastZone) return dropoffPoints;

    return [...dropoffPoints].sort(
      (a, b) =>
        Number(b.zone_id === user.lastZone) -
        Number(a.zone_id === user.lastZone),
    );
  }, [dropoffPoints, user?.lastZone]);

  useEffect(() => {
    let cancelled = false;

    const loadDropoffPoints = async () => {
      try {
        const res = await api.getDropoffPoints();

        if (cancelled) return;

        if (res.success) {
          setDropoffPoints(res.data.dropoffPoints);
        } else {
          setQuoteError(res.message || "Unable to load drop-off points.");
        }
      } catch (error) {
        if (!cancelled) {
          setQuoteError(
            error instanceof Error
              ? error.message
              : "Unable to load drop-off points.",
          );
        }
      } finally {
        if (!cancelled) setZonesLoading(false);
      }
    };

    loadDropoffPoints();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedPoint || cart.length === 0 || !token) {
      setDeliveryFeeKobo(null);
      setServiceFeeKobo(0);
      setQuoteError("");
      setQuoting(false);
      return;
    }

    let cancelled = false;

    const loadQuote = async () => {
      setQuoting(true);
      setQuoteError("");

      try {
        const res = await api.getQuote(
          token,
          cart[0].vendorId,
          selectedPoint.id,
        );

        if (cancelled) return;

        if (res.success && res.data) {
          setDeliveryFeeKobo(res.data.fee_kobo);
          setServiceFeeKobo(res.data.service_fee_kobo ?? 0);
        } else {
          setDeliveryFeeKobo(null);
          setServiceFeeKobo(0);
          setQuoteError(
            res.message || "Delivery is unavailable for this route.",
          );
        }
      } catch (error) {
        if (cancelled) return;

        setDeliveryFeeKobo(null);
        setServiceFeeKobo(0);
        setQuoteError(
          error instanceof Error
            ? error.message
            : "Unable to calculate delivery fee.",
        );
      } finally {
        if (!cancelled) setQuoting(false);
      }
    };

    loadQuote();

    return () => {
      cancelled = true;
    };
  }, [selectedPoint, cart, token]);

  const totalNaira =
    cartTotal + ((deliveryFeeKobo ?? 0) + serviceFeeKobo) / 100;

  const handleContinue = async () => {
    if (cart.length === 0) {
      Alert.alert("Empty basket", "Add food to your basket first.");
      return;
    }

    if (!token) {
      Alert.alert("Login required", "Please log in to continue.");
      return;
    }

    if (!selectedPoint) {
      Alert.alert("Drop-off point", "Choose where we should deliver.");
      return;
    }

    if (address.trim().length < 5) {
      Alert.alert(
        "Delivery address",
        "Enter at least 5 characters for your block, room or landmark.",
      );
      return;
    }

    const cleanPhone = normaliseNigerianPhone(phone);
    if (!/^0[789][01]\d{8}$/.test(cleanPhone)) {
      Alert.alert(
        "Phone number",
        "Enter a valid Nigerian phone number, e.g. 08012345678.",
      );
      return;
    }

    if (quoting) {
      Alert.alert("Please wait", "Your delivery fee is being calculated.");
      return;
    }

    if (deliveryFeeKobo === null || quoteError) {
      Alert.alert(
        "Delivery unavailable",
        quoteError || "We cannot deliver to this location.",
      );
      return;
    }

    if (loading) return;

    setLoading(true);

    const payload = {
      vendorId: cart[0].vendorId,
      items: cart.map((item) => ({
        menuItemId: item.id,
        quantity: item.quantity,
      })),
      dropOffPointId: selectedPoint.id,
      deliveryAddress: address.trim(),
      phone: cleanPhone,
      deliveryNote: note.trim() || undefined,
    };

    try {
      const result = await api.checkout(token, payload, idempotencyKey);

      if (result.success) {
        const orderId = result.data.order_id;

        if (!orderId) {
          Alert.alert(
            "Order reference unavailable",
            "Your order may have been created. Check your orders before trying again.",
          );
          return;
        }

        clearCart();

        if (cleanPhone !== (user?.phone ?? "")) {
          api
            .updateProfile({ phone: cleanPhone }, token)
            .then((res) => {
              if (res.success && res.data?.user) updateUser(res.data.user);
            })
            .catch(() => {});
        }

        router.push({
          pathname: "/payment/[id]",
          params: { id: orderId },
        });
      } else {
        Alert.alert("Checkout failed", result.message || "Please try again.");
      }
    } catch (error) {
      Alert.alert(
        "Checkout failed",
        error instanceof Error
          ? error.message
          : "Unable to place your order. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <Pressable
        onPress={() => router.back()}
        style={styles.backButton}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="arrow-back" size={24} color={theme.textDark} />
      </Pressable>
      <Text style={styles.headerTitle}>Checkout</Text>
    </View>
  );

  if (cart.length === 0) {
    return (
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        {header}

        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>Your basket is empty</Text>
          <Text style={styles.emptyBody}>
            Add something from a vendor before checking out.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>Back to food</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const continueDisabled =
    loading || quoting || deliveryFeeKobo === null || !!quoteError;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {header}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sectionTitle}>Delivery</Text>

        <Text style={styles.label}>Drop-off point</Text>

        {zonesLoading ? (
          <ActivityIndicator
            color={theme.primary}
            style={styles.dropdownLoader}
          />
        ) : (
          <Pressable
            style={styles.dropdown}
            onPress={() => setShowDropdown(true)}
            accessibilityRole="button"
            accessibilityLabel="Choose drop-off point"
          >
            <Text
              style={[
                styles.dropdownText,
                !selectedPoint && styles.placeholder,
              ]}
              numberOfLines={1}
            >
              {selectedPoint
                ? `${selectedPoint.name}, ${selectedPoint.zone_name}`
                : "Choose a drop-off point"}
            </Text>
            <Ionicons name="chevron-down" size={18} color={theme.textGray} />
          </Pressable>
        )}

        {savedAddresses.length > 0 && (
          <>
            <Text style={styles.label}>Saved addresses</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.savedRow}
            >
              {savedAddresses.map((item) => {
                const selected = address.trim() === item.address;

                return (
                  <Pressable
                    key={item.id}
                    style={[
                      styles.savedChip,
                      selected && styles.savedChipOn,
                    ]}
                    onPress={() => setAddress(item.address)}
                  >
                    <Ionicons
                      name="location-outline"
                      size={14}
                      color={selected ? "#FFFFFF" : theme.primary}
                    />
                    <Text
                      style={[
                        styles.savedChipText,
                        selected && styles.savedChipTextOn,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        <Text style={styles.label}>Block, room or landmark</Text>
        <TextInput
          style={styles.input}
          value={address}
          onChangeText={setAddress}
          placeholder="Block B, Room 12"
          placeholderTextColor={theme.textLight}
          maxLength={300}
        />

        <Text style={styles.label}>Phone number</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="08012345678"
          placeholderTextColor={theme.textLight}
          keyboardType="phone-pad"
          maxLength={15}
        />

        <Text style={styles.label}>Note for the rider (optional)</Text>
        <TextInput
          style={[styles.input, styles.noteInput]}
          value={note}
          onChangeText={setNote}
          placeholder="Gate code, who to ask for"
          placeholderTextColor={theme.textLight}
          maxLength={300}
          multiline
        />

        <View style={styles.orderSection}>
          <Text style={styles.sectionTitle}>Your order</Text>
          <Text style={styles.sectionMeta}>
            From {cart[0]?.vendor || "your vendor"}
          </Text>

          {cart.map((item) => (
            <View key={item.id} style={styles.orderItem}>
              <Text style={styles.orderItemQty}>{item.quantity} ×</Text>
              <Text style={styles.orderItemName}>{item.name}</Text>
              <Text style={styles.orderItemPrice}>
                {formatNaira(item.price * item.quantity)}
              </Text>
            </View>
          ))}

          <View style={styles.summaryDivider} />

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>{formatNaira(cartTotal)}</Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Delivery fee</Text>
            {quoting ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : deliveryFeeKobo === null ? (
              <Text style={styles.pendingText}>
                {selectedPoint ? "Unavailable" : "Choose a drop-off point"}
              </Text>
            ) : (
              <Text style={styles.summaryValue}>
                {formatNaira(deliveryFeeKobo / 100)}
              </Text>
            )}
          </View>

          {serviceFeeKobo > 0 && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Service fee</Text>
              <Text style={styles.summaryValue}>
                {formatNaira(serviceFeeKobo / 100)}
              </Text>
            </View>
          )}

          {!!quoteError && <Text style={styles.errorText}>{quoteError}</Text>}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerTotal}>
          <Text style={styles.footerCaption}>Total</Text>
          <Text style={styles.footerAmount}>
            {deliveryFeeKobo === null ? "Pending" : formatNaira(totalNaira)}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.continueButton,
            continueDisabled && styles.disabledButton,
            pressed && !continueDisabled && styles.pressed,
          ]}
          disabled={continueDisabled}
          onPress={handleContinue}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.continueButtonText}>Continue to payment</Text>
          )}
        </Pressable>
      </View>

      <Modal
        visible={showDropdown}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDropdown(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setShowDropdown(false)}
            accessibilityLabel="Close drop-off list"
          />

          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Drop-off point</Text>

            {sortedDropoffPoints.length === 0 ? (
              <Text style={styles.emptyPoints}>
                No drop-off points are available right now.
              </Text>
            ) : (
              <FlatList
                data={sortedDropoffPoints}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => {
                  const selected = selectedPoint?.id === item.id;

                  return (
                    <Pressable
                      style={({ pressed }) => [
                        styles.modalItem,
                        pressed && styles.pressed,
                      ]}
                      onPress={() => {
                        setSelectedPoint(item);
                        setShowDropdown(false);
                      }}
                    >
                      <View style={styles.modalItemText}>
                        <Text style={styles.modalItemName}>{item.name}</Text>
                        <Text style={styles.modalItemZone}>
                          {item.zone_name}
                        </Text>
                      </View>
                      {selected && (
                        <Ionicons
                          name="checkmark"
                          size={20}
                          color={theme.primary}
                        />
                      )}
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    pressed: { opacity: 0.8 },

    header: {
      height: 56,
      paddingHorizontal: 16,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    backButton: {
      width: 36,
      height: 40,
      justifyContent: "center",
    },
    headerTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 22,
      letterSpacing: -0.4,
      color: t.textDark,
    },

    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 32,
    },
    sectionTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 20,
      letterSpacing: -0.3,
      color: t.textDark,
      marginBottom: 14,
    },
    sectionMeta: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
      marginTop: -10,
      marginBottom: 8,
    },
    savedRow: {
      flexDirection: "row",
      gap: 8,
      paddingBottom: 12,
      paddingRight: 12,
    },
    savedChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: t.surfaceMuted,
      borderWidth: 1,
      borderColor: t.border,
    },
    savedChipOn: {
      backgroundColor: t.primary,
      borderColor: t.primary,
    },
    savedChipText: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textDark,
      maxWidth: 160,
    },
    savedChipTextOn: { color: "#FFFFFF" },
    label: {
      fontFamily: "Inter_500Medium",
      fontSize: 13,
      color: t.textGray,
      marginBottom: 6,
    },
    dropdownLoader: {
      alignSelf: "flex-start",
      marginBottom: 18,
    },
    dropdown: {
      height: 48,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.card,
      borderRadius: 10,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 18,
    },
    dropdownText: {
      flex: 1,
      fontFamily: "Inter_500Medium",
      fontSize: 15,
      color: t.textDark,
    },
    placeholder: {
      fontFamily: "Inter_400Regular",
      color: t.textLight,
    },
    input: {
      height: 48,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.card,
      paddingHorizontal: 14,
      fontFamily: "Inter_400Regular",
      fontSize: 15,
      color: t.textDark,
      marginBottom: 18,
    },
    noteInput: {
      height: 88,
      textAlignVertical: "top",
      paddingTop: 13,
    },

    orderSection: {
      marginTop: 18,
      paddingTop: 24,
      borderTopWidth: 1,
      borderTopColor: t.hairline,
    },
    orderItem: {
      flexDirection: "row",
      alignItems: "baseline",
      paddingVertical: 8,
      gap: 8,
    },
    orderItemQty: {
      minWidth: 28,
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: t.textGray,
    },
    orderItemName: {
      flex: 1,
      fontFamily: "Inter_500Medium",
      fontSize: 15,
      color: t.textDark,
    },
    orderItemPrice: {
      fontFamily: "Inter_500Medium",
      fontSize: 15,
      color: t.textDark,
    },
    summaryDivider: {
      height: 1,
      backgroundColor: t.hairline,
      marginVertical: 12,
    },
    summaryRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
      gap: 10,
    },
    summaryLabel: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: t.textGray,
    },
    summaryValue: {
      fontFamily: "Inter_500Medium",
      fontSize: 14,
      color: t.textDark,
    },
    pendingText: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: t.textLight,
    },
    errorText: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      lineHeight: 19,
      color: "#C62828",
      marginTop: 2,
    },

    footer: {
      backgroundColor: t.background,
      borderTopWidth: 1,
      borderTopColor: t.hairline,
      paddingHorizontal: 20,
      paddingVertical: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
    },
    footerTotal: { flex: 1 },
    footerCaption: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
    },
    footerAmount: {
      fontFamily: "Outfit_700Bold",
      fontSize: 22,
      letterSpacing: -0.4,
      color: t.textDark,
      marginTop: 1,
    },
    continueButton: {
      flex: 1.3,
      height: 50,
      borderRadius: 10,
      backgroundColor: t.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    disabledButton: { opacity: 0.4 },
    continueButtonText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 15,
      color: "#FFFFFF",
    },

    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: 28,
      paddingBottom: 80,
    },
    emptyTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 22,
      letterSpacing: -0.3,
      color: t.textDark,
      marginBottom: 6,
    },
    emptyBody: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      lineHeight: 21,
      color: t.textGray,
    },
    primaryButton: {
      alignSelf: "flex-start",
      marginTop: 22,
      backgroundColor: t.primary,
      paddingHorizontal: 22,
      height: 46,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryButtonText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: "#FFFFFF",
    },

    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.4)",
      justifyContent: "flex-end",
    },
    modalBackdrop: {
      flex: 1,
    },
    modalContent: {
      backgroundColor: t.background,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 24,
      maxHeight: "70%",
    },
    modalHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: t.border,
      alignSelf: "center",
      marginBottom: 16,
    },
    modalTitle: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 20,
      letterSpacing: -0.3,
      color: t.textDark,
      marginBottom: 6,
    },
    emptyPoints: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: t.textGray,
      paddingVertical: 24,
    },
    modalItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
      gap: 12,
    },
    modalItemText: { flex: 1 },
    modalItemName: {
      fontFamily: "Inter_500Medium",
      fontSize: 15,
      color: t.textDark,
    },
    modalItemZone: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
      marginTop: 2,
    },
  });
}
