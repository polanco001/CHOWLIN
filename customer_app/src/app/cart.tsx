import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useCart } from "@/context/CartContext";
import { Theme, useTheme } from "@/theme/ThemeContext";

export default function CartScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { cart, updateQuantity, cartTotal } = useCart();

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const itemsLabel = `${totalItems} ${totalItems === 1 ? "item" : "items"}`;

  const formatNaira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={theme.textDark} />
        </Pressable>

        <Text style={styles.headerTitle}>Basket</Text>
      </View>

      {cart.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>Your basket is empty</Text>

          <Text style={styles.emptySubtitle}>
            Add something from a vendor and it will show up here.
          </Text>

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
            ]}
            onPress={() => router.back()}
          >
            <Text style={styles.primaryButtonText}>Browse food</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <FlatList
            data={cart}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              <View style={styles.vendorSection}>
                <Text style={styles.vendorCaption}>Ordering from</Text>
                <Text style={styles.vendorName}>
                  {cart[0]?.vendor || "Chowlin Vendor"}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.itemRow}>
                <View style={styles.itemDetails}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.name}
                  </Text>

                  <Text style={styles.itemPrice}>
                    {formatNaira(item.price)} each
                  </Text>

                  <View style={styles.stepper}>
                    <Pressable
                      style={styles.stepButton}
                      onPress={() => updateQuantity(item.id, -1)}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove one ${item.name}`}
                    >
                      <Ionicons
                        name="remove"
                        size={16}
                        color={theme.textDark}
                      />
                    </Pressable>

                    <Text style={styles.quantityText}>{item.quantity}</Text>

                    <Pressable
                      style={styles.stepButton}
                      onPress={() => updateQuantity(item.id, 1)}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`Add one more ${item.name}`}
                    >
                      <Ionicons name="add" size={16} color={theme.textDark} />
                    </Pressable>
                  </View>
                </View>

                <Text style={styles.lineTotal}>
                  {formatNaira(item.price * item.quantity)}
                </Text>
              </View>
            )}
            ListFooterComponent={
              <View style={styles.summarySection}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Food, {itemsLabel}</Text>
                  <Text style={styles.summaryValue}>
                    {formatNaira(cartTotal)}
                  </Text>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Delivery fee</Text>
                  <Text style={styles.summaryPending}>Set at checkout</Text>
                </View>

                <Text style={styles.deliveryNote}>
                  The fee depends on the drop-off point you choose.
                </Text>
              </View>
            }
          />

          <View style={styles.footer}>
            <View style={styles.footerPrice}>
              <Text style={styles.footerCaption}>Food total</Text>
              <Text style={styles.footerTotal}>{formatNaira(cartTotal)}</Text>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.checkoutButton,
                pressed && styles.pressed,
              ]}
              onPress={() => router.push("/checkout")}
            >
              <Text style={styles.checkoutButtonText}>Checkout</Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.background,
    },
    pressed: {
      opacity: 0.8,
    },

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

    listContent: {
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 24,
    },

    vendorSection: {
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    vendorCaption: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
    },
    vendorName: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 18,
      color: t.textDark,
      marginTop: 2,
    },

    itemRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    itemDetails: {
      flex: 1,
      minWidth: 0,
      marginRight: 12,
    },
    itemName: {
      fontFamily: "Outfit_600SemiBold",
      fontSize: 16,
      lineHeight: 21,
      color: t.textDark,
    },
    itemPrice: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
      marginTop: 2,
      marginBottom: 12,
    },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 8,
    },
    stepButton: {
      width: 34,
      height: 32,
      justifyContent: "center",
      alignItems: "center",
    },
    quantityText: {
      minWidth: 24,
      textAlign: "center",
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: t.textDark,
    },
    lineTotal: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 15,
      color: t.textDark,
    },

    summarySection: {
      paddingTop: 20,
    },
    summaryRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 10,
      gap: 12,
    },
    summaryLabel: {
      flex: 1,
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: t.textGray,
    },
    summaryValue: {
      fontFamily: "Inter_500Medium",
      fontSize: 14,
      color: t.textDark,
    },
    summaryPending: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: t.textGray,
    },
    deliveryNote: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      lineHeight: 19,
      color: t.textGray,
      marginTop: 2,
    },

    footer: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingVertical: 12,
      backgroundColor: t.background,
      borderTopWidth: 1,
      borderTopColor: t.hairline,
      gap: 16,
    },
    footerPrice: {
      flex: 1,
    },
    footerCaption: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: t.textGray,
    },
    footerTotal: {
      fontFamily: "Outfit_700Bold",
      fontSize: 22,
      letterSpacing: -0.4,
      color: t.textDark,
      marginTop: 1,
    },
    checkoutButton: {
      flex: 1.2,
      height: 50,
      borderRadius: 10,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    checkoutButtonText: {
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
    emptySubtitle: {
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
  });
}
