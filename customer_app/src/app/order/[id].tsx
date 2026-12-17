import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import {
  api,
  CancellationReason,
  OrderDetail,
} from "@/services/api";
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

const CANCELLABLE_STATUSES = ["pending_payment", "awaiting_vendor"];

const FALLBACK_REASONS: CancellationReason[] = [
  { id: "ordered_by_mistake", label: "Ordered by mistake" },
  { id: "wrong_address", label: "Incorrect delivery address" },
  { id: "no_longer_needed", label: "No longer needed" },
  { id: "other", label: "Other" },
];

const STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pending payment",
  awaiting_vendor: "Awaiting vendor",
  accepted: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  picked_up: "Picked up",
  on_the_way: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  expired_refunded: "Expired",
};

const STATUS_COLORS: Record<string, string> = {
  pending_payment: "#B7791F",
  awaiting_vendor: "#2563EB",
  accepted: "#0C513F",
  preparing: "#0C513F",
  ready_for_pickup: "#0C513F",
  picked_up: "#0C513F",
  on_the_way: "#0C513F",
  delivered: "#10B981",
  cancelled: "#DC2626",
  expired_refunded: "#DC2626",
};

const POLL_INTERVAL_MS = 12000;

const TERMINAL_ORDER_STATUSES = ["delivered", "cancelled", "expired_refunded"];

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

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reasons, setReasons] = useState<CancellationReason[]>(FALLBACK_REASONS);
  const [selectedReason, setSelectedReason] = useState("ordered_by_mistake");
  const [cancelNotes, setCancelNotes] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const orderStatusRef = useRef<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!token || !orderId) {
      setError("Your session has expired. Please sign in again.");
      return;
    }

    try {
      const result = await api.getOrderDetails(token, orderId);

      if (result.success && result.data) {
        orderStatusRef.current = result.data.status;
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

      const interval = setInterval(() => {
        if (!active) return;
        if (TERMINAL_ORDER_STATUSES.includes(orderStatusRef.current ?? "")) {
          return;
        }
        void loadOrder();
      }, POLL_INTERVAL_MS);

      return () => {
        active = false;
        clearInterval(interval);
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

  const formatWhen = (value?: string | null) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleString("en-NG", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const goToPayment = () => {
    if (!orderId) return;

    router.push({
      pathname: "/payment/[id]",
      params: { id: orderId },
    });
  };

  const openCancelModal = async () => {
    setCancelError("");
    setCancelNotes("");
    setCancelOpen(true);

    try {
      const result = await api.getCancellationReasons();

      if (result.success && result.data.reasons.length > 0) {
        setReasons(result.data.reasons);
        setSelectedReason((current) =>
          result.data.reasons.some((reason) => reason.id === current)
            ? current
            : result.data.reasons[0].id,
        );
      }
    } catch {
      // Keep the fallback list already shown.
    }
  };

  const handleCancel = async () => {
    if (!token || !orderId || cancelling) return;

    if (!selectedReason) {
      setCancelError("Choose a reason for cancelling.");
      return;
    }

    setCancelling(true);
    setCancelError("");

    try {
      const result = await api.cancelOrder(token, orderId, {
        reason: selectedReason,
        notes: cancelNotes.trim() ? cancelNotes.trim() : undefined,
      });

      if (!result.success) {
        setCancelError(result.message || "Could not cancel this order.");
        return;
      }

      setCancelOpen(false);
      Alert.alert(
        "Order cancelled",
        result.data?.message || "Your order has been cancelled.",
      );
      await loadOrder();
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Could not cancel this order.",
      );
    } finally {
      setCancelling(false);
    }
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
  const canCancel = CANCELLABLE_STATUSES.includes(order.status);

  const statusLabel =
    STATUS_LABELS[order.status] ??
    (order.status
      ? order.status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())
      : "Unknown");
  const statusColor = STATUS_COLORS[order.status] ?? theme.textGray;

  const items = order.order_items ?? [];
  const subtotalKobo = Number(order.subtotal_kobo ?? 0);
  const deliveryFeeKobo = Number(order.delivery_fee_kobo ?? 0);
  const serviceFeeKobo = Number(order.service_fee_kobo ?? 0);

  const detailRows = [
    {
      icon: "location-outline" as const,
      label: "Drop-off point",
      value: order.drop_off_name,
    },
    {
      icon: "home-outline" as const,
      label: "Delivery address",
      value: order.delivery_address,
    },
    {
      icon: "call-outline" as const,
      label: "Phone number",
      value: order.customer_phone,
    },
    {
      icon: "chatbubble-ellipses-outline" as const,
      label: "Note for the rider",
      value: order.delivery_note,
    },
  ].filter((row) => row.value);

  const historyRows = [
    { label: "Order placed", value: order.created_at },
    { label: "Payment confirmed", value: order.paid_at },
    { label: "Accepted by vendor", value: order.accepted_at },
    { label: "Ready for pickup", value: order.ready_at },
    { label: "Picked up by rider", value: order.picked_up_at },
    { label: "Delivered", value: order.delivered_at },
    { label: "Cancelled", value: order.cancelled_at },
  ].filter((row) => row.value);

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
        {error ? (
          <View style={styles.errorBanner}>
            <Ionicons name="cloud-offline-outline" size={18} color="#DC2626" />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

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
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: statusColor + "18" },
                ]}
              >
                <Text style={[styles.statusPillText, { color: statusColor }]}>
                  {statusLabel}
                </Text>
              </View>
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
                This order has been cancelled. Any eligible refund is returned
                to Chowlin Credit.
              </Text>
            </View>
          </View>
        )}

        {canCancel && (
          <Pressable
            style={styles.cancelButton}
            onPress={() => void openCancelModal()}
            accessibilityRole="button"
            accessibilityLabel="Cancel order"
          >
            <Ionicons name="close-circle-outline" size={18} color="#DC2626" />
            <Text style={styles.cancelButtonText}>Cancel order</Text>
          </Pressable>
        )}

        {items.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Order summary</Text>

            {items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <Text style={styles.itemQty}>{item.quantity} ×</Text>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemPrice}>
                  {formatNaira(
                    item.line_total_kobo ??
                      item.unit_price_kobo * item.quantity,
                  )}
                </Text>
              </View>
            ))}

            <View style={styles.divider} />

            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Subtotal</Text>
              <Text style={styles.summaryValue}>
                {formatNaira(subtotalKobo)}
              </Text>
            </View>

            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Delivery fee</Text>
              <Text style={styles.summaryValue}>
                {formatNaira(deliveryFeeKobo)}
              </Text>
            </View>

            {serviceFeeKobo > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Service fee</Text>
                <Text style={styles.summaryValue}>
                  {formatNaira(serviceFeeKobo)}
                </Text>
              </View>
            )}

            <View style={styles.divider} />

            <View style={styles.summaryRow}>
              <Text style={styles.summaryTotalLabel}>Total</Text>
              <Text style={styles.summaryTotalValue}>
                {validAmount ? formatNaira(orderAmount) : "Unavailable"}
              </Text>
            </View>
          </View>
        )}

        {detailRows.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Delivery details</Text>

            {detailRows.map((row) => (
              <View key={row.label} style={styles.detailRow}>
                <Ionicons name={row.icon} size={18} color={theme.primary} />
                <View style={styles.detailText}>
                  <Text style={styles.detailLabel}>{row.label}</Text>
                  <Text style={styles.detailValue}>{row.value}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {!!order.delivery_code && (
          <View style={styles.codeCard}>
            <Text style={styles.codeLabel}>Delivery code</Text>
            <Text style={styles.codeValue}>{order.delivery_code}</Text>
            <Text style={styles.codeHint}>
              Share this code with the rider when your order arrives so they can
              complete the delivery.
            </Text>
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

        {historyRows.length > 0 && (
          <View style={[styles.card, styles.historyCard]}>
            <Text style={styles.cardTitle}>Timeline</Text>

            {historyRows.map((row) => (
              <View key={row.label} style={styles.historyRow}>
                <Text style={styles.historyLabel}>{row.label}</Text>
                <Text style={styles.historyValue}>
                  {formatWhen(row.value)}
                </Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.footerNote}>
          <Ionicons
            name="shield-checkmark-outline"
            size={19}
            color={theme.textGray}
          />
          <Text style={styles.footerNoteText}>
            Your order status updates automatically. Pull the refresh icon to
            check for updates right away.
          </Text>
        </View>
      </ScrollView>

      <Modal
        visible={cancelOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!cancelling) setCancelOpen(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cancel this order?</Text>
            <Text style={styles.modalSubtitle}>
              Tell us why you're cancelling. This helps us improve. If you've
              already paid, any eligible refund goes to your Chowlin Credit
              wallet.
            </Text>

            {reasons.map((reason) => {
              const selected = selectedReason === reason.id;

              return (
                <Pressable
                  key={reason.id}
                  style={[
                    styles.reasonRow,
                    selected && styles.reasonRowOn,
                  ]}
                  onPress={() => {
                    setSelectedReason(reason.id);
                    setCancelError("");
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                >
                  <Ionicons
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={18}
                    color={selected ? theme.primary : theme.textGray}
                  />
                  <Text style={styles.reasonText}>{reason.label}</Text>
                </Pressable>
              );
            })}

            <TextInput
              style={[styles.input, styles.notesInput]}
              value={cancelNotes}
              onChangeText={(value) => {
                setCancelNotes(value);
                setCancelError("");
              }}
              placeholder="Additional details (optional)"
              placeholderTextColor={theme.textLight}
              multiline
              maxLength={200}
            />

            {!!cancelError && (
              <Text style={styles.cancelErrorText}>{cancelError}</Text>
            )}

            <View style={styles.modalActions}>
              <Pressable
                style={[
                  styles.modalSecondary,
                  cancelling && styles.disabled,
                ]}
                onPress={() => setCancelOpen(false)}
                disabled={cancelling}
              >
                <Text style={styles.modalSecondaryText}>Keep order</Text>
              </Pressable>

              <Pressable
                style={[styles.modalPrimary, cancelling && styles.disabled]}
                onPress={() => void handleCancel()}
                disabled={cancelling}
              >
                {cancelling ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalPrimaryText}>Cancel order</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
    statusPill: {
      alignSelf: "flex-start",
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
      marginTop: 6,
    },
    statusPillText: {
      fontSize: 11,
      fontWeight: "800",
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
    cancelButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderWidth: 1,
      borderColor: "#DC2626",
      borderRadius: 14,
      minHeight: 48,
      marginBottom: 18,
    },
    cancelButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: "#DC2626",
    },
    card: {
      backgroundColor: t.background,
      borderWidth: 1,
      borderColor: t.textGray + "25",
      borderRadius: 17,
      padding: 17,
      marginBottom: 18,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 12,
    },
    divider: {
      height: 1,
      backgroundColor: t.textGray + "25",
      marginVertical: 10,
    },
    itemRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      paddingVertical: 6,
    },
    itemQty: {
      width: 28,
      fontSize: 13,
      fontWeight: "800",
      color: t.primary,
    },
    itemName: {
      flex: 1,
      fontSize: 13,
      fontWeight: "600",
      color: t.textDark,
      lineHeight: 19,
    },
    itemPrice: {
      fontSize: 13,
      fontWeight: "700",
      color: t.textDark,
    },
    summaryRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 4,
    },
    summaryLabel: {
      fontSize: 13,
      color: t.textGray,
      fontWeight: "500",
    },
    summaryValue: {
      fontSize: 13,
      color: t.textDark,
      fontWeight: "600",
    },
    summaryTotalLabel: {
      fontSize: 15,
      fontWeight: "800",
      color: t.textDark,
    },
    summaryTotalValue: {
      fontSize: 17,
      fontWeight: "900",
      color: t.primary,
    },
    detailRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      paddingVertical: 6,
    },
    detailText: {
      flex: 1,
    },
    detailLabel: {
      fontSize: 11,
      color: t.textGray,
      fontWeight: "600",
      marginBottom: 2,
    },
    detailValue: {
      fontSize: 13,
      color: t.textDark,
      fontWeight: "600",
      lineHeight: 19,
    },
    codeCard: {
      backgroundColor: t.primary + "10",
      borderWidth: 1,
      borderColor: t.primary + "35",
      borderStyle: "dashed",
      borderRadius: 17,
      padding: 17,
      alignItems: "center",
      marginBottom: 18,
    },
    codeLabel: {
      fontSize: 11,
      color: t.textGray,
      fontWeight: "700",
      letterSpacing: 1,
      textTransform: "uppercase",
      marginBottom: 6,
    },
    codeValue: {
      fontSize: 30,
      fontWeight: "900",
      color: t.primary,
      letterSpacing: 6,
    },
    codeHint: {
      fontSize: 11,
      color: t.textGray,
      textAlign: "center",
      lineHeight: 17,
      marginTop: 8,
    },
    trackingCard: {
      backgroundColor: t.primary + "08",
      borderWidth: 1,
      borderColor: t.textGray + "25",
      borderRadius: 17,
      padding: 17,
    },
    historyCard: {
      marginTop: 18,
    },
    historyRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 5,
      gap: 12,
    },
    historyLabel: {
      fontSize: 13,
      color: t.textGray,
      fontWeight: "600",
    },
    historyValue: {
      fontSize: 12,
      color: t.textDark,
      fontWeight: "600",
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
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.4)",
      justifyContent: "flex-end",
    },
    modalCard: {
      backgroundColor: t.background,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 20,
      paddingBottom: 30,
    },
    modalTitle: {
      fontSize: 19,
      fontWeight: "800",
      color: t.textDark,
    },
    modalSubtitle: {
      fontSize: 13,
      color: t.textGray,
      lineHeight: 19,
      marginTop: 4,
      marginBottom: 14,
    },
    reasonRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.textGray + "30",
      marginBottom: 8,
    },
    reasonRowOn: {
      borderColor: t.primary,
      backgroundColor: t.primary + "0D",
    },
    reasonText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      color: t.textDark,
    },
    input: {
      borderWidth: 1,
      borderColor: t.textGray + "35",
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: t.textDark,
      backgroundColor: t.background,
      marginTop: 4,
    },
    notesInput: {
      minHeight: 70,
      textAlignVertical: "top",
    },
    cancelErrorText: {
      fontSize: 12,
      color: "#DC2626",
      fontWeight: "600",
      marginTop: 8,
    },
    errorBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: "#DC262612",
      marginBottom: 12,
    },
    errorBannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      color: "#DC2626",
      fontWeight: "600",
    },
    modalActions: {
      flexDirection: "row",
      gap: 10,
      marginTop: 16,
    },
    modalSecondary: {
      flex: 1,
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.textGray + "40",
      alignItems: "center",
      justifyContent: "center",
    },
    modalSecondaryText: {
      fontSize: 14,
      fontWeight: "700",
      color: t.textGray,
    },
    modalPrimary: {
      flex: 1,
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: "#DC2626",
      alignItems: "center",
      justifyContent: "center",
    },
    modalPrimaryText: {
      fontSize: 14,
      fontWeight: "800",
      color: "#FFFFFF",
    },
    disabled: {
      opacity: 0.6,
    },
  });
}
