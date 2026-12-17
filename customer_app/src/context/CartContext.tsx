import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useRef, useState } from "react";

const CART_STORAGE_KEY = "@chowlin_cart_v1";
const MAX_ITEM_QUANTITY = 20;

export type CartItem = {
  id: string;
  name: string;
  vendorId: string;
  vendor: string;
  image: string;
  price: number;
  quantity: number;
};

type CartContextType = {
  cart: CartItem[];
  addItem: (
    item: Omit<CartItem, "quantity">,
    force?: boolean,
  ) => { ok: boolean; currentVendor?: string };
  updateQuantity: (id: string, delta: number) => void;
  clearCart: () => void;
  cartTotal: number;
  cartCount: number;
};

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const hydrated = useRef(false);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const raw = await AsyncStorage.getItem(CART_STORAGE_KEY);

        if (raw && active) {
          const parsed = JSON.parse(raw);

          if (Array.isArray(parsed)) {
            const valid = parsed.filter(
              (item): item is CartItem =>
                !!item &&
                typeof item.id === "string" &&
                typeof item.name === "string" &&
                typeof item.vendorId === "string" &&
                typeof item.vendor === "string" &&
                typeof item.image === "string" &&
                typeof item.price === "number" &&
                Number.isFinite(item.price) &&
                item.price >= 0 &&
                typeof item.quantity === "number" &&
                Number.isInteger(item.quantity) &&
                item.quantity > 0,
            );

            setCart(
              valid.map((item) => ({
                ...item,
                quantity: Math.min(item.quantity, MAX_ITEM_QUANTITY),
              })),
            );
          }
        }
      } catch {
        // Ignore unreadable stored carts.
      }

      hydrated.current = true;
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;

    AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)).catch(
      () => {},
    );
  }, [cart]);

  const addItem = (
    item: Omit<CartItem, "quantity">,
    force: boolean = false,
  ) => {
    if (!force && cart.length > 0 && cart[0].vendorId !== item.vendorId) {
      return { ok: false, currentVendor: cart[0].vendor };
    }

    setCart((prev) => {
      if (force) return [{ ...item, quantity: 1 }];
      const existing = prev.find((i) => i.id === item.id);
      if (existing) {
        return prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                quantity: Math.min(MAX_ITEM_QUANTITY, i.quantity + 1),
              }
            : i,
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });

    return { ok: true };
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.id === id) {
            return {
              ...item,
              quantity: Math.min(
                MAX_ITEM_QUANTITY,
                item.quantity + delta,
              ),
            };
          }
          return item;
        })
        .filter((item) => item.quantity > 0); // Removes item if quantity hits 0
    });
  };

  const clearCart = () => setCart([]);

  const cartTotal = cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{ cart, addItem, updateQuantity, clearCart, cartTotal, cartCount }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
