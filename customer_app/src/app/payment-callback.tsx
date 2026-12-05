import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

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
    status?: string;
    tx_ref?: string;
    transaction_id?: string;
  }>();

  const txRef = Array.isArray(params.tx_ref) ? params.tx_ref[0] : params.tx_ref;

  const { token } = useAuth();
  const router = useRouter();

  const [message, setMessage] = useState("Confirming your payment securely...");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    const confirmPayment = async () => {
      if (!token || !txRef) {
        setMessage("Payment reference is missing.");
        setFailed(true);
        return;
      }

      let orderId: string | null = null;

      for (let attempt = 0; attempt < 15; attempt += 1) {
        if (!active) return;

        if (attempt > 0) {
          await wait(2000);
        }

        try {
          const paymentResult = await api.getPaymentStatus(token, txRef);

          if (!paymentResult.success || !paymentResult.data) {
            continue;
          }

          const payment = paymentResult.data;

          if (payment.status === "not_found") {
            continue;
          }

          orderId = payment.orderId;

          if (payment.status === "failed") {
            if (active) {
              setMessage(
                "The payment was not confirmed. Please return to the payment screen and check its status.",
              );
              setFailed(true);
            }
            return;
          }

          if (payment.status === "succeeded" && payment.orderId) {
            const orderResult = await api.getOrderDetails(
              token,
              payment.orderId,
            );

            if (
              orderResult.success &&
              orderResult.data &&
              PAID_STATUSES.includes(orderResult.data.status)
            ) {
              if (active) {
                router.replace({
                  pathname: "/order/[id]",
                  params: { id: payment.orderId },
                });
              }
              return;
            }

            if (active) {
              setMessage(
                "Payment received. Waiting for your order confirmation...",
              );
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

      setMessage(
        "We could not confirm the payment yet. Please return to Chowlin and check your payment status.",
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
});
