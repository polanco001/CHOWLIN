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
import { api, DropoffPoint } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

export default function CheckoutScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const { token } = useAuth();
  const { cart, cartTotal, clearCart } = useCart();

  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");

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
      Alert.alert("Delivery location", "Please select a drop-off point.");
      return;
    }

    if (!address.trim()) {
      Alert.alert("Delivery address", "Enter your block, room or landmark.");
      return;
    }

    if (phone.replace(/\D/g, "").length < 10) {
      Alert.alert("Phone number", "Enter a valid phone number.");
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
      phone: phone.trim(),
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

  if (cart.length === 0) {
    return (
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={23} color={theme.textDark} />
          </Pressable>
          <Text style={styles.headerTitle}>Checkout</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.emptyContainer}>
          <Ionicons name="basket-outline" size={48} color={theme.textLight} />
          <Text style={styles.emptyTitle}>Your basket is empty</Text>
          <Pressable onPress={() => router.back()} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Back to shopping</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={23} color={theme.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>Checkout</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.eyebrow}>ALMOST THERE</Text>
          <Text style={styles.pageTitle}>Where should we deliver?</Text>
          <Text style={styles.subtitle}>
            Confirm your delivery details before proceeding to payment.
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <Ionicons name="location" size={20} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>Delivery location</Text>
              <Text style={styles.sectionSubtitle}>
                Choose your campus drop-off point
              </Text>
            </View>
          </View>

          <Text style={styles.label}>Drop-off point *</Text>

          {zonesLoading ? (
            <ActivityIndicator color={theme.primary} />
          ) : (
            <Pressable
              style={styles.dropdown}
              onPress={() => setShowDropdown(true)}
            >
              <Ionicons
                name="navigate-outline"
                size={19}
                color={theme.primary}
              />
              <Text
                style={[
                  styles.dropdownText,
                  !selectedPoint && styles.placeholder,
                ]}
              >
                {selectedPoint
                  ? `${selectedPoint.name} · ${selectedPoint.zone_name}`
                  : "Select a drop-off point"}
              </Text>
              <Ionicons name="chevron-down" size={19} color={theme.textGray} />
            </Pressable>
          )}

          <Text style={styles.label}>Block, room or landmark *</Text>
          <TextInput
            style={styles.input}
            value={address}
            onChangeText={setAddress}
            placeholder="e.g. Block B, Room 12"
            placeholderTextColor={theme.textLight}
          />

          <Text style={styles.label}>Phone number *</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="08012345678"
            placeholderTextColor={theme.textLight}
            keyboardType="phone-pad"
            maxLength={15}
          />

          <Text style={styles.label}>Delivery instructions</Text>
          <TextInput
            style={[styles.input, styles.noteInput]}
            value={note}
            onChangeText={setNote}
            placeholder="Anything the rider should know? (optional)"
            placeholderTextColor={theme.textLight}
            multiline
          />
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <Ionicons
                name="receipt-outline"
                size={20}
                color={theme.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>Your order</Text>
              <Text style={styles.sectionSubtitle}>
                From {cart[0]?.vendor || "your vendor"}
              </Text>
            </View>
          </View>

          {cart.map((item) => (
            <View key={item.id} style={styles.orderItem}>
              <View style={styles.quantityBadge}>
                <Text style={styles.quantityBadgeText}>{item.quantity}×</Text>
              </View>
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
                {selectedPoint ? "Unavailable" : "Select location"}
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

          <View style={styles.summaryDivider} />

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>
              {deliveryFeeKobo === null ? "—" : formatNaira(totalNaira)}
            </Text>
          </View>
        </View>

        <View style={styles.secureNote}>
          <Ionicons
            name="shield-checkmark-outline"
            size={19}
            color={theme.primary}
          />
          <Text style={styles.secureText}>
            Your final order total is calculated and confirmed securely by
            Chowlin.
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerTotal}>
          <Text style={styles.footerCaption}>TOTAL TO PAY</Text>
          <Text style={styles.footerAmount}>
            {deliveryFeeKobo === null ? "—" : formatNaira(totalNaira)}
          </Text>
        </View>

        <Pressable
          style={[
            styles.continueButton,
            (loading || quoting || deliveryFeeKobo === null || !!quoteError) &&
              styles.disabledButton,
          ]}
          disabled={
            loading || quoting || deliveryFeeKobo === null || !!quoteError
          }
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
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Choose drop-off point</Text>
            <Text style={styles.modalSubtitle}>
              Select where the rider should meet you.
            </Text>

            {dropoffPoints.length === 0 ? (
              <Text style={styles.emptyPoints}>
                No drop-off points are currently available.
              </Text>
            ) : (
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
                    <View style={styles.modalPointIcon}>
                      <Ionicons
                        name="location-outline"
                        size={19}
                        color={theme.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalItemName}>{item.name}</Text>
                      <Text style={styles.modalItemZone}>{item.zone_name}</Text>
                    </View>
                    {selectedPoint?.id === item.id && (
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color={theme.primary}
                      />
                    )}
                  </Pressable>
                )}
              />
            )}

            <Pressable
              style={styles.cancelButton}
              onPress={() => setShowDropdown(false)}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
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
      height: 58,
      paddingHorizontal: 17,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    backButton: {
      width: 40,
      height: 40,
      justifyContent: "center",
      alignItems: "flex-start",
    },
    headerTitle: {
      color: t.textDark,
      fontSize: 18,
      fontWeight: "900",
    },
    scrollContent: {
      padding: 18,
      paddingBottom: 25,
    },
    intro: { marginTop: 9, marginBottom: 22 },
    eyebrow: {
      color: t.primary,
      fontSize: 10,
      fontWeight: "900",
      letterSpacing: 1.5,
      marginBottom: 7,
    },
    pageTitle: {
      color: t.textDark,
      fontSize: 24,
      fontWeight: "900",
      letterSpacing: -0.5,
    },
    subtitle: {
      color: t.textGray,
      fontSize: 13,
      lineHeight: 20,
      marginTop: 7,
    },
    sectionCard: {
      backgroundColor: t.card,
      borderRadius: 19,
      padding: 17,
      marginBottom: 15,
      borderWidth: 1,
      borderColor: t.border,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 21,
      gap: 11,
    },
    sectionIcon: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: t.primary + "12",
      alignItems: "center",
      justifyContent: "center",
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "900",
      color: t.textDark,
    },
    sectionSubtitle: {
      fontSize: 11,
      color: t.textGray,
      marginTop: 3,
    },
    label: {
      fontSize: 12,
      fontWeight: "700",
      color: t.textGray,
      marginBottom: 8,
      marginTop: 5,
    },
    dropdown: {
      minHeight: 53,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.background,
      borderRadius: 13,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 16,
    },
    dropdownText: {
      flex: 1,
      color: t.textDark,
      fontSize: 13,
      fontWeight: "700",
    },
    placeholder: { color: t.textLight, fontWeight: "500" },
    input: {
      minHeight: 51,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.background,
      paddingHorizontal: 14,
      fontSize: 13,
      color: t.textDark,
      marginBottom: 15,
    },
    noteInput: {
      minHeight: 75,
      textAlignVertical: "top",
      paddingTop: 14,
    },
    orderItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 11,
      gap: 10,
    },
    quantityBadge: {
      minWidth: 30,
      height: 27,
      borderRadius: 8,
      backgroundColor: t.primary + "12",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 5,
    },
    quantityBadgeText: {
      color: t.primary,
      fontSize: 11,
      fontWeight: "900",
    },
    orderItemName: {
      flex: 1,
      color: t.textDark,
      fontSize: 13,
      fontWeight: "600",
    },
    orderItemPrice: {
      color: t.textDark,
      fontSize: 13,
      fontWeight: "800",
    },
    summaryDivider: {
      height: 1,
      backgroundColor: t.hairline,
      marginVertical: 13,
    },
    summaryRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 13,
      gap: 10,
    },
    summaryLabel: { color: t.textGray, fontSize: 13 },
    summaryValue: {
      color: t.textDark,
      fontSize: 13,
      fontWeight: "700",
    },
    pendingText: { color: t.textLight, fontSize: 11 },
    errorText: {
      color: "#DC2626",
      fontSize: 12,
      marginBottom: 10,
    },
    totalRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    totalLabel: {
      color: t.textDark,
      fontSize: 16,
      fontWeight: "900",
    },
    totalValue: {
      color: t.primary,
      fontSize: 21,
      fontWeight: "900",
    },
    secureNote: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      paddingHorizontal: 5,
      marginTop: 2,
      marginBottom: 8,
    },
    secureText: {
      flex: 1,
      color: t.textGray,
      fontSize: 11,
      lineHeight: 17,
    },
    footer: {
      backgroundColor: t.background,
      borderTopWidth: 1,
      borderTopColor: t.hairline,
      paddingHorizontal: 18,
      paddingTop: 13,
      paddingBottom: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 13,
    },
    footerTotal: { flex: 1 },
    footerCaption: {
      color: t.textLight,
      fontSize: 9,
      fontWeight: "900",
      letterSpacing: 1,
      marginBottom: 4,
    },
    footerAmount: {
      color: t.textDark,
      fontSize: 19,
      fontWeight: "900",
    },
    continueButton: {
      flex: 1.55,
      height: 53,
      borderRadius: 15,
      backgroundColor: t.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    disabledButton: { opacity: 0.45 },
    continueButtonText: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "900",
      textAlign: "center",
    },
    emptyContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 25,
    },
    emptyTitle: {
      fontSize: 18,
      color: t.textDark,
      fontWeight: "900",
      marginTop: 15,
    },
    primaryButton: {
      backgroundColor: t.primary,
      paddingHorizontal: 22,
      paddingVertical: 13,
      borderRadius: 13,
      marginTop: 20,
    },
    primaryButtonText: {
      color: "#FFFFFF",
      fontWeight: "800",
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.48)",
      justifyContent: "flex-end",
    },
    modalContent: {
      backgroundColor: t.background,
      borderTopLeftRadius: 25,
      borderTopRightRadius: 25,
      padding: 20,
      maxHeight: "75%",
    },
    modalHandle: {
      width: 40,
      height: 4,
      borderRadius: 3,
      backgroundColor: t.border,
      alignSelf: "center",
      marginBottom: 19,
    },
    modalTitle: {
      fontSize: 19,
      fontWeight: "900",
      color: t.textDark,
    },
    modalSubtitle: {
      fontSize: 12,
      color: t.textGray,
      marginTop: 5,
      marginBottom: 15,
    },
    emptyPoints: {
      textAlign: "center",
      color: t.textGray,
      paddingVertical: 25,
    },
    modalItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
      gap: 12,
    },
    modalPointIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
    },
    modalItemName: {
      color: t.textDark,
      fontSize: 14,
      fontWeight: "800",
    },
    modalItemZone: {
      color: t.textGray,
      fontSize: 11,
      marginTop: 3,
    },
    cancelButton: {
      alignItems: "center",
      paddingVertical: 15,
      marginTop: 8,
    },
    cancelButtonText: {
      color: t.textGray,
      fontSize: 14,
      fontWeight: "800",
    },
  });
}
