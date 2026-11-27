import { useAuth } from "@/context/AuthContext";
import { api, Order } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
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

export default function OrdersScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { token } = useAuth();
  const styles = createStyles(theme);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      setLoading(true);
      api.getMyOrders(token).then((res) => {
        if (res.success) setOrders(res.data);
        setLoading(false);
      });
    }, [token]),
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>My Orders</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {loading ? (
          <ActivityIndicator
            size="large"
            color={theme.primary}
            style={{ marginTop: 40 }}
          />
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
                <Text style={styles.status}>
                  {o.status.replace(/_/g, " ").toUpperCase()}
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
