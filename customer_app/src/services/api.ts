export const API_BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL || "";

// Generates a UUID for idempotency
const generateUUID = () => {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0,
      v = c == "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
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
  rating: number;
  time: string;
  isOpen: boolean;
  isPopular?: boolean;
  isVerified?: boolean;
  tags?: string[];
  description?: string;
  businessName?: string;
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
  order_code: string;
  status: string;
  total_kobo: number;
  created_at: string;
  vendors: { name: string; image: string } | null;
};

export type OrderDetail = Order & {
  delivery_address: string;
  delivery_note: string | null;
  drop_off_name: string;
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  order_items: {
    id: string;
    name: string;
    quantity: number;
    unit_price_kobo: number;
  }[];
};

export type WalletTransaction = {
  id: string;
  amount_kobo: number;
  type: string;
  note: string;
  created_at: string;
};

export const api = {
  // ─── AUTH & PROFILE ─────────────────────────────────────────────
  getMyProfile: async (token: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) return { success: false, message: data.message };

      const p = data.data;
      return {
        success: true,
        data: {
          user: {
            id: p.id,
            email: p.email,
            name: p.full_name || "Customer",
            username: p.username,
            role: p.role,
            avatar: p.avatar_url,
            lastZone: p.default_zone_id,
          },
        },
      };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  updateProfile: async (
    payload: { full_name?: string; phone?: string; default_zone_id?: string },
    token: string,
  ) => {
    try {
      const response = await fetch(`${API_BASE_URL}/me`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Failed to update");
      return { success: true };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  // ─── DISCOVERY ──────────────────────────────────────────────────
  getVendors: async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/vendors`);
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return { success: true, data: { vendors: data.data.vendors } };
    } catch (error) {
      return { success: false, data: { vendors: [] } };
    }
  },

  getAds: async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/ads`);
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return { success: true, data: { ads: data.data.ads } };
    } catch (error) {
      return { success: false, data: { ads: [] } };
    }
  },

  getVendorMenu: async (vendorId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/vendors/${vendorId}/menu`);
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return { success: true, data: { items: data.data.items } };
    } catch (error) {
      return { success: false, data: { items: [] } };
    }
  },

  getAllMenuItems: async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/menus`);
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return { success: true, data: { items: data.data.items as MenuItem[] } };
    } catch (error) {
      return { success: false, data: { items: [] } };
    }
  },

  getDropoffPoints: async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/drop-off-points`);
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return {
        success: true,
        data: { dropoffPoints: data.data.dropOffPoints as DropoffPoint[] },
      };
    } catch (error) {
      return { success: false, data: { dropoffPoints: [] } };
    }
  },

  // ─── CHECKOUT & ORDERS ──────────────────────────────────────────
  // Asks the backend for the delivery fee. The fee is calculated by the database.
  getQuote: async (token: string, vendorId: string, dropOffPointId: string) => {
    try {
      const params = new URLSearchParams({ vendorId, dropOffPointId });
      const response = await fetch(`${API_BASE_URL}/orders/quote?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        return {
          success: false,
          message: data.message || "Delivery not available",
        };
      }
      return {
        success: true,
        data: data as { fee_kobo: number; service_fee_kobo: number },
      };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  checkout: async (
    token: string,
    payload: {
      vendorId: string;
      items: { menuItemId: string; quantity: number }[];
      dropOffPointId: string;
      deliveryAddress: string;
      phone: string;
      deliveryNote?: string;
    },
    idempotencyKey: string,
  ) => {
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
      const data = await response.json();
      if (!response.ok)
        return { success: false, message: data.message || "Checkout failed" };
      return { success: true, data };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  getMyOrders: async (token: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/orders/my-orders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return { success: true, data: data as Order[] };
    } catch (error) {
      return { success: false, data: [] as Order[] };
    }
  },

  getOrderDetails: async (token: string, orderId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      return { success: true, data: data as OrderDetail };
    } catch (error) {
      return { success: false, data: null };
    }
  },

  payWithCredit: async (token: string, orderId: string) => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/orders/${orderId}/pay-with-credit`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await response.json();
      if (!response.ok)
        return { success: false, message: data.message || "Payment failed" };
      return { success: true, data };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  initializePayment: async (
    token: string,
    provider: string,
    amountKobo: number,
    orderId?: string,
  ) => {
    try {
      const response = await fetch(`${API_BASE_URL}/payments/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ provider, amountKobo, orderId }),
      });
      const data = await response.json();
      if (!response.ok)
        return { success: false, message: data.message || "Init failed" };
      return { success: true, data };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  // ─── WALLET & TRANSFERS ─────────────────────────────────────────
  getWallet: async (token: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/wallet`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) return { success: false, message: data.message };
      return { success: true, data: data.data };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },

  getWalletTransactions: async (token: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/wallet/transactions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) return { success: false, message: data.message };
      return {
        success: true,
        data: data.data.transactions as WalletTransaction[],
      };
    } catch (error) {
      return { success: false, message: "Network error.", data: [] };
    }
  },

  transferMoney: async (
    token: string,
    username: string,
    amountNaira: number,
  ) => {
    try {
      const amountKobo = Math.round(amountNaira * 100);
      const idempotencyKey = generateUUID();

      const response = await fetch(`${API_BASE_URL}/wallet/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ username, amountKobo, idempotencyKey }),
      });
      const data = await response.json();
      if (!response.ok)
        return { success: false, message: data.message || "Transfer failed" };
      return { success: true, message: data.message };
    } catch (error) {
      return { success: false, message: "Network error." };
    }
  },
};
