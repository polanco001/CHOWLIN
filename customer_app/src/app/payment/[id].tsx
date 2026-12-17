import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  ImageStyle,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";

import BachsWebView from "@/components/BachsWebView";
import FlutterwaveWebView from "@/components/FlutterwaveWebView";
import { useAuth } from "@/context/AuthContext";
import {
  api,
  CurrentPaymentResponse,
  OrderDetail,
  PaymentInitialization,
} from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";

type HostedPaymentProvider = "flutterwave" | "bash";
type PaymentProvider = HostedPaymentProvider | "chowlin" | "existing";
type RecoveryResult = "found" | "not_found" | "unknown";

const BACHS_LOGO_URI = "https://bachs.io/brand/bachs-lockup-black.png";

const FLUTTERWAVE_LOGO = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1013.12 241.26">
  <rect fill="#2a3362" x="328.78" y="82.1" width="16.11" height="82.89"/>
  <path fill="#2a3362" d="M407.24 135.58c0 11.44-7.36 16.58-17.16 16.58s-16.35-5.14-16.35-16V106.62H357.62V139.9c0 16.57 10.39 26.26 27.67 26.26 10.86 0 16.93-4 21-8.52h.94l1.4 7.36h14.82V106.62H407.24Z"/>
  <path fill="#2a3362" d="M565.27 153.44c-11.79 0-18.44-5.37-19.49-13.19h51.13a33.78 33.78 0 0 0 .35-4.91c-.11-21-16-29.89-33-29.89-19.73 0-34.56 11.8-34.56 30.83 0 18.09 14.25 29.88 35.61 29.88 17.87 0 29.77-7.93 32.23-20.08H581.62c-1.99 4.79-7.71 7.36-16.35 7.36Zm-1-35.26c10.28 0 16.23 4.55 17.17 11H546.13c1.51-6.19 7.47-11 18.14-11Z"/>
  <path fill="#2a3362" d="M624.63 115h-1l-1.52-8.41H607.47V165h16.11V139.9c0-11.33 6.53-17.63 18.68-17.63a32.5 32.5 0 0 1 6.58.58V106.62h-2.25c-10.74 0-17.41 2.22-21.96 8.38Z"/>
  <polygon fill="#2a3362" points="727.94 146.78 727.01 146.78 713.23 110.24 696.65 110.24 683.11 146.67 682.06 146.67 669.22 106.62 653.22 106.62 672.95 165 690.47 165 704.48 127.75 705.41 127.75 719.19 165 736.82 165 756.55 106.62 740.55 106.62"/>
  <path fill="#2a3362" d="M820.67 148V128.46c0-15.88-13.43-23-30.13-23-17.74 0-28.83 8.41-30.35 21H776.3c1.17-5.49 5.84-8.52 14.24-8.52s14 3.15 14 9.57V129l-26.27 2c-12.14.94-21 6.31-21 17.75 0 11.79 10.16 17.39 25.1 17.39 12.06 0 19.41-3.36 23.91-8.43h.8c2.53 5.7 7.66 7.27 13.24 7.27h6.77V153.09h-1.52c-2.59-.09-4.1-1.63-4.1-5.09Zm-16.12-6.19c0 9.23-11 12.26-20.43 12.26-6.42 0-10.62-1.63-10.62-6.07 0-4 3.62-5.95 9-6.42l22.06-1.63Z"/>
  <polygon fill="#2a3362" points="880.23 106.62 861.43 148.89 860.38 148.89 841.35 106.62 823.95 106.62 851.15 165 870.42 165 897.5 106.62 880.23 106.62"/>
  <path fill="#2a3362" d="M949 146.08c-2 4.79-7.71 7.36-16.35 7.36-11.79 0-18.44-5.37-19.49-13.19h51.13a33.78 33.78 0 0 0 .35-4.91c-.11-21-16-29.89-33-29.89-19.73 0-34.55 11.8-34.55 30.83 0 18.09 14.24 29.88 35.6 29.88 17.87 0 29.77-7.93 32.23-20.08Zm-17.4-27.9c10.28 0 16.23 4.55 17.17 11H913.47c1.51-6.18 7.47-11 18.13-11Z"/>
  <path fill="#2a3362" d="M302.6 102.32c0-5.14 3.62-7.35 8.29-7.35a24.17 24.17 0 0 1 6.42.93L320 84.22a36.71 36.71 0 0 0-12.14-2.1c-11.91 0-21.48 6.31-21.48 19.38v5.12h-13.9v12.79h13.9V165H302.6v-45.6h18.16V106.62H302.6Z"/>
  <path fill="#2a3362" d="M459 90.16H444l-.84 16.46H430.48v12.79h12.38v28.78c0 9.8 5 18 20 18a52.84 52.84 0 0 0 11.56-1.28V152.62a34.29 34.29 0 0 1-6.66.82c-8.05 0-8.75-4.55-8.75-8.06v-26h16V106.62H459Z"/>
  <path fill="#2a3362" d="M509.59 90.16H494.64l-.84 16.46H481.09v12.79h12.38v28.78c0 9.8 5 18 20 18a52.84 52.84 0 0 0 11.56-1.28V152.62a34.29 34.29 0 0 1-6.66.82c-8.05 0-8.75-4.55-8.75-8.06v-26h16.05V106.62H509.59Z"/>
  <path fill="#009a46" d="M48.23 79.89c0-9.37 2.74-17.37 8.49-23.12l10 10C55.59 77.86 65.31 112.34 97 144.06s66.19 41.43 77.31 30.32l10 10c-18.76 18.76-61.49 5.45-97.26-30.33C62.24 129.23 48.23 101.07 48.23 79.89Z"/>
  <path fill="#ff5805" d="M111.29 193c-9.37 0-17.37-2.74-23.13-8.49l10-10c11.11 11.11 45.59 1.39 77.31-30.32S216.89 78 205.78 66.89l10-10c18.77 18.76 5.45 61.49-30.33 97.26C160.63 179 132.47 193 111.29 193Z"/>
  <path fill="#f5afcb" d="M188.76 139.84c-6.07-17.48-18.47-36.16-34.92-52.6-35.77-35.78-78.5-49.1-97.26-30.33h0c-1.33 1.34-.18 4.65 2.58 7.41s6.07 3.9 7.4 2.57c11.12-11.11 45.6-1.39 77.31 30.33 15 15 26.18 31.75 31.57 47.25 4.72 13.59 4.26 24.55-1.24 30.05h0c-1.34 1.33-.18 4.65 2.57 7.4s6.07 3.91 7.41 2.57c11.61-11.61 13.24-27.49 6.58-46.65Z"/>
  <path fill="#ff9b00" d="M215.76 56.91c-9.63-9.63-25.49-11.26-44.67-4.59-17.47 6.06-36.16 18.47-52.6 34.91C82.72 123 69.4 165.73 88.16 184.5h0c1.34 1.33 4.65.18 7.41-2.57s3.91-6.07 2.57-7.41C87 163.41 96.75 128.93 128.47 97.21c15-15 31.75-26.18 47.25-31.57 13.59-4.71 24.55-4.26 30.06 1.24h0c1.33 1.33 4.65 4.65 7.4 2.58s3.91-6.06 2.58-7.39Z"/>
