import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
  const [paying, setPaying] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    const res = await api.getOrderDetails(token, id as string);
    if (res.success) setOrder(res.data);
    setLoading(false);
  }, [token, id]);

  useFocusEffect(
    useCallback(() => {
      loadOrder();
    }, [loadOrder]),
  );

  const handlePayWithFlutterwave = async () => {
    if (!token || !order) return;
    setPaying(true);

    const res = await api.initializePayment(
      token,
      "flutterwave",
      order.total_kobo,
      order.id,
    );

    if (res.success && res.data?.checkoutUrl) {
      // Open Flutterwave Checkout in Browser
      await WebBrowser.openBrowserAsync(res.data.checkoutUrl);

      // When user returns, reload the order to check if webhook updated it
      await loadOrder();
    } else {
      Alert.alert(
        "Payment Error",
        res.message || "Could not initialize payment.",
      );
    }
    setPaying(false);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" style={{ marginTop: 50 }} />
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={{ padding: 20 }}>Order not found.</Text>
      </SafeAreaView>
    );
  }

  const currentStepIndex = STEPS.findIndex((s) => s.status === order.status);
  // If order is awaiting_vendor, we consider it past 'paid' in the timeline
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
          {order.vendors?.name || "Vendor"}
        </Text>
        <Text style={{ fontSize: 16, color: theme.textGray, marginBottom: 20 }}>
          Total: ₦{(order.total_kobo / 100).toLocaleString()}
        </Text>

        {/* PAYMENT BLOCK */}
        {order.status === "pending_payment" && (
          <View style={styles.payBox}>
            <Text style={styles.payTitle}>Payment Required</Text>
            <Text style={styles.payDesc}>
              Your order has been created. Complete payment to send it to the
              vendor.
            </Text>

            <Pressable
              style={styles.payBtn}
              onPress={handlePayWithFlutterwave}
              disabled={paying}
            >
              {paying ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <>
                  <Ionicons name="card" size={20} color="#FFF" />
                  <Text style={styles.payBtnText}>Pay with Flutterwave</Text>
                </>
              )}
            </Pressable>
          </View>
        )}

        {/* TIMELINE */}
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
  });
}
