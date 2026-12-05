import * as Crypto from "expo-crypto";

export const API_BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL || "";

// ─── SHARED TYPES ────────────────────────────────────────────────

export type ApiSuccess<T> = {
  success: true;
  data: T;
  message?: string;
};

export type ApiFailure = {
  success: false;
  message: string;
};

export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export type UserRole = "customer" | "vendor" | "admin" | "rider";

export type UserProfile = {
  id: string;
  email: string;
  name: string;
  username?: string;
  role: UserRole;
  avatar?: string;
  lastZone?: string;
};

export type Ad = {
  id: string;
  title: string;
  subtitle?: string;
  image_url: string;
  type: "vendor" | "chowlin" | "news";
  vendor_id?: string;
};

export type Vendor = {
  _id: string;
  name: string;
  image: string;
  zone: string;
  zoneId?: string;
  rating: number;
  time: string;
  isOpen: boolean;
  isPopular?: boolean;
  isVerified?: boolean;
  tags?: string[];
  description?: string;
  businessName?: string;
};

export type Zone = {
  id: string;
  name: string;
  entry_mode: string;
};

export type MenuItem = {
  _id: string;
  vendorId: string;
  vendorName?: string;
  name: string;
  description: string;
  price: number;
  image: string;
  isPopular?: boolean;
};

export type DropoffPoint = {
  id: string;
  name: string;
  zone_id: string;
  zone_name: string;
  directions: string | null;
};

export type Order = {
  id: string;
  order_code?: string;
  status: string;
  total_kobo: number;
  created_at: string;
  delivered_at?: string | null;
  cancelled_at?: string | null;
  vendors: { name: string; image: string } | null;
};

export type OrderDetail = Order & {
  customer_id?: string;
  vendor_id?: string;
  delivery_address: string;
  delivery_note: string | null;
  customer_phone?: string;
  drop_off_name: string;
  delivery_zone_id?: string;
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  vendor_deadline_at?: string | null;
  paid_at?: string | null;
  accepted_at?: string | null;
  ready_at?: string | null;
  picked_up_at?: string | null;
  delivery_code?: string | null;
  order_items: {
    id: string;
    order_id?: string;
    menu_item_id?: string;
    name: string;
    quantity: number;
    unit_price_kobo: number;
    line_total_kobo?: number;
  }[];
};

export type DeliveryQuote = {
  fee_kobo: number;
  service_fee_kobo: number;
};

export type CheckoutResult = {
  order_id: string;
  status?: string;
  subtotal_kobo?: number;
  delivery_fee_kobo?: number;
  service_fee_kobo?: number;
  total_kobo?: number;
  data?: {
    order_id?: string;
  };
  [key: string]: unknown;
};

// ─── PAYMENT TYPES ──────────────────────────────────────────────

// Chowlin now opens one Flutterwave hosted checkout.
// Flutterwave displays the enabled payment methods on its own page.

export type PaymentMethod =
  | "card"
  | "bank_transfer"
  | "ussd"
  | "internetbanking"
  | "opay";

export type PaymentInitialization = {
  method: "hosted_checkout";
  checkoutUrl: string;
  reference: string;
};

export type PaymentAttemptMethod = PaymentMethod | "hosted_checkout";

export type CurrentPaymentResponse =
  | {
      status: "not_found";
      payment: null;
    }
  | {
      status: "initialized" | "unresolved";
      reference: string;
      method: PaymentAttemptMethod;
      message: string;
    }
  | {
      status: "pending";
      payment: PaymentInitialization;
    };

export type PaymentStatusResponse =
  | {
      status: "not_found";
      reference: string;
    }
  | {
      status: "initialized" | "pending" | "succeeded" | "failed" | "unresolved";
      reference: string;
      orderId: string | null;
      amountKobo: number;
      method: PaymentAttemptMethod | null;
      createdAt: string;
      updatedAt: string;
    };

export type Wallet = {
  balance_kobo: number;
};

export type WalletTransaction = {
  id: string;
  amount_kobo: number;
  type: string;
  note: string;
  created_at: string;
};

export type RegisterPayload = {
  full_name: string;
  email: string;
  password: string;
  phone?: string;
  username?: string;
};

export type LoginPayload = {
  email: string;
  password: string;
};

// ─── RESPONSE HELPERS ───────────────────────────────────────────

async function readResponse(response: Response): Promise<any> {
  const text = await response.text();

  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return {
      message: text || "Invalid server response.",
    };
  }
}

