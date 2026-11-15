import TransferModal from "@/components/TransferModal";
import { useAuth } from "@/context/AuthContext";
import { api, WalletTransaction } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function WalletScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { token } = useAuth();
  const styles = createStyles(theme);

  const [balanceKobo, setBalanceKobo] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBalance, setShowBalance] = useState(true);
  const [transferOpen, setTransferOpen] = useState(false);

  // Top up state
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [toppingUp, setToppingUp] = useState(false);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const [walletRes, txRes] = await Promise.all([
      api.getWallet(token),
      api.getWalletTransactions(token),
    ]);
    if (walletRes.success) setBalanceKobo(walletRes.data.balance_kobo);
    if (txRes.success && txRes.data) setTransactions(txRes.data);
    setLoading(false);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const handleTopUp = async () => {
    if (!token) return;
    const numericAmount = Number(topUpAmount);
    if (isNaN(numericAmount) || numericAmount < 100) {
      return Alert.alert("Invalid Amount", "Minimum top-up is ₦100.");
    }

    setToppingUp(true);
    const amountKobo = Math.round(numericAmount * 100);

    const res = await api.initializePayment(token, "flutterwave", amountKobo);

    if (res.success && res.data?.checkoutUrl) {
      await WebBrowser.openBrowserAsync(res.data.checkoutUrl);
      // When user returns, reload balance in case webhook fired
      await loadData();
      setTopUpOpen(false);
      setTopUpAmount("");
    } else {
      Alert.alert("Error", res.message || "Could not initialize top-up.");
    }
    setToppingUp(false);
  };

  const formatDate = (isoString: string) => {
    const d = new Date(isoString);
    return d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.headerBtn}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={24} color={theme.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>Chowlin Credit</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={["#0C513F", "#063024"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.balanceCard}
        >
          <View style={styles.cardHeader}>
            <Text style={styles.balanceLabel}>TOTAL BALANCE</Text>
            <Pressable onPress={() => setShowBalance(!showBalance)} hitSlop={8}>
              <Ionicons
                name={showBalance ? "eye-outline" : "eye-off-outline"}
                size={20}
                color="rgba(255,255,255,0.7)"
              />
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator
              color="#FFFFFF"
              size="large"
              style={{ alignSelf: "flex-start", marginTop: 10 }}
            />
          ) : (
            <Text style={styles.balanceAmount}>
              {showBalance
                ? `₦${(balanceKobo / 100).toLocaleString()}`
                : "₦ • • • • •"}
            </Text>
          )}

          <View style={styles.cardFooter}>
            <Text style={styles.cardNumber}>**** **** **** 4029</Text>
            <Ionicons name="card" size={24} color="rgba(255,255,255,0.4)" />
          </View>
        </LinearGradient>

        {/* ACTION BUTTONS */}
        <View style={styles.actionsRow}>
          <Pressable
            style={styles.actionBtn}
            onPress={() => setTopUpOpen(true)}
          >
            <View style={styles.actionIconWrap}>
              <Ionicons name="add" size={24} color={theme.primary} />
            </View>
            <Text style={styles.actionText}>Top Up</Text>
          </Pressable>

          <Pressable
            style={styles.actionBtn}
            onPress={() => setTransferOpen(true)}
          >
            <View style={styles.actionIconWrap}>
              <Ionicons name="paper-plane" size={22} color={theme.primary} />
            </View>
            <Text style={styles.actionText}>Transfer</Text>
          </Pressable>

          <Pressable style={styles.actionBtn}>
            <View style={styles.actionIconWrap}>
              <Ionicons
                name="receipt-outline"
                size={22}
                color={theme.primary}
              />
            </View>
            <Text style={styles.actionText}>History</Text>
          </Pressable>
        </View>

        <View style={styles.txSection}>
          <Text style={styles.sectionTitle}>Recent Transactions</Text>
          {transactions.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons
                name="swap-vertical"
                size={40}
                color={theme.textLight}
              />
              <Text style={styles.emptyText}>No transactions yet.</Text>
            </View>
          ) : (
            transactions.map((tx) => {
              const isCredit = tx.amount_kobo > 0;
              const amount = Math.abs(tx.amount_kobo / 100);
              return (
                <View key={tx.id} style={styles.txRow}>
                  <View
                    style={[
                      styles.txIcon,
                      isCredit ? styles.txIconCredit : styles.txIconDebit,
                    ]}
                  >
                    <Ionicons
                      name={isCredit ? "arrow-down" : "arrow-up"}
                      size={18}
                      color={isCredit ? "#10B981" : "#DC2626"}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txTitle}>
                      {tx.note ||
                        (isCredit ? "Wallet Credit" : "Order Payment")}
                    </Text>
                    <Text style={styles.txDate}>
                      {formatDate(tx.created_at)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.txAmount,
                      { color: isCredit ? "#10B981" : theme.textDark },
                    ]}
                  >
                    {isCredit ? "+" : "-"}₦{amount.toLocaleString()}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      <TransferModal
        visible={transferOpen}
        onClose={() => setTransferOpen(false)}
        onSuccess={loadData}
        currentBalanceKobo={balanceKobo}
      />

      {/* TOP UP MODAL */}
      <Modal
        visible={topUpOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setTopUpOpen(false)}
      >
        <SafeAreaView style={styles.container} edges={["top"]}>
          <View style={styles.header}>
            <Pressable
              onPress={() => setTopUpOpen(false)}
              style={styles.headerBtn}
            >
              <Ionicons name="close" size={24} color={theme.textDark} />
            </Pressable>
            <Text style={styles.headerTitle}>Top Up Wallet</Text>
            <View style={{ width: 40 }} />
          </View>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={styles.topUpContent}>
              <View style={styles.topUpIconWrap}>
                <Ionicons name="wallet" size={32} color={theme.primary} />
              </View>
              <Text style={styles.topUpTitle}>Add Money</Text>
              <Text style={styles.topUpSubtitle}>
                Fund your wallet using your card via Flutterwave.
              </Text>

              <Text style={styles.label}>Amount (₦)</Text>
              <TextInput
                style={styles.inputPlain}
                placeholder="e.g. 2000"
                placeholderTextColor={theme.textLight}
                value={topUpAmount}
                onChangeText={(text) =>
                  setTopUpAmount(text.replace(/[^0-9]/g, ""))
                }
                keyboardType="numeric"
              />

              <Pressable
                style={[styles.payBtn, toppingUp && { opacity: 0.5 }]}
                onPress={handleTopUp}
                disabled={toppingUp}
              >
                {toppingUp ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.payBtnText}>Proceed to Payment</Text>
                )}
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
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
    scrollBody: { padding: 20 },
    balanceCard: {
      borderRadius: 24,
      padding: 24,
      marginBottom: 24,
      shadowColor: "#0C513F",
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.3,
      shadowRadius: 20,
      elevation: 8,
    },
    cardHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 8,
    },
    balanceLabel: {
      color: "rgba(255,255,255,0.7)",
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.5,
    },
    balanceAmount: {
      color: "#FFFFFF",
      fontSize: 42,
      fontWeight: "800",
      letterSpacing: -1,
      marginBottom: 24,
    },
    cardFooter: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    cardNumber: {
      color: "rgba(255,255,255,0.5)",
      fontSize: 14,
      fontWeight: "600",
      letterSpacing: 2,
    },
    actionsRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 30,
      paddingHorizontal: 10,
    },
    actionBtn: { alignItems: "center", gap: 8 },
    actionIconWrap: {
      width: 56,
      height: 56,
      borderRadius: 20,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
    },
    actionText: { fontSize: 12, fontWeight: "600", color: t.textDark },
    txSection: { marginBottom: 20 },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 16,
    },
    emptyBox: { alignItems: "center", paddingVertical: 40 },
    emptyText: { fontSize: 14, color: t.textGray, marginTop: 10 },
    txRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    txIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      justifyContent: "center",
      alignItems: "center",
    },
    txIconCredit: { backgroundColor: "#D1FAE5" },
    txIconDebit: { backgroundColor: "#FEE2E2" },
    txTitle: {
      fontSize: 15,
      fontWeight: "600",
      color: t.textDark,
      marginBottom: 4,
    },
    txDate: { fontSize: 12, color: t.textGray },
    txAmount: { fontSize: 15, fontWeight: "800" },

    // Top Up Modal Styles
    topUpContent: { padding: 24, alignItems: "center" },
    topUpIconWrap: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 20,
    },
    topUpTitle: {
      fontSize: 24,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 8,
    },
    topUpSubtitle: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
      marginBottom: 32,
      lineHeight: 20,
    },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textGray,
      alignSelf: "flex-start",
      marginBottom: 8,
    },
    inputPlain: {
      width: "100%",
      backgroundColor: t.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 18,
      fontWeight: "700",
      color: t.textDark,
      marginBottom: 20,
    },
    payBtn: {
      width: "100%",
      height: 56,
      backgroundColor: t.primary,
      borderRadius: 16,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 10,
    },
    payBtnText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
  });
}
