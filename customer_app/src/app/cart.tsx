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

  const formatNaira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={23} color={theme.textDark} />
        </Pressable>

        <Text style={styles.headerTitle}>My Basket</Text>

        <View style={styles.headerRight}>
          <Text style={styles.itemCount}>{cart.length} items</Text>
        </View>
      </View>

      {cart.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIcon}>
            <Ionicons name="basket-outline" size={46} color={theme.primary} />
          </View>
          <Text style={styles.emptyTitle}>Your basket is empty</Text>
          <Text style={styles.emptySubtitle}>
            Add delicious meals from your favourite vendors.
          </Text>
          <Pressable style={styles.shopButton} onPress={() => router.back()}>
            <Text style={styles.shopButtonText}>Explore food</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <FlatList
            data={cart}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View style={styles.vendorCard}>
                <View style={styles.vendorIcon}>
                  <Ionicons
                    name="restaurant-outline"
                    size={22}
                    color={theme.primary}
                  />
                </View>
                <View style={styles.vendorInfo}>
                  <Text style={styles.vendorCaption}>YOUR ORDER FROM</Text>
                  <Text style={styles.vendorName}>
                    {cart[0]?.vendor || "Chowlin Vendor"}
                  </Text>
                </View>
                <Ionicons
                  name="checkmark-circle"
                  size={21}
                  color={theme.primary}
                />
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.itemCard}>
                <View style={styles.foodIcon}>
                  <Ionicons
                    name="fast-food-outline"
                    size={27}
                    color={theme.primary}
                  />
                </View>

                <View style={styles.itemDetails}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.itemPrice}>
                    {formatNaira(item.price)}
                  </Text>

                  <View style={styles.quantityControls}>
                    <Pressable
                      style={styles.quantityButton}
                      onPress={() => updateQuantity(item.id, -1)}
                    >
                      <Ionicons name="remove" size={17} color={theme.primary} />
                    </Pressable>

                    <Text style={styles.quantityText}>{item.quantity}</Text>

                    <Pressable
                      style={styles.quantityButton}
                      onPress={() => updateQuantity(item.id, 1)}
                    >
                      <Ionicons name="add" size={17} color={theme.primary} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.itemRight}>
                  <Text style={styles.lineTotal}>
                    {formatNaira(item.price * item.quantity)}
                  </Text>
                </View>
              </View>
            )}
            ListFooterComponent={
              <View style={styles.summaryCard}>
                <Text style={styles.summaryHeading}>Order summary</Text>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>
                    Subtotal (
                    {cart.reduce((sum, item) => sum + item.quantity, 0)} items)
                  </Text>
                  <Text style={styles.summaryValue}>
                    {formatNaira(cartTotal)}
                  </Text>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Delivery fee</Text>
                  <Text style={styles.deliveryPending}>
                    Calculated at checkout
                  </Text>
                </View>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryRow}>
                  <Text style={styles.totalLabel}>Food subtotal</Text>
                  <Text style={styles.totalValue}>
                    {formatNaira(cartTotal)}
                  </Text>
                </View>
              </View>
            }
          />

          <View style={styles.footer}>
            <View style={styles.footerPrice}>
              <Text style={styles.footerCaption}>FOOD SUBTOTAL</Text>
              <Text style={styles.footerTotal}>{formatNaira(cartTotal)}</Text>
            </View>

            <Pressable
              style={styles.checkoutButton}
              onPress={() => router.push("/checkout")}
            >
              <Text style={styles.checkoutButtonText}>
                Continue to checkout
              </Text>
              <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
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
    header: {
      height: 60,
      paddingHorizontal: 18,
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
      fontSize: 19,
      fontWeight: "800",
      color: t.textDark,
    },
    headerRight: {
      minWidth: 55,
      alignItems: "flex-end",
    },
    itemCount: {
      color: t.textGray,
      fontSize: 12,
      fontWeight: "600",
    },
    listContent: {
      padding: 18,
      paddingBottom: 30,
    },
    vendorCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.card,
      borderRadius: 17,
      padding: 15,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: t.border,
    },
    vendorIcon: {
      width: 44,
      height: 44,
      borderRadius: 13,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
      marginRight: 12,
    },
    vendorInfo: {
      flex: 1,
    },
    vendorCaption: {
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 1,
      color: t.textLight,
      marginBottom: 4,
    },
    vendorName: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
    },
    itemCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.card,
      borderRadius: 17,
      padding: 13,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: t.border,
    },
    foodIcon: {
      width: 55,
      height: 55,
      borderRadius: 14,
      backgroundColor: t.primary + "10",
      justifyContent: "center",
      alignItems: "center",
      marginRight: 12,
    },
    itemDetails: {
      flex: 1,
    },
    itemName: {
      fontSize: 14,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 5,
    },
    itemPrice: {
      fontSize: 13,
      fontWeight: "700",
      color: t.primary,
      marginBottom: 10,
    },
    quantityControls: {
      flexDirection: "row",
      alignItems: "center",
      gap: 13,
    },
    quantityButton: {
      width: 28,
      height: 28,
      borderRadius: 9,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
    },
    quantityText: {
      minWidth: 12,
      textAlign: "center",
      color: t.textDark,
      fontSize: 14,
      fontWeight: "800",
    },
    itemRight: {
      alignSelf: "flex-start",
      paddingTop: 3,
      marginLeft: 5,
    },
    lineTotal: {
      fontSize: 13,
      fontWeight: "800",
      color: t.textDark,
    },
    summaryCard: {
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 18,
      marginTop: 8,
      borderWidth: 1,
      borderColor: t.border,
    },
    summaryHeading: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 18,
    },
    summaryRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 14,
      gap: 12,
    },
    summaryLabel: {
      fontSize: 13,
      color: t.textGray,
      flex: 1,
    },
    summaryValue: {
      fontSize: 13,
      fontWeight: "700",
      color: t.textDark,
    },
    deliveryPending: {
      fontSize: 11,
      color: t.textLight,
      textAlign: "right",
    },
    summaryDivider: {
      height: 1,
      backgroundColor: t.hairline,
      marginVertical: 5,
    },
    totalLabel: {
      fontSize: 15,
      fontWeight: "800",
      color: t.textDark,
    },
    totalValue: {
      fontSize: 17,
      fontWeight: "900",
      color: t.primary,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 18,
      paddingVertical: 14,
      paddingBottom: 16,
      backgroundColor: t.background,
      borderTopWidth: 1,
      borderTopColor: t.hairline,
      gap: 14,
    },
    footerPrice: {
      flex: 1,
    },
    footerCaption: {
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 1,
      color: t.textLight,
      marginBottom: 4,
    },
    footerTotal: {
      fontSize: 19,
      fontWeight: "900",
      color: t.textDark,
    },
    checkoutButton: {
      flex: 1.5,
      height: 54,
      borderRadius: 15,
      backgroundColor: t.primary,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 10,
    },
    checkoutButtonText: {
      color: "#FFFFFF",
      fontSize: 14,
      fontWeight: "800",
    },
    emptyContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 35,
    },
    emptyIcon: {
      width: 90,
      height: 90,
      borderRadius: 28,
      backgroundColor: t.primary + "12",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 20,
    },
    emptyTitle: {
      fontSize: 20,
      fontWeight: "900",
      color: t.textDark,
      marginBottom: 8,
    },
    emptySubtitle: {
      fontSize: 13,
      color: t.textGray,
      textAlign: "center",
      lineHeight: 20,
    },
    shopButton: {
      marginTop: 22,
      backgroundColor: t.primary,
      paddingHorizontal: 26,
      paddingVertical: 14,
      borderRadius: 14,
    },
    shopButtonText: {
      color: "#FFFFFF",
      fontSize: 14,
      fontWeight: "800",
    },
  });
}
