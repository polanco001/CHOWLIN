import BachsWebView from "@/components/BachsWebView";
import FlutterwaveWebView from "@/components/FlutterwaveWebView";
import TransferModal from "@/components/TransferModal";
import { useAuth } from "@/context/AuthContext";
import { api, WalletTransaction } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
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

type PaymentProvider = "flutterwave" | "bash";

const PROVIDER_LABELS: Record<PaymentProvider, string> = {
  flutterwave: "Flutterwave",
  bash: "Bachs",
};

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

  // null means the balance has not been loaded yet (or could not be loaded).
  // It is never shown as ₦0.00, so a failed load cannot look like an empty wallet.
  const [balanceKobo, setBalanceKobo] = useState<number | null>(null);
  const [loadError, setLoadError] = useState("");
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBalance, setShowBalance] = useState(true);
  const [transferOpen, setTransferOpen] = useState(false);

  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [selectedProvider, setSelectedProvider] =
    useState<PaymentProvider>("flutterwave");
  const [toppingUp, setToppingUp] = useState(false);

  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);
  const [activeCheckoutProvider, setActiveCheckoutProvider] =
    useState<PaymentProvider | null>(null);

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

      let failure = "";

      if (
        walletRes.success &&
        typeof walletRes.data?.balance_kobo === "number"
      ) {
        setBalanceKobo(walletRes.data.balance_kobo);
      } else {
        failure = walletRes.success
          ? "The server returned an invalid wallet."
          : walletRes.message;
      }

      if (txRes.success && txRes.data) {
        setTransactions(txRes.data);
      } else if (!failure && !txRes.success) {
        failure = txRes.message;
      }

      setLoadError(failure);
    } catch {
      setLoadError("Unable to refresh your wallet information.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  const pollPaymentStatus = useCallback(
    async (reference: string, maxAttempts = PAYMENT_POLL_ATTEMPTS) => {
      if (!token || !reference.trim()) return;

      if (pollingReferenceRef.current === reference) return;

      pollingReferenceRef.current = reference;
      setCheckingPayment(true);
      setPaymentStatusMessage("Checking payment confirmation with Chowlin...");

      try {
        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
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
            setActiveCheckoutProvider(null);
            setPaymentStatusMessage(
              "Payment confirmed. Your Chowlin Credit has been updated.",
            );

            await loadData();

            Alert.alert(
              "Payment successful",
              "Your wallet top-up has been confirmed by Chowlin.",
            );
            return;
          }

          if (payment.status === "failed") {
            setActivePaymentReference("");
            setActiveCheckoutUrl("");
            setCheckoutUrl("");
            setShowCheckout(false);
            setActiveCheckoutProvider(null);
            setPaymentStatusMessage(
              "This payment was marked as failed. You can start a new top-up.",
            );

            await loadData();

            Alert.alert(
              "Payment failed",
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
          maxAttempts <= 1
            ? "Payment has not been confirmed yet. If you already paid, tap Check status again shortly."
            : "Payment confirmation is taking longer than expected. Your payment reference has been retained. Check again shortly.",
        );
      } catch {
        setPaymentStatusMessage(
          "We could not retrieve the latest payment status. Your payment reference has been retained. Try checking again.",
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

    try {
      const result = await api.getCurrentPayment(token);

      if (!result.success || !result.data) return;

      const current = result.data;

      if (current.status === "not_found") {
        setActivePaymentReference("");
        setActiveCheckoutUrl("");
        setActiveCheckoutProvider(null);
        setPaymentStatusMessage("");
        return;
      }

      if (current.status === "initialized" || current.status === "unresolved") {
        setActivePaymentReference(current.reference);
        setActiveCheckoutUrl("");
        setActiveCheckoutProvider(null);
        setPaymentStatusMessage(
          current.message ||
            "An earlier wallet payment is still being resolved. Do not start another top-up.",
        );
        return;
      }

      if (current.status === "pending") {
        const payment = current.payment;

        setActivePaymentReference(payment.reference);

        const validCheckoutUrl =
          typeof payment.checkoutUrl === "string" &&
          payment.checkoutUrl.startsWith("https://");

        const validProvider =
          payment.provider === "flutterwave" || payment.provider === "bash"
            ? payment.provider
            : null;

        setActiveCheckoutProvider(validProvider);
        setActiveCheckoutUrl(
          validCheckoutUrl && validProvider ? payment.checkoutUrl : "",
        );

        setPaymentStatusMessage(
          validCheckoutUrl && validProvider
            ? "You have an unfinished wallet payment. You can resume checkout or check its status."
            : "An existing wallet payment was found, but its checkout provider or link is unavailable. Check its status before starting another payment.",
        );
      }
    } catch {
      // Keep the wallet usable if payment recovery is temporarily unavailable.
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
      Alert.alert("Session expired", "Please sign in again.");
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
        "Invalid amount",
        "Enter a valid amount. Minimum top-up is ₦100.",
      );
      return;
    }

    setToppingUp(true);

    try {
      const currentResult = await api.getCurrentPayment(token);

      if (!currentResult.success || !currentResult.data) {
        Alert.alert(
          "Payment check failed",
          currentResult.message ||
            "We could not check for an existing payment. No new payment has been started. Please try again.",
        );
        return;
      }

      const current = currentResult.data;

      if (current.status === "initialized" || current.status === "unresolved") {
        setActivePaymentReference(current.reference);
        setActiveCheckoutUrl("");
        setActiveCheckoutProvider(null);
        setPaymentStatusMessage(
          current.message ||
            "Your previous payment is unresolved. Do not start another top-up.",
        );
        setTopUpOpen(false);

        Alert.alert(
          "Existing payment",
          "Your previous wallet payment is still being resolved. Chowlin will check its status instead of creating another charge.",
        );

        void pollPaymentStatus(current.reference);
        return;
      }

      if (current.status === "pending") {
        const payment = current.payment;

        const validCheckoutUrl =
          typeof payment.checkoutUrl === "string" &&
          payment.checkoutUrl.startsWith("https://");

        const validProvider =
          payment.provider === "flutterwave" || payment.provider === "bash"
            ? payment.provider
            : null;

        setActivePaymentReference(payment.reference);
        setActiveCheckoutProvider(validProvider);
        setActiveCheckoutUrl(
          validCheckoutUrl && validProvider ? payment.checkoutUrl : "",
        );
        setTopUpOpen(false);

        if (!validCheckoutUrl || !validProvider) {
          setPaymentStatusMessage(
            "Your existing payment is pending, but its checkout link or provider is unavailable. Check its status before starting another payment.",
          );

          Alert.alert(
            "Checkout unavailable",
            "Chowlin found an existing payment but could not safely restore its checkout page. Check its status before trying again.",
          );
          return;
        }

        setPaymentStatusMessage(
          "Your existing wallet checkout has been restored.",
        );

        setCheckoutUrl(payment.checkoutUrl);
        setShowCheckout(true);
        return;
      }

      const amountKobo = numericAmount * 100;
      const idempotencyKey = Crypto.randomUUID();

      const result = await api.initializePayment(
        token,
        selectedProvider,
        amountKobo,
        idempotencyKey,
      );

      if (!result.success || !result.data) {
        Alert.alert(
          "Payment error",
          result.message || "Could not initialize payment.",
        );
        return;
      }

      if (
        result.data.method !== "hosted_checkout" ||
        typeof result.data.checkoutUrl !== "string" ||
        !result.data.checkoutUrl.startsWith("https://") ||
        typeof result.data.reference !== "string" ||
        !result.data.reference.trim()
      ) {
        Alert.alert(
          "Payment error",
          "The payment provider did not return a valid hosted checkout session.",
        );
        return;
      }

      const providerName = PROVIDER_LABELS[selectedProvider];

      setActivePaymentReference(result.data.reference);
      setActiveCheckoutUrl(result.data.checkoutUrl);
      setActiveCheckoutProvider(selectedProvider);
      setPaymentStatusMessage(
        `Complete payment on ${providerName}. Chowlin will confirm the payment with its backend.`,
      );

      setCheckoutUrl(result.data.checkoutUrl);
      setTopUpOpen(false);
      setShowCheckout(true);
    } catch {
      Alert.alert(
        "Payment error",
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
      void pollPaymentStatus(activePaymentReference, 1);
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
    if (!activeCheckoutProvider) return;

    setCheckoutUrl(activeCheckoutUrl);
    setShowCheckout(true);
  };

  const handleCheckPayment = () => {
    if (!activePaymentReference) return;

    void pollPaymentStatus(activePaymentReference);
  };

  const [filter, setFilter] = useState<"All" | "Money in" | "Spent">("All");

  const [naira, kobo] = ((balanceKobo ?? 0) / 100).toFixed(2).split(".");
  const amount = Number(topUpAmount);
  const canPay = amount >= 100 && !toppingUp;
  const money = (k: number) => `₦${Math.abs(k / 100).toLocaleString()}`;
  const total = (sign: 1 | -1) =>
    transactions.reduce(
      (sum, tx) => (tx.amount_kobo * sign > 0 ? sum + tx.amount_kobo : sum),
      0,
    );
  const visible = transactions.filter(
    (tx) => filter === "All" || tx.amount_kobo > 0 === (filter === "Money in"),
  );
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  const circle = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
  ) => (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.actionCircle}>
        <Ionicons name={icon} size={26} color={theme.primary} />
      </View>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.grow}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <SafeAreaView style={styles.hero} edges={["top"]}>
          <View style={styles.nav}>
            <Pressable
              style={styles.glass}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={22} color="#FFF" />
            </Pressable>
            <Text style={styles.navTitle}>Chowlin Credit</Text>
            <Pressable
              style={styles.glass}
              onPress={() => setShowBalance(!showBalance)}
              accessibilityLabel={showBalance ? "Hide balance" : "Show balance"}
            >
              <Ionicons
                name={showBalance ? "eye-outline" : "eye-off-outline"}
                size={20}
                color="#FFF"
              />
            </Pressable>
          </View>

          <Text style={styles.heroLabel}>Your balance</Text>
          {loading && balanceKobo === null ? (
            <ActivityIndicator color="#FFF" style={styles.loader} />
          ) : balanceKobo === null ? (
            <Text style={styles.unavailable}>Unavailable</Text>
          ) : (
            <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit>
              <Text style={styles.minor}>₦</Text>
              {showBalance ? Number(naira).toLocaleString() : "••••"}
              {showBalance && <Text style={styles.minor}>.{kobo}</Text>}
            </Text>
          )}

          <View style={styles.actions}>
            {circle("add", "Top up", () => setTopUpOpen(true))}
            {circle("arrow-up", "Transfer", () => setTransferOpen(true))}
            {circle("refresh", "Refresh", () => void loadData())}
          </View>
        </SafeAreaView>

        <View style={styles.sheet}>
          {loadError ? (
            <View style={styles.errorBox}>
              <Text style={styles.strong}>Couldn't load your wallet</Text>
              <Text style={styles.muted}>{loadError}</Text>
              <Pressable
                style={styles.textBtn}
                onPress={() => void loadData()}
                disabled={loading}
              >
                <Text style={styles.link}>Try again</Text>
              </Pressable>
            </View>
          ) : null}

          {activePaymentReference ? (
            <View style={styles.pending}>
              <Text style={styles.heading}>Payment pending</Text>
              <Text style={styles.muted}>
                {paymentStatusMessage ||
                  "An earlier wallet payment needs confirmation."}
              </Text>
              <Text selectable style={styles.muted}>
                Ref: {activePaymentReference}
              </Text>
              {activeCheckoutUrl && activeCheckoutProvider ? (
                <Pressable style={styles.cta} onPress={handleResumeCheckout}>
                  <Text style={styles.ctaText}>Resume checkout</Text>
                </Pressable>
              ) : null}
              <Pressable
                style={styles.textBtn}
                onPress={handleCheckPayment}
                disabled={checkingPayment}
              >
                <Text style={styles.link}>
                  {checkingPayment ? "Checking payment..." : "Check status"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.summary}>
            {[["Added", total(1)] as const, ["Spent", total(-1)] as const].map(
              ([label, value]) => (
                <View key={label} style={styles.flex}>
                  <Text style={styles.muted}>{label} recently</Text>
                  <Text style={styles.statValue}>
                    {showBalance ? money(value) : "••••"}
                  </Text>
                </View>
              ),
            )}
          </View>

          <Text style={styles.heading}>Transactions</Text>
          <View style={styles.segment}>
            {(["All", "Money in", "Spent"] as const).map((name) => (
              <Pressable
                key={name}
                style={[styles.tab, filter === name && styles.tabOn]}
                onPress={() => setFilter(name)}
              >
                <Text
                  style={[styles.tabText, filter === name && styles.strong]}
                >
                  {name}
                </Text>
              </Pressable>
            ))}
          </View>

          {visible.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons
                name="receipt-outline"
                size={40}
                color={theme.textLight}
              />
              <Text style={styles.muted}>
                {loadError
                  ? "Transactions could not be loaded."
                  : "Nothing to show here yet."}
              </Text>
            </View>
          ) : (
            visible.map((tx) => {
              const credit = tx.amount_kobo > 0;
              return (
                <View key={tx.id} style={styles.tx}>
                  <View style={[styles.txIcon, credit && styles.txIconIn]}>
                    <Ionicons
                      name={credit ? "add" : "fast-food"}
                      size={18}
                      color={credit ? "#FFF" : theme.textDark}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.strong} numberOfLines={1}>
                      {tx.note || (credit ? "Wallet credit" : "Order payment")}
                    </Text>
                    <Text style={styles.muted}>{when(tx.created_at)}</Text>
                  </View>
                  <Text
                    style={[
                      styles.txAmount,
                      credit && { color: theme.primary },
                    ]}
                  >
                    {showBalance
                      ? `${credit ? "+" : "−"}${money(tx.amount_kobo)}`
                      : "••••"}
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
        visible={showCheckout && activeCheckoutProvider === "flutterwave"}
        checkoutUrl={checkoutUrl}
        onClose={handleCheckoutClosed}
        onSuccess={handleCheckoutRedirect}
      />
      <BachsWebView
        visible={showCheckout && activeCheckoutProvider === "bash"}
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
        <SafeAreaView style={styles.modal} edges={["top", "bottom"]}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={[styles.rowBetween, styles.modalHead]}>
              <Text style={styles.heading}>Top up wallet</Text>
              <Pressable
                style={styles.close}
                onPress={() => setTopUpOpen(false)}
                disabled={toppingUp}
                hitSlop={8}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={20} color={theme.textDark} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.strong}>How much?</Text>
              <View style={styles.field}>
                <Text style={styles.currency}>₦</Text>
                <TextInput
                  style={styles.input}
                  value={topUpAmount ? amount.toLocaleString("en-NG") : ""}
                  onChangeText={(text) =>
                    setTopUpAmount(
                      text
                        .replace(/[^0-9]/g, "")
                        .replace(/^0+/, "")
                        .slice(0, 7),
                    )
                  }
                  placeholder="0"
                  placeholderTextColor={theme.textLight}
                  keyboardType="number-pad"
                  editable={!toppingUp}
                  accessibilityLabel="Amount in naira"
                />
              </View>
              <Text style={styles.muted}>Minimum ₦100</Text>

              <View style={styles.chips}>
                {[1000, 2000, 5000, 10000].map((value) => (
                  <Pressable
                    key={value}
                    style={[styles.chip, amount === value && styles.chipOn]}
                    onPress={() => setTopUpAmount(String(value))}
                    disabled={toppingUp}
                  >
                    <Text
                      style={[styles.strong, amount === value && styles.white]}
                    >
                      ₦{value.toLocaleString()}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.strong}>Pay with</Text>
              {(Object.keys(PROVIDER_LABELS) as PaymentProvider[]).map((p) => {
                const on = selectedProvider === p;
                return (
                  <Pressable
                    key={p}
                    style={[styles.provider, on && styles.providerOn]}
                    onPress={() => setSelectedProvider(p)}
                    disabled={toppingUp}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <View style={styles.logoBox}>
                      <Ionicons
                        name="card-outline"
                        size={20}
                        color={theme.primary}
                      />
                    </View>
                    <Text style={[styles.strong, styles.flex]}>
                      {PROVIDER_LABELS[p]}
                    </Text>
                    <Ionicons
                      name={on ? "radio-button-on" : "radio-button-off"}
                      size={22}
                      color={on ? theme.primary : theme.textLight}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                style={[styles.cta, !canPay && styles.disabled]}
                onPress={handleTopUp}
                disabled={!canPay}
              >
                {toppingUp ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.ctaText}>
                    {amount >= 100
                      ? `Pay ₦${amount.toLocaleString()}`
                      : "Enter an amount"}
                  </Text>
                )}
              </Pressable>
              <Text style={[styles.muted, styles.center]}>
                You'll finish payment on {PROVIDER_LABELS[selectedProvider]}.
              </Text>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function createStyles(t: Theme) {
  const bold = "Outfit_700Bold";
  const row = { flexDirection: "row", alignItems: "center" } as const;
  const mid = { alignItems: "center", justifyContent: "center" } as const;
  const glassFill = "rgba(255,255,255,0.16)";
  const card = { backgroundColor: t.card, borderRadius: 22 };

  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.background },
    grow: { flexGrow: 1 },
    flex: { flex: 1 },
    pressed: { opacity: 0.75, transform: [{ scale: 0.95 }] },
    disabled: { opacity: 0.4 },

    hero: {
      backgroundColor: t.primary,
      paddingHorizontal: 20,
      paddingBottom: 44,
    },
    nav: { ...row, justifyContent: "space-between", paddingVertical: 10 },
    glass: {
      ...mid,
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: glassFill,
    },
    navTitle: { fontFamily: "Outfit_600SemiBold", fontSize: 17, color: "#FFF" },
    heroLabel: {
      fontFamily: "Inter_500Medium",
      fontSize: 14,
      color: "#FFF",
      textAlign: "center",
      marginTop: 12,
    },
    loader: { height: 56 },
    balance: {
      fontFamily: bold,
      fontSize: 44,
      lineHeight: 56,
      letterSpacing: -1.2,
      color: "#FFF",
      textAlign: "center",
    },
    unavailable: {
      fontFamily: bold,
      fontSize: 30,
      lineHeight: 56,
      color: "#FFF",
      textAlign: "center",
    },
    minor: { fontSize: 22, letterSpacing: 0 },
    actions: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 40,
      marginTop: 14,
    },
    action: { alignItems: "center", gap: 5 },
    actionCircle: {
      ...mid,
      width: 50,
      height: 50,
      borderRadius: 16,
      backgroundColor: "#FFF",
    },
    actionText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 13,
      color: "#FFF",
    },

    sheet: {
      flexGrow: 1,
      marginTop: -22,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: t.background,
      padding: 20,
      paddingBottom: 48,
    },
    summary: {
      ...row,
      ...card,
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 16,
      marginBottom: 22,
    },
    statValue: {
      fontFamily: bold,
      fontSize: 18,
      color: t.textDark,
      marginTop: 2,
    },
    heading: { fontFamily: bold, fontSize: 19, color: t.textDark },
    muted: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      lineHeight: 19,
      color: t.textGray,
    },
    strong: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 15,
      color: t.textDark,
    },

    segment: { ...card, flexDirection: "row", padding: 4, marginVertical: 12 },
    tab: { ...mid, flex: 1, height: 34, borderRadius: 18 },
    tabOn: { backgroundColor: t.background },
    tabText: { fontFamily: "Inter_500Medium", fontSize: 14, color: t.textGray },

    empty: { ...mid, gap: 10, paddingVertical: 44 },
    tx: {
      ...row,
      gap: 12,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: t.hairline,
    },
    txIcon: {
      ...mid,
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.card,
    },
    txIconIn: { backgroundColor: t.primary },
    txAmount: { fontFamily: bold, fontSize: 16, color: t.textDark },

    errorBox: {
      ...card,
      borderWidth: 1,
      borderColor: "#DC262655",
      padding: 16,
      gap: 6,
      marginBottom: 20,
    },
    pending: {
      ...card,
      borderWidth: 2,
      borderColor: t.primary,
      padding: 18,
      gap: 8,
      marginBottom: 20,
    },
    textBtn: { ...mid, height: 40 },
    link: { fontFamily: "Inter_600SemiBold", fontSize: 14, color: t.primary },
    cta: { ...mid, height: 58, borderRadius: 29, backgroundColor: t.primary },
    ctaText: { fontFamily: "Inter_600SemiBold", fontSize: 16, color: "#FFF" },

    modal: { flex: 1, backgroundColor: t.background },
    rowBetween: { ...row, justifyContent: "space-between" },
    modalHead: { paddingHorizontal: 20, paddingVertical: 14 },
    close: {
      ...mid,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: t.card,
    },
    modalBody: { paddingHorizontal: 20, paddingBottom: 20 },
    field: {
      ...row,
      gap: 8,
      height: 68,
      marginTop: 10,
      marginBottom: 6,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: t.border,
      backgroundColor: t.card,
    },
    currency: { fontFamily: bold, fontSize: 26, color: t.textGray },
    input: {
      flex: 1,
      fontFamily: bold,
      fontSize: 30,
      color: t.textDark,
      padding: 0,
    },
    chips: { flexDirection: "row", gap: 8, marginTop: 14, marginBottom: 28 },
    chip: {
      ...mid,
      flex: 1,
      height: 42,
      borderRadius: 12,
      backgroundColor: t.card,
    },
    chipOn: { backgroundColor: t.primary },
    white: { color: "#FFF" },
    logoBox: {
      ...mid,
      width: 40,
      height: 40,
      marginRight: 12,
      borderRadius: 10,
      backgroundColor: "#FFF",
    },
    provider: {
      ...row,
      height: 64,
      marginTop: 10,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: t.border,
    },
    providerOn: { borderColor: t.primary, backgroundColor: t.card },
    footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6, gap: 8 },
    center: { textAlign: "center" },
  });
}