</svg>
`;

const PAID_STATUSES = [
  "awaiting_vendor",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "on_the_way",
  "delivered",
];

const TERMINAL_STATUSES = ["expired_refunded", "cancelled"];
const POLL_INTERVAL = 5000;
const MAX_POLL_ATTEMPTS = 30;

const formatNaira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id;

  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const { token } = useAuth();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [provider, setProvider] = useState<PaymentProvider | null>(null);

  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmingPayment, setConfirmingPayment] = useState(false);

  const [confirmationMessage, setConfirmationMessage] = useState("");
  const [error, setError] = useState("");

  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);
  const [activePaymentSession, setActivePaymentSession] = useState(false);
  const [notPayable, setNotPayable] = useState(false);

  const idempotencyKey = useRef(Crypto.randomUUID());
  const verificationRunning = useRef(false);
  const navigatedToTracking = useRef(false);
  const screenFocused = useRef(true);
  const checkoutReturnHandled = useRef(false);

  const amountKobo = order?.total_kobo ?? 0;

  const providerName =
    provider === "flutterwave"
      ? "Flutterwave"
      : provider === "bash"
        ? "Bachs"
        : provider === "chowlin"
          ? "Chowlin Credit"
          : "existing payment provider";

  const goToTracking = useCallback(() => {
    if (!orderId || navigatedToTracking.current) return;

    navigatedToTracking.current = true;
    setShowCheckout(false);
    setConfirmingPayment(false);
    setConfirmationMessage("");

    router.replace({
      pathname: "/order/[id]",
      params: { id: orderId },
    });
  }, [orderId, router]);

  const handleOrderStatus = useCallback(
    (updatedOrder: OrderDetail): "paid" | "terminal" | "pending" => {
      setOrder(updatedOrder);

      if (PAID_STATUSES.includes(updatedOrder.status)) {
        goToTracking();
        return "paid";
      }

      if (TERMINAL_STATUSES.includes(updatedOrder.status)) {
        setActivePaymentSession(false);
        setNotPayable(true);
        setProvider(null);
        setShowCheckout(false);
        setCheckoutUrl("");
        setError("This order is no longer payable.");
        setConfirmationMessage("");
        return "terminal";
      }

      return "pending";
    },
    [goToTracking],
  );

  const checkPaymentOnce = useCallback(
    async (reference?: string): Promise<"paid" | "failed" | "pending"> => {
      if (!token || !orderId || navigatedToTracking.current) {
        return "pending";
      }

      if (reference) {
        try {
          const paymentResult = await api.getPaymentStatus(token, reference);

          if (paymentResult.success && paymentResult.data) {
            if (paymentResult.data.status === "failed") {
              setActivePaymentSession(false);
              setShowCheckout(false);
              setCheckoutUrl("");
              setPaymentReference("");
              idempotencyKey.current = Crypto.randomUUID();
              setError(
                "The payment was not completed. You can start another payment.",
              );
              setConfirmationMessage("");
              return "failed";
            }
          }
        } catch {
          // Retry temporary network errors during the next check.
        }
      }

      try {
        const orderResult = await api.getOrderDetails(token, orderId);

        if (orderResult.success && orderResult.data) {
          const status = handleOrderStatus(orderResult.data);

          if (status === "paid") return "paid";
          if (status === "terminal") return "failed";
        }
      } catch {
        // Keep the payment session available for another check.
      }

      return "pending";
    },
    [token, orderId, handleOrderStatus],
  );

  const pollForPayment = useCallback(
    async (reference?: string): Promise<boolean> => {
      if (!token || !orderId || navigatedToTracking.current) return false;
      if (verificationRunning.current) return false;

      verificationRunning.current = true;
      setChecking(true);
      setConfirmingPayment(true);
      setError("");

      try {
        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
          if (navigatedToTracking.current || !screenFocused.current) {
            return false;
          }

          if (attempt > 0) {
            setConfirmationMessage(
              `Checking payment with Chowlin... ${attempt}/${MAX_POLL_ATTEMPTS}`,
            );
            await wait(POLL_INTERVAL);
          }

          if (navigatedToTracking.current || !screenFocused.current) {
            return false;
          }

          const result = await checkPaymentOnce(reference);

          if (result === "paid") {
            setConfirmationMessage("Payment confirmed. Opening your order...");
            return true;
          }

          if (result === "failed") return false;
        }

        setConfirmationMessage(
          "Your payment is still being processed. Chowlin has not confirmed it yet. You can check again shortly.",
        );

        return false;
      } finally {
        verificationRunning.current = false;
        setChecking(false);
        setConfirmingPayment(false);
      }
    },
    [token, orderId, checkPaymentOnce],
  );

  const verifyPayment = useCallback(
    async (showMessage = true): Promise<boolean> => {
      if (!token || !orderId) return false;
      if (verificationRunning.current) return false;

      verificationRunning.current = true;
      setChecking(true);

      try {
        const result = await checkPaymentOnce(paymentReference || undefined);

        if (result === "paid") return true;

        if (result === "failed") {
          if (showMessage) {
            Alert.alert(
              "Payment not completed",
              "Chowlin has not confirmed this payment. You can check your order status before starting another payment.",
            );
          }
          return false;
        }

        if (showMessage) {
          Alert.alert(
            "Payment not confirmed yet",
            "Chowlin has not confirmed your payment. If you have already paid, wait a moment and check again.",
          );
        }

        return false;
      } finally {
        verificationRunning.current = false;
        setChecking(false);
      }
    },
    [token, orderId, paymentReference, checkPaymentOnce],
  );

  const handleCheckoutReturn = useCallback(async () => {
    if (
      !token ||
      !orderId ||
      navigatedToTracking.current ||
      checkoutReturnHandled.current
    ) {
      return;
    }

    checkoutReturnHandled.current = true;
    setShowCheckout(false);
    setConfirmationMessage(
      `You have returned from ${providerName} checkout. Chowlin is checking your payment...`,
    );

    await pollForPayment(paymentReference || undefined);
  }, [token, orderId, providerName, paymentReference, pollForPayment]);

  const handleCheckoutCancel = useCallback(async () => {
    if (!token || !orderId || navigatedToTracking.current) return;

    setShowCheckout(false);
    setConfirmationMessage(
      "Checkout was closed before the payment was completed. You can try again, or check the payment status if you have already paid.",
    );

    await verifyPayment(false);
  }, [token, orderId, verifyPayment]);

  const restorePaymentSession = useCallback(
    async (current: CurrentPaymentResponse) => {
      if (current.status === "not_found") return;

      if (current.status === "initialized" || current.status === "unresolved") {
        setProvider(current.provider);
        setPaymentReference(current.reference);
        setCheckoutUrl("");
        setActivePaymentSession(true);

        setConfirmationMessage(
          current.status === "unresolved"
            ? "Chowlin found a payment attempt whose result is still being verified. Check its status before trying another payment."
            : "Chowlin found an existing payment attempt. Check its status before starting another payment.",
        );

        return;
      }

      if (current.status !== "pending") return;

      const existing: PaymentInitialization = current.payment;
      const existingProvider = existing.provider;

      setPaymentReference(existing.reference);
      setActivePaymentSession(true);

      if (existingProvider === "flutterwave" || existingProvider === "bash") {
        setProvider(existingProvider);
        setCheckoutUrl(existing.checkoutUrl);
      } else {
        setProvider("existing");
        setCheckoutUrl("");
      }
    },
    [],
  );

  const recoverCurrentPayment =
    useCallback(async (): Promise<RecoveryResult> => {
      if (!token || !orderId) return "unknown";

      try {
        const result = await api.getCurrentPayment(token, orderId);

        if (!result.success || !result.data) return "unknown";
        if (result.data.status === "not_found") return "not_found";

        await restorePaymentSession(result.data);
        return "found";
      } catch {
        return "unknown";
      }
    }, [token, orderId, restorePaymentSession]);

  const loadScreen = useCallback(async () => {
    if (!token || !orderId || navigatedToTracking.current) return;

    setLoading(true);
    setError("");

    try {
      const orderResult = await api.getOrderDetails(token, orderId);

      if (!orderResult.success || !orderResult.data) {
        setError(orderResult.message || "Unable to load this order.");
        return;
      }

      const orderStatus = handleOrderStatus(orderResult.data);

      if (orderStatus === "paid" || orderStatus === "terminal") return;

      try {
        const walletResult = await api.getWallet(token);

        if (walletResult.success && walletResult.data) {
          setWalletBalance(walletResult.data.balance_kobo ?? 0);
        }
      } catch {
        setWalletBalance(null);
      }

      const recovery = await recoverCurrentPayment();

      if (recovery === "not_found") {
        setActivePaymentSession(false);
        setPaymentReference("");
        setCheckoutUrl("");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load your order.",
      );
    } finally {
      setLoading(false);
    }
  }, [token, orderId, handleOrderStatus, recoverCurrentPayment]);

  useFocusEffect(
    useCallback(() => {
      screenFocused.current = true;
      void loadScreen();

      return () => {
        screenFocused.current = false;
      };
    }, [loadScreen]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (
        nextState === "active" &&
        screenFocused.current &&
        paymentReference &&
        !navigatedToTracking.current
      ) {
        void verifyPayment(false);
      }
    });

    return () => subscription.remove();
  }, [paymentReference, verifyPayment]);

  const handlePayWithCredit = async () => {
    if (!token || !orderId || paying) return;

    if (walletBalance === null || walletBalance < amountKobo) {
      Alert.alert(
        "Insufficient Chowlin Credit",
        "Your available Chowlin Credit balance is not enough to pay for this order.",
      );
      return;
    }

    Alert.alert(
      "Pay with Chowlin Credit",
      `Pay ${formatNaira(amountKobo)} from your Chowlin Credit wallet?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Pay now",
          onPress: async () => {
            setPaying(true);
            setError("");
            setConfirmationMessage(
              "Chowlin is processing your wallet payment...",
            );

            try {
              const result = await api.payWithCredit(token, orderId);

              if (!result.success) {
                Alert.alert(
                  "Payment failed",
                  result.message || "Could not pay with Chowlin Credit.",
                );
                setConfirmationMessage("");
                return;
              }

              await pollForPayment();
            } catch (err) {
              Alert.alert(
                "Payment failed",
                err instanceof Error
                  ? err.message
                  : "Could not complete wallet payment.",
              );
              setConfirmationMessage("");
            } finally {
              setPaying(false);
            }
          },
        },
      ],
    );
  };

  const handleProviderPayment = async () => {
    if (!token || !orderId || paying || confirmingPayment || notPayable) return;

    if (!provider) {
      Alert.alert("Choose a provider", "Select a payment provider first.");
      return;
    }

    if (provider === "chowlin") {
      await handlePayWithCredit();
      return;
    }

    if (activePaymentSession) {
      if (checkoutUrl && provider === "flutterwave") {
        checkoutReturnHandled.current = false;
        setShowCheckout(true);
        return;
      }

      if (checkoutUrl && provider === "bash") {
        checkoutReturnHandled.current = false;
        setShowCheckout(true);
        return;
      }

      await verifyPayment(true);
      return;
    }

    if (provider !== "flutterwave" && provider !== "bash") {
      Alert.alert(
        "Payment provider unavailable",
        "This existing payment session does not identify its provider. Check its status before starting another payment.",
      );
      return;
    }

    setPaying(true);
    setError("");
    setConfirmationMessage("");

    try {
      const result = await api.initializePayment(
        token,
        provider,
        amountKobo,
        idempotencyKey.current,
        orderId,
      );

      if (!result.success || !result.data) {
        const recovery = await recoverCurrentPayment();

        if (recovery === "not_found") {
          idempotencyKey.current = Crypto.randomUUID();
        }

        if (recovery === "found") {
          Alert.alert(
            "Existing payment found",
            "Chowlin found an existing payment attempt for this order. Resume its checkout or check its status instead of creating another payment.",
          );
        } else {
          Alert.alert(
            "Unable to start payment",
            result.message ||
              "Payment initialization could not be completed. Check your payment status before trying again.",
          );
        }

        return;
      }

      const session = result.data;

      setPaymentReference(session.reference);
      setCheckoutUrl(session.checkoutUrl);
      setActivePaymentSession(true);
      setProvider(session.provider);
      checkoutReturnHandled.current = false;
      setShowCheckout(true);
    } catch (err) {
      const recovery = await recoverCurrentPayment();

      if (recovery === "not_found") {
        idempotencyKey.current = Crypto.randomUUID();
      }

      if (recovery === "found") {
        Alert.alert(
          "Existing payment found",
          "Chowlin recovered your payment attempt. Use the existing session rather than starting another payment.",
        );
      } else {
        Alert.alert(
          "Payment connection interrupted",
          err instanceof Error
            ? `${err.message} Check your payment status before trying again.`
            : "The connection was interrupted. Check your payment status before trying again.",
        );
      }
    } finally {
      setPaying(false);
    }
  };

  const selectProvider = (nextProvider: PaymentProvider) => {
    if (paying || checking || confirmingPayment || activePaymentSession || notPayable) {
      return;
    }

    setProvider(nextProvider);
    setError("");
    setConfirmationMessage("");
  };

  const renderProvider = (
    value: HostedPaymentProvider | "chowlin",
    title: string,
    subtitle: string,
  ) => {
    const selected = provider === value;
    const disabled = activePaymentSession || paying || confirmingPayment || notPayable;

    return (
      <Pressable
        key={value}
        style={[
          styles.option,
          selected && styles.optionSelected,
          disabled && !selected && styles.optionDisabled,
        ]}
        onPress={() => selectProvider(value)}
        disabled={disabled}
      >
        <View style={[styles.radio, selected && styles.radioSelected]}>
          {selected ? <View style={styles.radioDot} /> : null}
        </View>

        <View style={styles.optionText}>
          <Text style={styles.optionTitle}>{title}</Text>
          <Text style={styles.optionSubtitle}>{subtitle}</Text>
        </View>

        <View style={styles.optionLogo}>
          {value === "flutterwave" ? (
            <SvgXml
              xml={FLUTTERWAVE_LOGO}
              width={76}
              height={18}
              preserveAspectRatio="xMidYMid meet"
            />
          ) : value === "bash" ? (
            <Image
              source={{ uri: BACHS_LOGO_URI }}
              style={styles.bachsLogo}
              resizeMode="contain"
              accessibilityLabel="Bachs logo"
            />
          ) : (
            <Image
              source={require("@/assets/images/chowlin-icon.png")}
              style={styles.chowlinLogo}
              resizeMode="contain"
              accessibilityLabel="Chowlin logo"
            />
          )}
        </View>
      </Pressable>
    );
  };

  if (loading && !order) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={styles.loadingText}>Loading payment details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Unable to load payment</Text>
          <Text style={styles.errorMessage}>{error}</Text>
          <Pressable style={styles.primaryButton} onPress={loadScreen}>
            <Text style={styles.primaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const canContinue = provider !== null;

  const continueLabel = activePaymentSession
    ? provider === "existing"
      ? "Check existing payment"
      : !checkoutUrl
        ? `Check ${providerName} payment`
        : `Resume ${providerName} checkout`
    : provider === "chowlin"
      ? "Pay with Chowlin Credit"
      : provider === "bash"
        ? "Continue to Bachs"
        : "Continue to Flutterwave";

  const providerHint =
    provider === "flutterwave"
      ? "You'll finish the payment on Flutterwave's page."
      : provider === "bash"
        ? "You'll finish the payment on Bachs' page."
        : provider === "existing"
          ? "Chowlin found an existing payment session. Check its status before starting another payment."
          : "";

  const buttonDisabled =
    !canContinue ||
    paying ||
    checking ||
    confirmingPayment ||
    (provider === "chowlin" &&
      (walletBalance === null || walletBalance < amountKobo));

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (provider && !activePaymentSession) {
              setProvider(null);
              setError("");
              return;
            }
            router.back();
          }}
          style={styles.backButton}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={24} color={theme.textDark} />
        </Pressable>

        <Text style={styles.headerTitle}>Payment</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.summary}>
          <View style={styles.summaryText}>
            <Text style={styles.vendorName} numberOfLines={1}>
              {order.vendors?.name || "Chowlin Vendor"}
            </Text>
            <Text style={styles.orderNumber}>
              Order #{orderId?.slice(0, 8).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.amount}>{formatNaira(amountKobo)}</Text>
        </View>

        <Text style={styles.sectionTitle}>Pay with</Text>

        <View style={styles.optionList}>
          {renderProvider(
            "flutterwave",
            "Flutterwave",
            "Card, bank transfer, USSD, OPay",
          )}
          {renderProvider("bash", "Bachs", "Card, bank transfer")}
          {renderProvider(
            "chowlin",
            "Chowlin Credit",
            "Use your wallet balance",
          )}
        </View>

        {providerHint ? (
          <Text style={styles.providerHint}>{providerHint}</Text>
        ) : null}

        {provider === "chowlin" ? (
          <View style={styles.walletBox}>
            <View style={styles.walletRow}>
              <Text style={styles.walletLabel}>Wallet balance</Text>
              <Text style={styles.walletBalance}>
                {walletBalance === null
                  ? "Unavailable"
                  : formatNaira(walletBalance)}
              </Text>
            </View>

            {walletBalance !== null && walletBalance < amountKobo ? (
              <Text style={styles.insufficientText}>
                Your balance is not enough to cover this order.
              </Text>
            ) : (
              <Text style={styles.walletHint}>
                You're only charged after you confirm.
              </Text>
            )}
          </View>
        ) : null}

        {activePaymentSession ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Payment already started</Text>
            <Text style={styles.noticeMessage}>
              {checkoutUrl
                ? "An existing checkout is available. Resume it rather than creating another payment."
                : "Chowlin found an existing payment attempt. Check its status before starting another payment."}
            </Text>
          </View>
        ) : null}

        {confirmingPayment ? (
          <View style={[styles.notice, styles.noticeRow]}>
            <ActivityIndicator size="small" color={theme.primary} />
            <View style={styles.noticeContent}>
              <Text style={styles.noticeTitle}>Confirming payment</Text>
              <Text style={styles.noticeMessage}>{confirmationMessage}</Text>
            </View>
          </View>
        ) : null}

        {!confirmingPayment && confirmationMessage ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Payment processing</Text>
            <Text style={styles.noticeMessage}>{confirmationMessage}</Text>

            <Pressable
              onPress={() => void pollForPayment(paymentReference || undefined)}
              style={styles.retryButton}
              disabled={checking}
            >
              <Text style={styles.retryText}>Check again</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorNotice}>
            <Text style={styles.errorNoticeText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.securityText}>
          Chowlin never stores your card details.
        </Text>
      </ScrollView>

      {provider && !notPayable ? (
        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [
              styles.payButton,
              buttonDisabled && styles.disabledButton,
              pressed && styles.payButtonPressed,
            ]}
            disabled={buttonDisabled}
            onPress={handleProviderPayment}
          >
            {paying || checking || confirmingPayment ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.payButtonText}>{continueLabel}</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      <FlutterwaveWebView
        visible={showCheckout && provider === "flutterwave"}
        checkoutUrl={checkoutUrl}
        onClose={handleCheckoutCancel}
        onSuccess={handleCheckoutReturn}
      />

      <BachsWebView
        visible={showCheckout && provider === "bash"}
        checkoutUrl={checkoutUrl}
        onClose={handleCheckoutCancel}
        onSuccess={handleCheckoutReturn}
      />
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
      color: t.textDark,
      fontSize: 18,
      fontWeight: "600",
    },

    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 28,
    },

    // order summary
    summary: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: 16,
      marginBottom: 28,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.hairline,
    },

    summaryText: {
      flex: 1,
      minWidth: 0,
    },

    vendorName: {
      color: t.textDark,
      fontSize: 16,
      fontWeight: "600",
    },

    orderNumber: {
      color: t.textGray,
      fontSize: 13,
      marginTop: 3,
    },

    amount: {
      color: t.textDark,
      fontSize: 22,
      fontWeight: "700",
    },

    // payment options
    sectionTitle: {
      color: t.textDark,
      fontSize: 16,
      fontWeight: "600",
      marginBottom: 12,
    },

    optionList: {
      gap: 10,
    },

    option: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 15,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.hairline,
    },

    optionSelected: {
      borderColor: t.primary,
      backgroundColor: t.primary + "0C",
    },

    optionDisabled: {
      opacity: 0.45,
    },

    radio: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: t.textLight,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },

    radioSelected: {
      borderColor: t.primary,
    },

    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: t.primary,
    },

    optionText: {
      flex: 1,
      minWidth: 0,
    },

    optionTitle: {
      color: t.textDark,
      fontSize: 15,
      fontWeight: "600",
    },

    optionSubtitle: {
      color: t.textGray,
      fontSize: 13,
      marginTop: 2,
    },

    optionLogo: {
      width: 80,
      alignItems: "flex-end",
      justifyContent: "center",
      marginLeft: 8,
    },

    bachsLogo: {
      width: 72,
      height: 24,
    } as ImageStyle,

    chowlinLogo: {
      width: 30,
      height: 30,
    } as ImageStyle,

    providerHint: {
      color: t.textGray,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 12,
    },

    // wallet
    walletBox: {
      marginTop: 14,
      padding: 14,
      borderRadius: 12,
      backgroundColor: t.primary + "0C",
    },

    walletRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },

    walletLabel: {
      color: t.textGray,
      fontSize: 14,
    },

    walletBalance: {
      color: t.textDark,
      fontSize: 18,
      fontWeight: "700",
    },

    walletHint: {
      color: t.textGray,
      fontSize: 13,
      marginTop: 8,
    },

    insufficientText: {
      color: "#DC2626",
      fontSize: 13,
      marginTop: 8,
    },

    // notices
    notice: {
      marginTop: 16,
      padding: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.hairline,
    },

    noticeRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
    },

    noticeContent: {
      flex: 1,
    },

    noticeTitle: {
      color: t.textDark,
      fontSize: 14,
      fontWeight: "600",
      marginBottom: 3,
    },

    noticeMessage: {
      color: t.textGray,
      fontSize: 13,
      lineHeight: 19,
    },

    retryButton: {
      alignSelf: "flex-start",
      marginTop: 10,
      paddingVertical: 4,
    },

    retryText: {
      color: t.primary,
      fontSize: 14,
      fontWeight: "600",
    },

    errorNotice: {
      marginTop: 16,
      padding: 14,
      borderRadius: 12,
      backgroundColor: "#DC262612",
    },

    errorNoticeText: {
      color: "#DC2626",
      fontSize: 13,
      lineHeight: 19,
    },

    securityText: {
      color: t.textLight,
      fontSize: 12,
      textAlign: "center",
      marginTop: 28,
    },

    // bottom button
    footer: {
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 12,
      backgroundColor: t.background,
    },

    payButton: {
      minHeight: 52,
      borderRadius: 12,
      backgroundColor: t.primary,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 16,
    },

    payButtonPressed: {
      opacity: 0.86,
    },

    disabledButton: {
      opacity: 0.45,
    },

    payButtonText: {
      color: "#FFFFFF",
      fontSize: 16,
      fontWeight: "600",
      textAlign: "center",
    },

    // loading / load error
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 25,
    },

    loadingText: {
      color: t.textGray,
      fontSize: 14,
      marginTop: 12,
    },

    errorTitle: {
      fontSize: 18,
      fontWeight: "600",
      color: t.textDark,
    },

    errorMessage: {
      fontSize: 14,
      lineHeight: 20,
      color: t.textGray,
      textAlign: "center",
      marginTop: 8,
    },

    primaryButton: {
      backgroundColor: t.primary,
      paddingHorizontal: 24,
      paddingVertical: 13,
      borderRadius: 12,
      marginTop: 20,
    },

    primaryButtonText: {
      color: "#FFFFFF",
      fontSize: 15,
      fontWeight: "600",
    },
  });
}
