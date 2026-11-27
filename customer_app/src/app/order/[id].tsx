import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useFlutterwaveCheckout } from "flutterwave-react-native";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

const STEPS = [
  { status: "pending_payment", label: "Order Placed", icon: "receipt-outline" },
  { status: "paid", label: "Payment Confirmed", icon: "card-outline" },
  {
    status: "accepted",
    label: "Accepted by Vendor",
    icon: "checkmark-circle-outline",
  },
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

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const verifyInterval = useRef<any>(null);

  const loadOrder = useCallback(async () => {
    if (!token || !id) return;
    const res = await api.getOrderDetails(token, id as string);
    if (res.success) setOrder(res.data);
    return res.success ? res.data : null;
  }, [token, id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadOrder().finally(() => setLoading(false));
    }, [loadOrder]),
  );

  // Initialize the Flutterwave hook
  const handleFlutterPayment = useFlutterwaveCheckout({
    public_key: process.env.EXPO_PUBLIC_FLW_PUBLIC_KEY as string,
    tx_ref: `CHW-${Date.now()}`,
    amount: order ? order.total_kobo / 100 : 0,
    currency: "NGN",
    payment_options: "card",
    customer: {
      email: "customer@chowlin.com", // Ideally pull from AuthContext
      phone_number: order?.customer_phone || "",
      name: "Chowlin Customer",
    },
    customizations: {
      title: "Chowlin Payment",
      description: `Payment for order ${order?.id?.slice(0, 8)}`,
    },
    callback: (response) => {
      // When payment is done, close the flutterwave modal and show verifying overlay
      setVerifying(true);

      let attempts = 0;
      // Poll the backend to see if the webhook has confirmed the order
      verifyInterval.current = setInterval(async () => {
        attempts++;
        const updated = await loadOrder();

        if (updated && updated.status !== "pending_payment") {
          clearInterval(verifyInterval.current);
          setVerifying(false);
        } else if (attempts >= 8) {
          clearInterval(verifyInterval.current);
          setVerifying(false);
          Alert.alert(
            "Payment Pending",
            "We are still waiting for the bank. Please refresh in a minute.",
          );
        }
      }, 2000);
    },
    onAbort: () => {
      Alert.alert("Cancelled", "Payment was cancelled.");
    },
  });

  if (loading)
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" style={{ marginTop: 50 }} />
      </SafeAreaView>
    );
  if (!order)
    return (
      <SafeAreaView style={styles.container}>
        <Text style={{ padding: 20 }}>Order not found.</Text>
      </SafeAreaView>
    );

  const currentStepIndex = STEPS.findIndex((s) => s.status === order.status);
  const displayIndex =
    order.status === "awaiting_vendor"
      ? 1
      : currentStepIndex === -1
        ? 0
        : currentStepIndex;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} />
        </Pressable>
        <Text style={styles.headerTitle}>Track Order</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={{ fontSize: 24, fontWeight: "800", marginBottom: 8 }}>
          {order.vendors?.name}
        </Text>
        <Text style={{ fontSize: 16, color: theme.textGray, marginBottom: 20 }}>
          Total: ₦{(order.total_kobo / 100).toLocaleString()}
        </Text>

        {order.status === "pending_payment" && (
          <View style={styles.payBox}>
            <Text style={styles.payTitle}>Payment Required</Text>
            <Text style={styles.payDesc}>
              Your order has been created. Complete payment to send it to the
              vendor.
            </Text>
            <Pressable
              style={styles.payBtn}
              onPress={() => {
                // This triggers the in-app Flutterwave modal
                handleFlutterPayment({
                  callback: (response) => {
                    setVerifying(true);
                    let attempts = 0;
                    verifyInterval.current = setInterval(async () => {
                      attempts++;
                      const updated = await loadOrder();
                      if (updated && updated.status !== "pending_payment") {
                        clearInterval(verifyInterval.current);
                        setVerifying(false);
                      } else if (attempts >= 8) {
                        clearInterval(verifyInterval.current);
                        setVerifying(false);
                        Alert.alert(
                          "Payment Pending",
                          "We are still waiting for the bank. Please refresh in a minute.",
                        );
                      }
                    }, 2000);
                  },
                  onAbort: () =>
                    Alert.alert("Cancelled", "Payment was cancelled."),
                });
              }}
            >
              <Ionicons name="card" size={20} color="#FFF" />
              <Text style={styles.payBtnText}>Pay with Flutterwave</Text>
            </Pressable>
          </View>
        )}

        <View style={{ marginTop: 20 }}>
          {STEPS.map((step, index) => {
            const done = index <= displayIndex;
            return (
              <View
                key={step.status}
                style={{ flexDirection: "row", marginBottom: 24 }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: done ? theme.primary : "#EEE",
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Ionicons
                    name={step.icon as any}
                    size={16}
                    color={done ? "#FFF" : "#999"}
                  />
                </View>
                <View style={{ marginLeft: 16, justifyContent: "center" }}>
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: "700",
                      color: done ? "#000" : "#999",
                    }}
                  >
                    {step.label}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Smooth Verification Overlay */}
      <Modal visible={verifying} transparent animationType="fade">
        <View style={styles.verifyOverlay}>
          <View style={styles.verifyBox}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.verifyTitle}>Verifying Payment</Text>
            <Text style={styles.verifyText}>
              Please wait while we confirm your transaction securely...
            </Text>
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
      padding: 14,
      height: 60,
    },
    headerTitle: { fontSize: 18, fontWeight: "800" },
    payBox: {
      backgroundColor: t.primary + "10",
      padding: 20,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: t.primary + "30",
      marginBottom: 20,
    },
    payTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: t.primary,
      marginBottom: 8,
    },
    payDesc: {
      fontSize: 14,
      color: t.textDark,
      marginBottom: 16,
      lineHeight: 20,
    },
    payBtn: {
      backgroundColor: t.primary,
      height: 50,
      borderRadius: 12,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
    },
    payBtnText: { color: "#FFF", fontSize: 16, fontWeight: "700" },
    verifyOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.6)",
      justifyContent: "center",
      alignItems: "center",
    },
    verifyBox: {
      backgroundColor: "#FFF",
      padding: 30,
      borderRadius: 20,
      alignItems: "center",
      width: "80%",
    },
    verifyTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: "#000",
      marginTop: 16,
      marginBottom: 8,
    },
    verifyText: { fontSize: 14, color: "#666", textAlign: "center" },
  });
}
