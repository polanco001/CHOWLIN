import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/context/AuthContext";
import { api, OrderDetail } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

const STEPS = [
  {
    status: "pending_payment",
    label: "Order Placed",
    description: "Your order has been created.",
    icon: "receipt-outline",
  },
  {
    status: "awaiting_vendor",
    label: "Payment Confirmed",
    description: "Your payment has been confirmed.",
    icon: "card-outline",
  },
  {
    status: "accepted",
    label: "Accepted by Vendor",
    description: "The vendor has accepted your order.",
    icon: "checkmark-circle-outline",
  },
  {
    status: "preparing",
    label: "Preparing Food",
    description: "Your food is being prepared.",
    icon: "restaurant-outline",
  },
  {
    status: "ready_for_pickup",
    label: "Ready for Pickup",
    description: "Your order is ready for the rider.",
    icon: "bag-check-outline",
  },
  {
    status: "picked_up",
    label: "Picked Up",
    description: "The rider has collected your order.",
    icon: "bicycle-outline",
  },
  {
    status: "on_the_way",
    label: "On the Way",
    description: "Your order is on its way.",
    icon: "navigate-outline",
  },
  {
    status: "delivered",
    label: "Delivered",
    description: "Your order has been delivered.",
    icon: "home-outline",
  },
];

const COMPLETED_STATUSES = [
  "awaiting_vendor",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "on_the_way",
  "delivered",
];

