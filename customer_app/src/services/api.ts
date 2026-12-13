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

export type PaymentProvider = "flutterwave" | "bash";

export type PaymentMethod = "hosted_checkout";

export type PaymentAttemptMethod =
  | PaymentMethod
  | "card"
  | "bank_transfer"
  | "ussd"
  | "internetbanking"
  | "opay";

export type PaymentInitialization = {
  method: "hosted_checkout";
  checkoutUrl: string;
  reference: string;
  provider: PaymentProvider;
};

export type CurrentPaymentResponse =
  | {
      status: "not_found";
      payment: null;
    }
  | {
      status: "initialized" | "unresolved";
      reference: string;
      method: PaymentAttemptMethod;
      provider: PaymentProvider;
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
      provider: PaymentProvider;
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

function isPaymentProvider(value: any): value is PaymentProvider {
  return value === "flutterwave" || value === "bash";
}

function isPaymentInitialization(
  payment: any,
): payment is PaymentInitialization {
  return (
    !!payment &&
    payment.method === "hosted_checkout" &&
    typeof payment.checkoutUrl === "string" &&
    /^https:\/\//i.test(payment.checkoutUrl) &&
    typeof payment.reference === "string" &&
    payment.reference.trim().length > 0 &&
    isPaymentProvider(payment.provider)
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
    typeof value.reference !== "string" ||
    value.reference.trim().length === 0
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
    Number.isSafeInteger(value.amountKobo) &&
    value.amountKobo >= 0 &&
    (value.method === null || isPaymentAttemptMethod(value.method)) &&
    isPaymentProvider(value.provider) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isUuidV4(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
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

      const orders = unwrapData(result);

      return {
        success: true,
        data: Array.isArray(orders)
          ? orders
          : Array.isArray(orders?.orders)
            ? orders.orders
            : [],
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
        data: unwrapData(result) as OrderDetail,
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

  // ─── HOSTED CHECKOUT: FLUTTERWAVE + BACHS ──────────────────────

  initializePayment: async (
    token: string,
    provider: PaymentProvider,
    amountKobo: number,
    idempotencyKey: string,
    orderId?: string,
  ): Promise<ApiResult<PaymentInitialization>> => {
    try {
      if (!isPaymentProvider(provider)) {
        return {
          success: false,
          message: "The selected payment provider is invalid.",
        };
      }

      if (!Number.isSafeInteger(amountKobo) || amountKobo < 100) {
        return {
          success: false,
          message: "The payment amount is invalid.",
        };
      }

      if (!isUuidV4(idempotencyKey)) {
        return {
          success: false,
          message: "A valid payment request ID is missing. Please try again.",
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

      const rawPayment = unwrapData(result);

      const payment = {
        ...rawPayment,
        provider: rawPayment?.provider ?? provider,
      };

      if (!isPaymentInitialization(payment) || payment.provider !== provider) {
        return {
          success: false,
          message: `${provider === "bash" ? "Bachs" : "Flutterwave"} returned an invalid or mismatched hosted checkout session.`,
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

      if (!paymentResult || typeof paymentResult.status !== "string") {
        return {
          success: false,
          message: "The server returned an invalid payment recovery response.",
        };
      }

      if (paymentResult.status === "not_found") {
        if (paymentResult.payment !== null) {
          return {
            success: false,
            message:
              "The server returned an invalid payment recovery response.",
          };
        }

        return {
          success: true,
          data: {
            status: "not_found",
            payment: null,
          },
        };
      }

      if (paymentResult.status === "pending") {
        if (!isPaymentInitialization(paymentResult.payment)) {
          return {
            success: false,
            message: "The saved hosted checkout session is incomplete.",
          };
        }

        return {
          success: true,
          data: {
            status: "pending",
            payment: paymentResult.payment,
          },
        };
      }

      if (
        paymentResult.status === "initialized" ||
        paymentResult.status === "unresolved"
      ) {
        if (
          !isPaymentAttemptMethod(paymentResult.method) ||
          typeof paymentResult.reference !== "string" ||
          paymentResult.reference.trim().length === 0 ||
          !isPaymentProvider(paymentResult.provider) ||
          typeof paymentResult.message !== "string"
        ) {
          return {
            success: false,
            message: "The saved payment attempt is incomplete.",
          };
        }

        return {
          success: true,
          data: {
            status: paymentResult.status,
            reference: paymentResult.reference,
            method: paymentResult.method,
            provider: paymentResult.provider,
            message: paymentResult.message,
          },
        };
      }

      return {
        success: false,
        message: "The server returned an unknown payment recovery status.",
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
      if (!reference.trim()) {
        return {
          success: false,
          message: "A payment reference is required.",
        };
      }

      const params = new URLSearchParams({
        reference: reference.trim(),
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
        data: unwrapData(result) as Wallet,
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

      const transactions = unwrapData(result);

      return {
        success: true,
        data: Array.isArray(transactions)
          ? transactions
          : (transactions?.transactions ?? []),
      };
    } catch {
      return {
        success: false,
        message: "Network error while loading transactions.",
      };
    }
  },

  // The idempotency key is supplied by the caller. The caller must create
  // it once per transfer and reuse the same key on every retry of that
  // transfer, so the server can recognise a repeat and never send twice.
  transferMoney: async (
    token: string,
    username: string,
    amountNaira: number,
    idempotencyKey: string,
  ): Promise<ApiResult<{ message: string }>> => {
    try {
      if (!Number.isFinite(amountNaira) || amountNaira <= 0) {
        return {
          success: false,
          message: "Enter a valid transfer amount.",
        };
      }

      if (!isUuidV4(idempotencyKey)) {
        return {
          success: false,
          message: "A valid transfer request ID is missing. Please try again.",
        };
      }

      const amountKobo = Math.round(amountNaira * 100);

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
