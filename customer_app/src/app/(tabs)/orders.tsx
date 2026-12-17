import { useAuth } from "@/context/AuthContext";
import { api, Order } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function OrdersScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { token } = useAuth();
  const styles = createStyles(theme);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadOrders = useCallback(async (silent = false) => {
    if (!token) return;

    if (!silent) {
      setLoading(true);
      setError("");
    }

    try {
      const res = await api.getMyOrders(token);

      if (res.success) {
        setOrders(res.data);
        setError("");
      } else if (!silent) {
        setError(res.message);
      }
    } catch {
      if (!silent) setError("Could not load your orders.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    await loadOrders(true);
    setRefreshing(false);
  };

  useFocusEffect(
    useCallback(() => {
      void loadOrders();
    }, [loadOrders]),
  );

  const statusLabel = (status: string) =>
    status
      .replace(/_/g, " ")
      .replace(/^\w/, (character) => character.toUpperCase());

  const statusColor = (status: string) => {
    if (status === "delivered") return "#10B981";
    if (["cancelled", "expired_refunded", "payment_failed"].includes(status)) {
      return "#DC2626";
    }
    if (["pending_payment", "awaiting_vendor"].includes(status)) {
      return "#B7791F";
    }
    return theme.primary;
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>My Orders</Text>
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {loading ? (
          <ActivityIndicator
            size="large"
            color={theme.primary}
            style={{ marginTop: 40 }}
          />
        ) : error ? (
          <View style={styles.empty}>
            <Ionicons
              name="alert-circle-outline"
              size={64}
              color={theme.textLight}
            />
            <Text style={styles.errorTitle}>Couldn't load your orders</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => void loadOrders()}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : orders.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons
              name="receipt-outline"
              size={64}
              color={theme.textLight}
            />
            <Text style={styles.emptyText}>No orders yet</Text>
          </View>
        ) : (
          orders.map((o) => (
            <Pressable
              key={o.id}
              style={styles.card}
              onPress={() => router.push(`/order/${o.id}`)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.vendor}>{o.vendors?.name || "Vendor"}</Text>
                <Text
                  style={[styles.status, { color: statusColor(o.status) }]}
                >
                  {statusLabel(o.status)}
                </Text>
                <Text style={styles.date}>
                  {new Date(o.created_at).toLocaleDateString()}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.total}>
                  ₦{(o.total_kobo / 100).toLocaleString()}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.textGray}
                />
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: { padding: 20 },
    title: { fontSize: 28, fontWeight: "800", color: t.textDark },
    body: { padding: 20 },
    empty: { alignItems: "center", paddingVertical: 60 },
    emptyText: { fontSize: 16, color: t.textGray, marginTop: 16 },
    errorTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: t.textDark,
      marginTop: 16,
    },
    errorText: {
      fontSize: 13,
      color: t.textGray,
      textAlign: "center",
      lineHeight: 19,
      marginTop: 6,
      paddingHorizontal: 24,
    },
    retryBtn: {
      marginTop: 20,
      paddingHorizontal: 24,
      height: 46,
      borderRadius: 12,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
    card: {
      flexDirection: "row",
      alignItems: "center",
      padding: 16,
      borderRadius: 16,
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 12,
    },
    vendor: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textDark,
      marginBottom: 4,
    },
    status: {
      fontSize: 11,
      fontWeight: "700",
      color: t.primary,
      letterSpacing: 1,
      marginBottom: 4,
    },
    date: { fontSize: 12, color: t.textGray },
    total: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 4,
    },
  });
}