function getErrorMessage(data: any, fallback: string): string {
  if (typeof data?.message === "string") {
    return data.message;
  }

  if (Array.isArray(data?.message)) {
    return data.message.join(", ");
  }

  if (typeof data?.error === "string") {
    return data.error;
  }

  return fallback;
}

function unwrapData(data: any): any {
  return data?.data ?? data;
}

function profileToUser(profile: any): UserProfile {
  return {
    id: profile.id,
    email: profile.email ?? "",
    name: profile.full_name || "Customer",
    username: profile.username ?? undefined,
    role: (profile.role ?? "customer") as UserRole,
    avatar: profile.avatar_url ?? undefined,
    lastZone: profile.default_zone_id ?? undefined,
  };
}

function isPaymentInitialization(
  payment: any,
): payment is PaymentInitialization {
  return (
    payment?.method === "hosted_checkout" &&
    typeof payment.checkoutUrl === "string" &&
    payment.checkoutUrl.startsWith("https://") &&
    typeof payment.reference === "string" &&
    payment.reference.length > 0
  );
}

function isPaymentAttemptMethod(value: any): value is PaymentAttemptMethod {
  return (
    value === "hosted_checkout" ||
    value === "card" ||
    value === "bank_transfer" ||
    value === "ussd" ||
    value === "internetbanking" ||
    value === "opay"
  );
}

