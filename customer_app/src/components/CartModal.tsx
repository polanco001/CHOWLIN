import { useCart } from "@/context/CartContext";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const FLAT_DELIVERY_FEE = 500;

export default function CartModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { cart, updateQuantity, cartTotal } = useCart();

  const finalTotal = cartTotal + (cart.length > 0 ? FLAT_DELIVERY_FEE : 0);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn} hitSlop={8}>
            <Ionicons name="close" size={24} color={theme.textDark} />
          </Pressable>
          <Text style={styles.headerTitle}>Your Cart</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          {cart.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="cart-outline" size={48} color={theme.textLight} />
              <Text style={styles.emptyTitle}>Your cart is empty</Text>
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
                        <Ionicons
                          name="remove"
                          size={16}
                          color={theme.primary}
                        />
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
                    ₦{FLAT_DELIVERY_FEE.toLocaleString()}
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
              onPress={() => alert("Next step: NestJS Checkout")}
            >
              <Text style={styles.checkoutBtnText}>
                Checkout • ₦{finalTotal.toLocaleString()}
              </Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    </Modal>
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
    emptyBox: { flex: 1, justifyContent: "center", alignItems: "center" },
    emptyTitle: {
      fontSize: 18,
      fontWeight: "700",
      color: t.textGray,
      marginTop: 16,
    },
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
      paddingBottom: 30,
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
