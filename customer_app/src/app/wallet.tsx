import FlutterwaveWebView from "@/components/FlutterwaveWebView";
import TransferModal from "@/components/TransferModal";
import { useAuth } from "@/context/AuthContext";
import { api, WalletTransaction } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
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

const PAYMENT_POLL_INTERVAL_MS = 2000;
const PAYMENT_POLL_ATTEMPTS = 30;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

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

  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [toppingUp, setToppingUp] = useState(false);

  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);

  const [activePaymentReference, setActivePaymentReference] = useState("");
  const [activeCheckoutUrl, setActiveCheckoutUrl] = useState("");
  const [paymentStatusMessage, setPaymentStatusMessage] = useState("");
  const [checkingPayment, setCheckingPayment] = useState(false);

  const pollingReferenceRef = useRef<string | null>(null);

  const loadData = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const [walletRes, txRes] = await Promise.all([
        api.getWallet(token),
        api.getWalletTransactions(token),
      ]);

      if (walletRes.success && walletRes.data) {
        setBalanceKobo(walletRes.data.balance_kobo);
      }

      if (txRes.success && txRes.data) {
        setTransactions(txRes.data);
      }
    } catch {
      Alert.alert("Wallet Error", "Unable to refresh your wallet information.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  const pollPaymentStatus = useCallback(
    async (reference: string) => {
      if (!token || !reference.trim()) return;

      if (pollingReferenceRef.current === reference) return;

      pollingReferenceRef.current = reference;
      setCheckingPayment(true);
      setPaymentStatusMessage("Checking payment confirmation with Chowlin...");

      try {
        for (let attempt = 0; attempt < PAYMENT_POLL_ATTEMPTS; attempt += 1) {
          if (attempt > 0) {
            await wait(PAYMENT_POLL_INTERVAL_MS);
          }

          const result = await api.getPaymentStatus(token, reference);

          if (!result.success || !result.data) {
            continue;
          }

          const payment = result.data;

          if (payment.status === "succeeded") {
            setActivePaymentReference("");
            setActiveCheckoutUrl("");
            setCheckoutUrl("");
            setShowCheckout(false);
            setPaymentStatusMessage(
              "Payment confirmed. Your Chowlin Credit has been updated.",
            );

            await loadData();

            Alert.alert(
              "Payment Successful",
              "Your wallet top-up has been confirmed.",
            );
            return;
          }

          if (payment.status === "failed") {
            setActivePaymentReference("");
            setActiveCheckoutUrl("");
            setCheckoutUrl("");
            setShowCheckout(false);
            setPaymentStatusMessage(
              "This payment was marked as failed. You can start a new top-up.",
            );

            await loadData();

            Alert.alert(
              "Payment Failed",
              "Your wallet was not credited. You can try again with a new payment.",
            );
            return;
          }

          if (
            payment.status === "not_found" ||
            payment.status === "unresolved"
          ) {
            setPaymentStatusMessage(
              payment.status === "unresolved"
                ? "Your payment is still being resolved. Do not start another top-up."
                : "Chowlin has not confirmed this payment yet. Keep the reference and check again.",
            );
            continue;
          }

          setPaymentStatusMessage(
            "Payment is awaiting confirmation. Keep this screen open or check again shortly.",
          );
        }

        setPaymentStatusMessage(
          "Payment confirmation is taking longer than expected. Your payment reference has been retained. Check again shortly.",
        );
      } finally {
        if (pollingReferenceRef.current === reference) {
          pollingReferenceRef.current = null;
        }

        setCheckingPayment(false);
      }
    },
    [token, loadData],
  );

  const recoverCurrentPayment = useCallback(async () => {
    if (!token) return;

    const result = await api.getCurrentPayment(token);

    if (!result.success || !result.data) return;

    const current = result.data;

    if (current.status === "not_found") {
      setActivePaymentReference("");
      setActiveCheckoutUrl("");
      setPaymentStatusMessage("");
      return;
    }

    if (current.status === "initialized" || current.status === "unresolved") {
      setActivePaymentReference(current.reference);
      setActiveCheckoutUrl("");
      setPaymentStatusMessage(
        current.message ||
          "An earlier wallet payment is still being resolved. Do not start another top-up.",
      );
      return;
    }

    if (current.status === "pending") {
      const payment = current.payment;

      setActivePaymentReference(payment.reference);
      setActiveCheckoutUrl(payment.checkoutUrl);
      setPaymentStatusMessage(
        "You have an unfinished Flutterwave payment. You can resume checkout or check its status.",
      );
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      void recoverCurrentPayment();
    }, [loadData, recoverCurrentPayment]),
  );

  const handleTopUp = async () => {
    if (!token) {
      Alert.alert("Session Expired", "Please sign in again.");
      return;
    }

    if (toppingUp) return;

    const numericAmount = Number(topUpAmount);

    if (
      !Number.isFinite(numericAmount) ||
      !Number.isInteger(numericAmount) ||
      numericAmount < 100
    ) {
      Alert.alert(
        "Invalid Amount",
        "Enter a valid amount. Minimum top-up is ₦100.",
      );
      return;
    }

    setToppingUp(true);

    try {
      const currentResult = await api.getCurrentPayment(token);

      if (!currentResult.success || !currentResult.data) {
        Alert.alert(
          "Payment Check Failed",
          currentResult.message ||
            "We could not check for an existing payment. No new payment has been started. Please try again.",
        );
        return;
      }

      const current = currentResult.data;

      if (current.status === "initialized" || current.status === "unresolved") {
        setActivePaymentReference(current.reference);
        setActiveCheckoutUrl("");
        setPaymentStatusMessage(
          current.message ||
            "Your previous payment is unresolved. Do not start another top-up.",
        );
        setTopUpOpen(false);

        Alert.alert(
          "Existing Payment",
          "Your previous wallet payment is still being resolved. Chowlin will check its status instead of creating another charge.",
        );

        void pollPaymentStatus(current.reference);
        return;
      }

      if (current.status === "pending") {
        const payment = current.payment;

        setActivePaymentReference(payment.reference);
        setActiveCheckoutUrl(payment.checkoutUrl);
        setTopUpOpen(false);
        setPaymentStatusMessage(
          "Your existing Flutterwave checkout has been restored.",
        );

        setCheckoutUrl(payment.checkoutUrl);
        setShowCheckout(true);
        return;
      }

      const amountKobo = numericAmount * 100;
      const idempotencyKey = Crypto.randomUUID();

      const result = await api.initializePayment(
        token,
        "flutterwave",
        amountKobo,
        idempotencyKey,
      );

      if (!result.success || !result.data) {
        Alert.alert(
          "Payment Error",
          result.message || "Could not initialize payment.",
        );
        return;
      }

      if (
        result.data.method !== "hosted_checkout" ||
        typeof result.data.checkoutUrl !== "string" ||
        !result.data.checkoutUrl.startsWith("https://")
      ) {
        Alert.alert(
          "Payment Error",
          "Flutterwave did not return a valid hosted checkout page.",
        );
        return;
      }

      setActivePaymentReference(result.data.reference);
      setActiveCheckoutUrl(result.data.checkoutUrl);
      setPaymentStatusMessage(
        "Complete payment on Flutterwave. Chowlin will confirm it with the backend.",
      );

      setCheckoutUrl(result.data.checkoutUrl);
      setTopUpOpen(false);
      setShowCheckout(true);
    } catch {
      Alert.alert(
        "Payment Error",
        "Unable to check or initialize payment. Please try again.",
      );
    } finally {
      setToppingUp(false);
    }
  };

  const handleCheckoutClosed = () => {
    setShowCheckout(false);
    setCheckoutUrl("");

    if (activePaymentReference) {
      void pollPaymentStatus(activePaymentReference);
    }

    void loadData();
  };

  const handleCheckoutRedirect = () => {
    setShowCheckout(false);
    setCheckoutUrl("");

    if (activePaymentReference) {
      void pollPaymentStatus(activePaymentReference);
    }

    void loadData();
  };

  const handleResumeCheckout = () => {
    if (!activeCheckoutUrl.startsWith("https://")) return;

    setCheckoutUrl(activeCheckoutUrl);
    setShowCheckout(true);
  };

  const handleCheckPayment = () => {
    if (!activePaymentReference) return;

    void pollPaymentStatus(activePaymentReference);
  };

  const formatDate = (isoString: string) => {
    const date = new Date(isoString);

    return date.toLocaleDateString("en-GB", {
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

          <Pressable style={styles.actionBtn} onPress={() => void loadData()}>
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

        {activePaymentReference ? (
          <View style={styles.paymentRecoveryCard}>
            <View style={styles.recoveryHeader}>
              <Ionicons name="time-outline" size={21} color={theme.primary} />
              <Text style={styles.recoveryTitle}>Wallet payment pending</Text>
            </View>

            <Text style={styles.recoveryMessage}>
              {paymentStatusMessage ||
                "An earlier wallet payment needs confirmation."}
            </Text>

            <Text style={styles.referenceLabel}>Payment reference</Text>
            <Text selectable style={styles.referenceValue}>
              {activePaymentReference}
            </Text>

            {activeCheckoutUrl ? (
              <Pressable
                style={styles.resumeButton}
                onPress={handleResumeCheckout}
              >
                <Ionicons name="card-outline" size={18} color="#FFFFFF" />
                <Text style={styles.resumeButtonText}>Resume Checkout</Text>
              </Pressable>
            ) : null}

            <Pressable
              style={[styles.checkButton, checkingPayment && { opacity: 0.65 }]}
              onPress={handleCheckPayment}
              disabled={checkingPayment}
            >
              {checkingPayment ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Ionicons name="refresh" size={18} color={theme.primary} />
              )}

              <Text style={styles.checkButtonText}>
                {checkingPayment
                  ? "Checking payment..."
                  : "Check Payment Status"}
              </Text>
            </Pressable>
          </View>
        ) : null}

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

      <FlutterwaveWebView
        visible={showCheckout}
        checkoutUrl={checkoutUrl}
        onClose={handleCheckoutClosed}
        onSuccess={handleCheckoutRedirect}
      />

      <Modal
        visible={topUpOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (!toppingUp) setTopUpOpen(false);
        }}
      >
        <SafeAreaView style={styles.container} edges={["top"]}>
          <View style={styles.header}>
            <Pressable
              onPress={() => setTopUpOpen(false)}
              style={styles.headerBtn}
              disabled={toppingUp}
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
                Fund your Chowlin Credit securely through Flutterwave's hosted
                payment page. Existing payments are checked before a new payment
                can start.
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
                editable={!toppingUp}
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
    container: {
      flex: 1,
      backgroundColor: t.background,
    },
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
    headerTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: t.textDark,
    },
    scrollBody: {
      padding: 20,
    },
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
    actionBtn: {
      alignItems: "center",
      gap: 8,
    },
    actionIconWrap: {
      width: 56,
      height: 56,
      borderRadius: 20,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
    },
    actionText: {
      fontSize: 12,
      fontWeight: "600",
      color: t.textDark,
    },
    paymentRecoveryCard: {
      backgroundColor: t.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: t.border,
      padding: 16,
      marginBottom: 26,
    },
    recoveryHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      marginBottom: 10,
    },
    recoveryTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: t.textDark,
    },
    recoveryMessage: {
      fontSize: 13,
      lineHeight: 19,
      color: t.textGray,
      marginBottom: 14,
    },
    referenceLabel: {
      fontSize: 11,
      color: t.textGray,
      fontWeight: "700",
      marginBottom: 4,
    },
    referenceValue: {
      fontSize: 12,
      color: t.textDark,
      fontWeight: "700",
      marginBottom: 14,
    },
    resumeButton: {
      minHeight: 46,
      borderRadius: 12,
      backgroundColor: t.primary,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
      marginBottom: 10,
    },
    resumeButtonText: {
      color: "#FFFFFF",
      fontSize: 14,
      fontWeight: "800",
    },
    checkButton: {
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
    },
    checkButtonText: {
      color: t.primary,
      fontSize: 13,
      fontWeight: "800",
    },
    txSection: {
      marginBottom: 20,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 16,
    },
    emptyBox: {
      alignItems: "center",
      paddingVertical: 40,
    },
    emptyText: {
      fontSize: 14,
      color: t.textGray,
      marginTop: 10,
    },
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
    txIconCredit: {
      backgroundColor: "#D1FAE5",
    },
    txIconDebit: {
      backgroundColor: "#FEE2E2",
    },
    txTitle: {
      fontSize: 15,
      fontWeight: "600",
      color: t.textDark,
      marginBottom: 4,
    },
    txDate: {
      fontSize: 12,
      color: t.textGray,
    },
    txAmount: {
      fontSize: 15,
      fontWeight: "800",
    },
    topUpContent: {
      padding: 24,
      alignItems: "center",
    },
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
    payBtnText: {
      color: "#FFF",
      fontSize: 16,
      fontWeight: "800",
    },
  });
}
