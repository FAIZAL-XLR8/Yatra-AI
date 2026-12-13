import { create } from "zustand";
import { api } from "../lib/api";

export const useAuthStore = create((set) => ({
  user: null,
  loading: true, // true on initial mount while verifying session cookie
  error: null,

  fetchMe: async () => {
    try {
      set({ loading: true, error: null });
      const user = await api.getMe();
      set({ user, loading: false });
    } catch {
      set({ user: null, loading: false });
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const user = await api.login(email, password);
      set({ user, loading: false });
      return { success: true };
    } catch (err) {
      set({ error: err.message, loading: false });
      return { success: false, error: err.message };
    }
  },

  register: async (name, email, password, preferences = {}) => {
    set({ loading: true, error: null });
    try {
      const user = await api.register(name, email, password, preferences);
      set({ user, loading: false });
      return { success: true };
    } catch (err) {
      set({ error: err.message, loading: false });
      return { success: false, error: err.message };
    }
  },

  logout: async () => {
    try {
      await api.logout();
    } finally {
      set({ user: null, error: null });
    }
  },

  clearError: () => set({ error: null }),
}));
