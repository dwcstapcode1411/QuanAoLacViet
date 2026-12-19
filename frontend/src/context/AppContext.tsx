'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '@/lib/api';
import { AuthUser, CartRentalItem, CartSaleItem } from '@/types';

interface AppContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  saleCart: CartSaleItem[];
  rentalCart: CartRentalItem[];
  rentalStartDate: string;
  rentalEndDate: string;
  setRentalDates: (start: string, end: string) => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<AuthUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  addSaleItem: (item: CartSaleItem) => void;
  updateSaleQty: (variantId: number, qty: number) => void;
  removeSaleItem: (variantId: number) => void;
  clearSaleCart: () => void;
  addRentalItem: (item: CartRentalItem) => void;
  updateRentalQty: (variantId: number, qty: number) => void;
  removeRentalItem: (variantId: number) => void;
  clearRentalCart: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const todayDefault = new Date().toISOString().slice(0, 10);
  const twoDaysDefault = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [saleCart, setSaleCart] = useState<CartSaleItem[]>([]);
  const [rentalCart, setRentalCart] = useState<CartRentalItem[]>([]);
  const [rentalStartDate, setRentalStartDate] = useState(todayDefault);
  const [rentalEndDate, setRentalEndDate] = useState(twoDaysDefault);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setAuthLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    try {
      const savedSale = localStorage.getItem('lacviet_sale_cart');
      const savedRental = localStorage.getItem('lacviet_rental_cart');
      const savedDates = localStorage.getItem('lacviet_rental_dates');
      if (savedSale) setSaleCart(JSON.parse(savedSale));
      if (savedRental) setRentalCart(JSON.parse(savedRental));
      if (savedDates) {
        const parsed = JSON.parse(savedDates);
        if (parsed.start) setRentalStartDate(parsed.start);
        if (parsed.end) setRentalEndDate(parsed.end);
      }
    } catch {
      // ignore invalid storage
    }
  }, [refreshUser]);

  useEffect(() => {
    localStorage.setItem('lacviet_sale_cart', JSON.stringify(saleCart));
  }, [saleCart]);

  useEffect(() => {
    localStorage.setItem('lacviet_rental_cart', JSON.stringify(rentalCart));
  }, [rentalCart]);

  const setRentalDates = (start: string, end: string) => {
    setRentalStartDate(start);
    setRentalEndDate(end);
    localStorage.setItem('lacviet_rental_dates', JSON.stringify({ start, end }));
  };

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
  }) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  const addSaleItem = (item: CartSaleItem) => {
    setSaleCart((prev) => {
      const existing = prev.find((i) => i.variant_id === item.variant_id);
      if (existing) {
        return prev.map((i) =>
          i.variant_id === item.variant_id
            ? { ...i, quantity: Math.min(i.max_qty, i.quantity + item.quantity) }
            : i
        );
      }
      return [...prev, item];
    });
  };

  const updateSaleQty = (variantId: number, qty: number) => {
    if (qty <= 0) {
      setSaleCart((prev) => prev.filter((i) => i.variant_id !== variantId));
      return;
    }
    setSaleCart((prev) =>
      prev.map((i) =>
        i.variant_id === variantId ? { ...i, quantity: Math.min(i.max_qty, qty) } : i
      )
    );
  };

  const removeSaleItem = (variantId: number) => {
    setSaleCart((prev) => prev.filter((i) => i.variant_id !== variantId));
  };

  const clearSaleCart = () => setSaleCart([]);

  const addRentalItem = (item: CartRentalItem) => {
    setRentalCart((prev) => {
      const existing = prev.find((i) => i.variant_id === item.variant_id);
      if (existing) {
        return prev.map((i) =>
          i.variant_id === item.variant_id
            ? { ...i, quantity: Math.min(i.max_qty, i.quantity + item.quantity) }
            : i
        );
      }
      return [...prev, item];
    });
  };

  const updateRentalQty = (variantId: number, qty: number) => {
    if (qty <= 0) {
      setRentalCart((prev) => prev.filter((i) => i.variant_id !== variantId));
      return;
    }
    setRentalCart((prev) =>
      prev.map((i) =>
        i.variant_id === variantId ? { ...i, quantity: Math.min(i.max_qty, qty) } : i
      )
    );
  };

  const removeRentalItem = (variantId: number) => {
    setRentalCart((prev) => prev.filter((i) => i.variant_id !== variantId));
  };

  const clearRentalCart = () => setRentalCart([]);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        saleCart,
        rentalCart,
        rentalStartDate,
        rentalEndDate,
        setRentalDates,
        login,
        register,
        logout,
        refreshUser,
        addSaleItem,
        updateSaleQty,
        removeSaleItem,
        clearSaleCart,
        addRentalItem,
        updateRentalQty,
        removeRentalItem,
        clearRentalCart,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
