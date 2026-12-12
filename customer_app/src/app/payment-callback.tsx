import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";

const PAID_STATUSES = [
  "awaiting_vendor",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "on_the_way",
  "delivered",
];

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function PaymentCallbackScreen() {
  const params = useLocalSearchParams<{
    status?: string | string[];
    tx_ref?: string | string[];
    transaction_id?: string | string[];
  }>();

  const txRef = Array.isArray(params.tx_ref) ? params.tx_ref[0] : params.tx_ref;

  const { token } = useAuth();
  const router = useRouter();

  const [message, setMessage] = useState("Confirming your payment securely...");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    const confirmPayment = async () => {
      if (!token || !txRef?.trim()) {
        if (active) {
          setMessage(
            "Payment reference is missing. Return to Chowlin to check your payment.",
          );
          setFailed(true);
        }
        return;
      }

      let orderId: string | null = null;
      let isWalletPayment = false;

      for (let attempt = 0; attempt < 15; attempt += 1) {
        if (!active) return;

        if (attempt > 0) {
          await wait(2000);
        }

        try {
          // Only Chowlin's backend can confirm payment success.
          // Provider redirect parameters are never trusted as proof.
          const paymentResult = await api.getPaymentStatus(token, txRef);

          if (!paymentResult.success || !paymentResult.data) {
            continue;
          }

          const payment = paymentResult.data;

          if (payment.status === "not_found") {
            continue;
          }

          orderId = payment.orderId ?? null;
          isWalletPayment = !orderId;

          if (payment.status === "failed") {
            if (active) {
              if (orderId) {
                setMessage(
                  "The payment was not confirmed. Returning you to your order payment screen...",
                );

                router.replace({
                  pathname: "/payment/[id]",
                  params: { id: orderId },
                });
              } else {
                setMessage(
                  "Your wallet payment was not confirmed. Returning to your Chowlin Credit wallet...",
                );

                router.replace("/wallet");
              }
            }
            return;
          }

          if (payment.status === "succeeded") {
            if (isWalletPayment) {
              if (active) {
                setMessage(
                  "Your wallet top-up has been confirmed. Returning to Chowlin Credit...",
                );

                router.replace("/wallet");
              }
              return;
            }

            if (orderId) {
              const orderResult = await api.getOrderDetails(token, orderId);

              if (
                orderResult.success &&
                orderResult.data &&
                PAID_STATUSES.includes(orderResult.data.status)
              ) {
                if (active) {
                  router.replace({
                    pathname: "/order/[id]",
                    params: { id: orderId },
                  });
                }
                return;
              }

              if (active) {
                setMessage(
                  "Payment confirmed. Waiting for your order confirmation...",
                );
              }
            }
          }
        } catch {
          // Retry temporary network or backend errors.
        }
      }

      if (!active) return;

      if (orderId) {
        router.replace({
          pathname: "/payment/[id]",
          params: { id: orderId },
        });
        return;
      }

      if (isWalletPayment) {
        router.replace("/wallet");
        return;
      }

      setMessage(
        "We could not confirm the payment yet. Return to Chowlin and check your payment status.",
      );
      setFailed(true);
    };

    void confirmPayment();

    return () => {
      active = false;
    };
  }, [token, txRef, router]);

  return (
    <View style={styles.container}>
      {failed ? (
        <View style={styles.warningIcon}>
          <Text style={styles.warningText}>!</Text>
        </View>
      ) : (
        <ActivityIndicator size="large" color="#0C513F" />
      )}

      <Text style={styles.title}>
        {failed ? "Payment status" : "Verifying payment"}
      </Text>

      <Text style={styles.message}>{message}</Text>

      {failed ? (
        <Pressable
          style={styles.returnButton}
          onPress={() => router.replace("/wallet")}
        >
          <Text style={styles.returnButtonText}>Return to Wallet</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
  },
  warningIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFF4E5",
    alignItems: "center",
    justifyContent: "center",
  },
  warningText: {
    color: "#D97706",
    fontSize: 28,
    fontWeight: "800",
  },
  title: {
    fontSize: 21,
    fontWeight: "800",
    color: "#17211D",
    marginTop: 20,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    color: "#737C77",
    marginTop: 10,
    textAlign: "center",
  },
  returnButton: {
    marginTop: 24,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: "#0C513F",
    alignItems: "center",
    justifyContent: "center",
  },
  returnButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