function isPaymentStatusResponse(value: any): value is PaymentStatusResponse {
  if (
    !value ||
    typeof value.status !== "string" ||
    typeof value.reference !== "string"
  ) {
    return false;
  }

  if (value.status === "not_found") {
    return true;
  }

  const validStatuses = [
    "initialized",
    "pending",
    "succeeded",
    "failed",
    "unresolved",
  ];

  return (
    validStatuses.includes(value.status) &&
    (value.orderId === null || typeof value.orderId === "string") &&
    typeof value.amountKobo === "number" &&
    (value.method === null || isPaymentAttemptMethod(value.method)) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

async function fetchMyProfile(
  token: string,
): Promise<ApiResult<{ user: UserProfile }>> {
  try {
    const response = await fetch(`${API_BASE_URL}/me`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const result = await readResponse(response);

    if (!response.ok) {
      return {
        success: false,
        message: getErrorMessage(result, "Could not load your profile."),
      };
    }

    const profile = result?.data;

    if (!profile?.id) {
      return {
        success: false,
        message: "The server returned an invalid profile.",
      };
    }

    return {
      success: true,
      data: {
        user: profileToUser(profile),
      },
    };
  } catch {
    return {
      success: false,
      message: "Network error while loading profile.",
    };
  }
}

// ─── API ────────────────────────────────────────────────────────

export const api = {
  // ─── AUTH & PROFILE ───────────────────────────────────────────

  getMyProfile: async (
    token: string,
  ): Promise<ApiResult<{ user: UserProfile }>> => {
    return fetchMyProfile(token);
  },

  updateProfile: async (
    payload: {
      full_name?: string;
      phone?: string;
      default_zone_id?: string;
    },
    token: string,
  ): Promise<ApiResult<{ user: UserProfile }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/me`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Failed to update your profile."),
        };
      }

      return fetchMyProfile(token);
    } catch {
      return {
        success: false,
        message: "Network error while updating profile.",
      };
    }
  },

  register: async (
    payload: RegisterPayload,
  ): Promise<ApiResult<{ user?: UserProfile; [key: string]: unknown }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Registration failed."),
        };
      }

      return {
        success: true,
        data: unwrapData(result),
        message: result?.message,
      };
    } catch {
      return {
        success: false,
        message: "Network error during registration.",
      };
    }
  },

  login: async (
    payload: LoginPayload,
  ): Promise<ApiResult<{ user?: UserProfile; [key: string]: unknown }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Login failed."),
        };
      }

      return {
        success: true,
        data: unwrapData(result),
        message: result?.message,
      };
    } catch {
      return {
        success: false,
        message: "Network error during login.",
      };
    }
  },

  // ─── DISCOVERY ────────────────────────────────────────────────

  getZones: async (): Promise<ApiResult<{ zones: Zone[] }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/delivery-zones`);

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load delivery zones."),
        };
      }

      return {
        success: true,
        data: {
          zones: result?.data?.zones ?? [],
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading delivery zones.",
      };
    }
  },

  getVendors: async (): Promise<ApiResult<{ vendors: Vendor[] }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/vendors`);
      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load vendors."),
        };
      }

      return {
        success: true,
        data: {
          vendors: result?.data?.vendors ?? [],
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading vendors.",
      };
    }
  },

  getAds: async (): Promise<ApiResult<{ ads: Ad[] }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/ads`);
      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load ads."),
        };
      }

      return {
        success: true,
        data: {
          ads: result?.data?.ads ?? [],
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading ads.",
      };
    }
  },

  getVendorMenu: async (
    vendorId: string,
  ): Promise<ApiResult<{ items: MenuItem[] }>> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/vendors/${encodeURIComponent(vendorId)}/menu`,
      );

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(
            result,
            "Could not load this vendor's menu.",
          ),
        };
      }

      return {
        success: true,
        data: {
          items: result?.data?.items ?? [],
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading menu.",
      };
    }
  },

  getAllMenuItems: async (): Promise<ApiResult<{ items: MenuItem[] }>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/menus`);
      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load menu items."),
        };
      }

      return {
        success: true,
        data: {
          items: result?.data?.items ?? [],
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading menu items.",
      };
    }
  },

  getDropoffPoints: async (): Promise<
    ApiResult<{ dropoffPoints: DropoffPoint[] }>
  > => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/drop-off-points`);

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load drop-off points."),
        };
      }

      return {
        success: true,
        data: {
          dropoffPoints: result?.data?.dropOffPoints ?? [],
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading drop-off points.",
      };
    }
  },

  // ─── CHECKOUT & ORDERS ────────────────────────────────────────

  getQuote: async (
    token: string,
    vendorId: string,
    dropOffPointId: string,
  ): Promise<ApiResult<DeliveryQuote>> => {
    try {
      const params = new URLSearchParams({
        vendorId,
        dropOffPointId,
      });

      const response = await fetch(
        `${API_BASE_URL}/orders/quote?${params.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(
            result,
            "Delivery is not available for this location.",
          ),
        };
      }

      return {
        success: true,
        data: unwrapData(result) as DeliveryQuote,
      };
    } catch {
      return {
        success: false,
        message: "Network error while calculating delivery.",
      };
    }
  },

  checkout: async (
    token: string,
    payload: {
      vendorId: string;
      items: {
        menuItemId: string;
        quantity: number;
      }[];
      dropOffPointId: string;
      deliveryAddress: string;
      phone: string;
      deliveryNote?: string;
    },
    idempotencyKey: string,
  ): Promise<ApiResult<CheckoutResult>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/orders/checkout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Checkout failed."),
        };
      }

      const checkout = unwrapData(result);
      const orderId = checkout?.order_id ?? checkout?.data?.order_id;

      if (!orderId) {
        return {
          success: false,
          message:
            "The server did not return an order ID. Please check your orders before trying again.",
        };
      }

      return {
        success: true,
        data: {
          ...checkout,
          order_id: orderId,
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error during checkout.",
      };
    }
  },

  getMyOrders: async (token: string): Promise<ApiResult<Order[]>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/orders/my-orders`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load your orders."),
        };
      }

      return {
        success: true,
        data: Array.isArray(result) ? result : [],
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading orders.",
      };
    }
  },

  getOrderDetails: async (
    token: string,
    orderId: string,
  ): Promise<ApiResult<OrderDetail>> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/orders/${encodeURIComponent(orderId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load order details."),
        };
      }

      return {
        success: true,
        data: result as OrderDetail,
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading order details.",
      };
    }
  },

  payWithCredit: async (
    token: string,
    orderId: string,
  ): Promise<ApiResult<unknown>> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/pay-with-credit`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(
            result,
            "Payment from Chowlin Credit failed.",
          ),
        };
      }

      return {
        success: true,
        data: unwrapData(result),
        message: result?.message,
      };
    } catch {
      return {
        success: false,
        message: "Network error while paying with Chowlin Credit.",
      };
    }
  },

  // ─── FLUTTERWAVE HOSTED CHECKOUT ───────────────────────────────

  initializePayment: async (
    token: string,
    provider: "flutterwave",
    amountKobo: number,
    idempotencyKey: string,
    orderId?: string,
  ): Promise<ApiResult<PaymentInitialization>> => {
    try {
      if (!Number.isInteger(amountKobo) || amountKobo < 100) {
        return {
          success: false,
          message: "The payment amount is invalid.",
        };
      }

      if (!idempotencyKey) {
        return {
          success: false,
          message: "A payment request ID is missing. Please try again.",
        };
      }

      const response = await fetch(`${API_BASE_URL}/payments/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          provider,
          method: "hosted_checkout",
          amountKobo,
          idempotencyKey,
          ...(orderId ? { orderId } : {}),
        }),
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Payment initialization failed."),
        };
      }

      const payment = unwrapData(result);

      if (!isPaymentInitialization(payment)) {
        return {
          success: false,
          message:
            "Flutterwave did not return a valid hosted checkout session.",
        };
      }

      return {
        success: true,
        data: payment,
      };
    } catch {
      return {
        success: false,
        message: "Network error while initializing payment.",
      };
    }
  },

  // ─── PAYMENT RECOVERY ─────────────────────────────────────────

  getCurrentPayment: async (
    token: string,
    orderId?: string,
  ): Promise<ApiResult<CurrentPaymentResponse>> => {
    try {
      const params = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";

      const response = await fetch(
        `${API_BASE_URL}/payments/current${params}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(
            result,
            "Could not retrieve your current payment.",
          ),
        };
      }

      const paymentResult = unwrapData(result);

      if (
        !paymentResult ||
        !["not_found", "initialized", "unresolved", "pending"].includes(
          paymentResult.status,
        )
      ) {
        return {
          success: false,
          message: "The server returned an invalid payment recovery response.",
        };
      }

      if (
        paymentResult.status === "pending" &&
        !isPaymentInitialization(paymentResult.payment)
      ) {
        return {
          success: false,
          message: "The saved Flutterwave checkout session is incomplete.",
        };
      }

      if (
        (paymentResult.status === "initialized" ||
          paymentResult.status === "unresolved") &&
        (!isPaymentAttemptMethod(paymentResult.method) ||
          typeof paymentResult.reference !== "string")
      ) {
        return {
          success: false,
          message: "The saved payment attempt is incomplete.",
        };
      }

      return {
        success: true,
        data: paymentResult as CurrentPaymentResponse,
      };
    } catch {
      return {
        success: false,
        message: "Network error while recovering your payment.",
      };
    }
  },

  // ─── PAYMENT STATUS ───────────────────────────────────────────

  getPaymentStatus: async (
    token: string,
    reference: string,
  ): Promise<ApiResult<PaymentStatusResponse>> => {
    try {
      const params = new URLSearchParams({
        reference,
      });

      const response = await fetch(
        `${API_BASE_URL}/payments/status?${params.toString()}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(
            result,
            "Could not retrieve payment status.",
          ),
        };
      }

      const paymentStatus = unwrapData(result);

      if (!isPaymentStatusResponse(paymentStatus)) {
        return {
          success: false,
          message: "The server returned an invalid payment status response.",
        };
      }

      return {
        success: true,
        data: paymentStatus,
      };
    } catch {
      return {
        success: false,
        message: "Network error while checking payment status.",
      };
    }
  },

  // ─── WALLET & TRANSFERS ────────────────────────────────────────

  getWallet: async (token: string): Promise<ApiResult<Wallet>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/wallet`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Could not load your wallet."),
        };
      }

      return {
        success: true,
        data: result?.data as Wallet,
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading your wallet.",
      };
    }
  },

  getWalletTransactions: async (
    token: string,
  ): Promise<ApiResult<WalletTransaction[]>> => {
    try {
      const response = await fetch(`${API_BASE_URL}/wallet/transactions`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(
            result,
            "Could not load wallet transactions.",
          ),
        };
      }

      return {
        success: true,
        data: result?.data?.transactions ?? [],
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading transactions.",
      };
    }
  },

  transferMoney: async (
    token: string,
    username: string,
    amountNaira: number,
  ): Promise<ApiResult<{ message: string }>> => {
    try {
      if (!Number.isFinite(amountNaira) || amountNaira <= 0) {
        return {
          success: false,
          message: "Enter a valid transfer amount.",
        };
      }

      const amountKobo = Math.round(amountNaira * 100);
      const idempotencyKey = Crypto.randomUUID();

      const response = await fetch(`${API_BASE_URL}/wallet/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          amountKobo,
          idempotencyKey,
        }),
      });

      const result = await readResponse(response);

      if (!response.ok) {
        return {
          success: false,
          message: getErrorMessage(result, "Transfer failed."),
        };
      }

      const message = result?.message ?? "Transfer successful.";

      return {
        success: true,
        message,
        data: {
          message,
        },
      };
    } catch {
      return {
        success: false,
        message: "Network error while transferring money.",
      };
    }
  },
};