export default function OrderTrackingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id;

  const router = useRouter();
  const { token } = useAuth();
  const { theme } = useTheme();
  const styles = createStyles(theme);

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadOrder = useCallback(async () => {
    if (!token || !orderId) {
      setError("Your session has expired. Please sign in again.");
      return;
    }

    try {
      const result = await api.getOrderDetails(token, orderId);

      if (result.success && result.data) {
        setOrder(result.data);
        setError("");
      } else {
        setError(result.message || "Unable to load this order.");
      }
    } catch {
      setError("Something went wrong while loading your order.");
    }
  }, [token, orderId]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const fetchOrder = async () => {
        setLoading(true);

        if (active) {
          await loadOrder();
        }

        if (active) {
          setLoading(false);
        }
      };

      fetchOrder();

      return () => {
        active = false;
      };
    }, [loadOrder]),
  );

  const handleRefresh = async () => {
    if (refreshing) return;

    setRefreshing(true);
    await loadOrder();
    setRefreshing(false);
  };

  const formatNaira = (amountKobo: number) =>
    `₦${(amountKobo / 100).toLocaleString("en-NG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const goToPayment = () => {
    if (!orderId) return;

    router.push({
      pathname: "/payment/[id]",
      params: { id: orderId },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={styles.loadingText}>Loading your order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="arrow-back" size={24} color={theme.textDark} />
          </Pressable>

          <Text style={styles.headerTitle}>Track Order</Text>
          <View style={{ width: 24 }} />
        </View>

        <View style={styles.emptyContainer}>
          <Ionicons
            name="alert-circle-outline"
            size={48}
            color={theme.textGray}
          />

          <Text style={styles.emptyTitle}>Order Not Available</Text>

          <Text style={styles.emptyDescription}>
            {error || "We couldn't find this order."}
          </Text>

          <Pressable style={styles.primaryButton} onPress={handleRefresh}>
            <Text style={styles.primaryButtonText}>Try Again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const orderAmount = Number(order.total_kobo);
  const validAmount = Number.isSafeInteger(orderAmount) && orderAmount >= 0;

  const currentStepIndex = STEPS.findIndex(
    (step) => step.status === order.status,
  );

  const displayIndex = currentStepIndex === -1 ? -1 : currentStepIndex;

  const isPaid = COMPLETED_STATUSES.includes(order.status);
  const isDelivered = order.status === "delivered";
  const isPendingPayment = order.status === "pending_payment";
  const isExpired = order.status === "expired_refunded";
  const isCancelled = order.status === "cancelled";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={theme.textDark} />
        </Pressable>

        <Text style={styles.headerTitle}>Track Order</Text>

        <Pressable onPress={handleRefresh} disabled={refreshing} hitSlop={10}>
          {refreshing ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : (
            <Ionicons name="refresh-outline" size={23} color={theme.primary} />
          )}
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.orderHeaderCard}>
          <View style={styles.orderHeaderTop}>
            <View style={styles.orderIcon}>
              <Ionicons
                name="receipt-outline"
                size={25}
                color={theme.primary}
              />
            </View>

            <View style={styles.orderHeaderInfo}>
              <Text style={styles.vendorTitle}>
                {order.vendors?.name || "Your Order"}
              </Text>
              <Text style={styles.orderId}>Order ID: {orderId}</Text>
            </View>
          </View>

          <View style={styles.orderDivider} />

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Order Total</Text>
            <Text style={styles.orderTotal}>
              {validAmount ? formatNaira(orderAmount) : "Unavailable"}
            </Text>
          </View>
        </View>

        {isPendingPayment && (
          <View style={styles.noticeBox}>
            <Ionicons name="time-outline" size={23} color="#B7791F" />

            <View style={styles.noticeContent}>
              <Text style={styles.noticeTitle}>Payment Required</Text>
              <Text style={styles.noticeDescription}>
                Your order is waiting for payment confirmation. Complete payment
                before the vendor can begin processing your order.
              </Text>

              <Pressable style={styles.checkoutButton} onPress={goToPayment}>
                <Text style={styles.checkoutButtonText}>
                  Continue to Payment
                </Text>
                <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {isPaid && (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={25} color="#10B981" />

            <View style={styles.noticeContent}>
              <Text style={styles.successTitle}>
                {isDelivered ? "Order Delivered" : "Payment Confirmed"}
              </Text>

              <Text style={styles.successDescription}>
                {isDelivered
                  ? "Your order has been successfully delivered."
                  : "Your payment has been confirmed. Your order is being processed."}
              </Text>
            </View>
          </View>
        )}

        {isExpired && (
          <View style={styles.noticeBox}>
            <Ionicons name="alert-circle-outline" size={23} color="#DC6B36" />

            <View style={styles.noticeContent}>
              <Text style={styles.noticeTitle}>Order Expired</Text>
              <Text style={styles.noticeDescription}>
                This order expired. Any eligible refund is returned to Chowlin
                Credit.
              </Text>
            </View>
          </View>
        )}

        {isCancelled && (
          <View style={styles.noticeBox}>
            <Ionicons name="close-circle-outline" size={23} color="#DC6B36" />

            <View style={styles.noticeContent}>
              <Text style={styles.noticeTitle}>Order Cancelled</Text>
              <Text style={styles.noticeDescription}>
                This order has been cancelled.
              </Text>
            </View>
          </View>
        )}

        <View style={styles.trackingCard}>
          <View style={styles.trackingHeading}>
            <View>
              <Text style={styles.sectionTitle}>Order Progress</Text>
              <Text style={styles.sectionDescription}>
                Follow your order from placement to delivery.
              </Text>
            </View>

            <Ionicons
              name="navigate-circle-outline"
              size={27}
              color={theme.primary}
            />
          </View>

          <View style={styles.timeline}>
            {STEPS.map((step, index) => {
              const done = index <= displayIndex;
              const active = index === displayIndex;
              const last = index === STEPS.length - 1;

              return (
                <View key={step.status} style={styles.timelineRow}>
                  <View style={styles.timelineTrack}>
                    <View
                      style={[
                        styles.timelineIcon,
                        done && styles.timelineIconDone,
                        active && styles.timelineIconActive,
                      ]}
                    >
                      <Ionicons
                        name={step.icon as keyof typeof Ionicons.glyphMap}
                        size={17}
                        color={done ? "#FFFFFF" : theme.textGray}
                      />
                    </View>

                    {!last && (
                      <View
                        style={[
                          styles.timelineLine,
                          index < displayIndex && styles.timelineLineDone,
                        ]}
                      />
                    )}
                  </View>

                  <View style={styles.timelineText}>
                    <Text
                      style={[
                        styles.timelineLabel,
                        done && styles.timelineLabelDone,
                      ]}
                    >
                      {step.label}
                    </Text>

                    <Text style={styles.timelineDescription}>
                      {step.description}
                    </Text>

                    {active && (
                      <View style={styles.currentStatus}>
                        <View style={styles.currentStatusDot} />
                        <Text style={styles.currentStatusText}>
                          Current status
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.footerNote}>
          <Ionicons
            name="shield-checkmark-outline"
            size={19}
            color={theme.textGray}
          />
          <Text style={styles.footerNoteText}>
            Your order status is updated from Chowlin's order server. Refresh
            this page to check for updates.
          </Text>
        </View>
      </ScrollView>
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
      height: 60,
      paddingHorizontal: 18,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: t.textDark,
    },
    scrollContent: {
      padding: 18,
      paddingBottom: 35,
    },
    loadingContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    loadingText: {
      fontSize: 13,
      color: t.textGray,
      fontWeight: "600",
    },
    emptyContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 25,
    },
    emptyTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: t.textDark,
      marginTop: 15,
    },
    emptyDescription: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
      lineHeight: 21,
      marginTop: 8,
      marginBottom: 20,
    },
    orderHeaderCard: {
      backgroundColor: t.primary + "10",
      borderRadius: 17,
      borderWidth: 1,
      borderColor: t.primary + "25",
      padding: 17,
      marginBottom: 18,
    },
    orderHeaderTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 13,
    },
    orderIcon: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: t.background,
      alignItems: "center",
      justifyContent: "center",
    },
    orderHeaderInfo: {
      flex: 1,
    },
    vendorTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: t.textDark,
    },
    orderId: {
      fontSize: 11,
      color: t.textGray,
      marginTop: 5,
    },
    orderDivider: {
      height: 1,
      backgroundColor: t.textGray + "25",
      marginVertical: 16,
    },
    totalRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    totalLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textGray,
    },
    orderTotal: {
      fontSize: 21,
      fontWeight: "900",
      color: t.primary,
    },
    noticeBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      backgroundColor: "#FDF5E6",
      borderRadius: 14,
      padding: 15,
      marginBottom: 18,
    },
    noticeContent: {
      flex: 1,
    },
    noticeTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: "#8A5A12",
      marginBottom: 5,
    },
    noticeDescription: {
      fontSize: 12,
      color: "#8A5A12",
      lineHeight: 19,
    },
    checkoutButton: {
      backgroundColor: t.primary,
      minHeight: 44,
      borderRadius: 10,
      marginTop: 14,
      paddingHorizontal: 14,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 9,
    },
    checkoutButtonText: {
      fontSize: 13,
      fontWeight: "800",
      color: "#FFFFFF",
    },
    successBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      backgroundColor: "#10B98115",
      borderRadius: 14,
      padding: 15,
      marginBottom: 18,
    },
    successTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: "#047857",
      marginBottom: 5,
    },
    successDescription: {
      fontSize: 12,
      color: t.textDark,
      lineHeight: 19,
    },
    trackingCard: {
      backgroundColor: t.primary + "08",
      borderWidth: 1,
      borderColor: t.textGray + "25",
      borderRadius: 17,
      padding: 17,
    },
    trackingHeading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 25,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: "900",
      color: t.textDark,
    },
    sectionDescription: {
      fontSize: 12,
      color: t.textGray,
      marginTop: 5,
    },
    timeline: {
      paddingLeft: 2,
    },
    timelineRow: {
      flexDirection: "row",
      minHeight: 77,
    },
    timelineTrack: {
      width: 40,
      alignItems: "center",
    },
    timelineIcon: {
      width: 35,
      height: 35,
      borderRadius: 18,
      backgroundColor: t.textGray + "20",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 1,
    },
    timelineIconDone: {
      backgroundColor: t.primary,
    },
    timelineIconActive: {
      borderWidth: 3,
      borderColor: t.primary + "45",
    },
    timelineLine: {
      width: 2,
      flex: 1,
      backgroundColor: t.textGray + "30",
      marginVertical: 3,
    },
    timelineLineDone: {
      backgroundColor: t.primary,
    },
    timelineText: {
      flex: 1,
      paddingLeft: 13,
      paddingTop: 2,
      paddingBottom: 16,
    },
    timelineLabel: {
      fontSize: 14,
      fontWeight: "700",
      color: t.textGray,
    },
    timelineLabelDone: {
      color: t.textDark,
    },
    timelineDescription: {
      fontSize: 11,
      color: t.textGray,
      lineHeight: 17,
      marginTop: 4,
    },
    currentStatus: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 7,
    },
    currentStatusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: t.primary,
    },
    currentStatusText: {
      fontSize: 10,
      fontWeight: "800",
      color: t.primary,
    },
    footerNote: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 9,
      marginTop: 20,
      paddingHorizontal: 4,
    },
    footerNoteText: {
      flex: 1,
      fontSize: 11,
      color: t.textGray,
      lineHeight: 17,
    },
    primaryButton: {
      backgroundColor: t.primary,
      borderRadius: 11,
      paddingHorizontal: 24,
      paddingVertical: 13,
    },
    primaryButtonText: {
      color: "#FFFFFF",
      fontSize: 14,
      fontWeight: "800",
    },
  });
}
