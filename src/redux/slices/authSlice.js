import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { authService } from "../../services";

export const login = createAsyncThunk("auth/login", async ({ email, password }, { rejectWithValue }) => {
  try {
    return await authService.login(email, password);
  } catch (error) {
    return rejectWithValue({ message: error.message, code: error.code, status: error.status });
  }
});

/** Se pide una sola vez por carga: si ya se comprobó o hay un pedido en curso, no se repite. */
export const fetchMe = createAsyncThunk(
  "auth/me",
  async (_, { rejectWithValue }) => {
    try {
      return await authService.me();
    } catch (error) {
      return rejectWithValue({ message: error.message, code: error.code, status: error.status });
    }
  },
  {
    condition: (_arg, { getState }) => {
      const { checked, comprobando } = getState().auth;
      return !checked && !comprobando;
    },
  },
);

export const logout = createAsyncThunk("auth/logout", async (_, { rejectWithValue }) => {
  try {
    await authService.logout();
    return null;
  } catch (error) {
    return rejectWithValue({ message: error.message, code: error.code, status: error.status });
  }
});

const authSlice = createSlice({
  name: "auth",
  initialState: {
    admin: null,
    status: "idle",
    error: null,
    /* code y status del último error de login, para mostrar un mensaje claro */
    errorInfo: null,
    checked: false,
    /* hay un /auth/me en curso: evita pedirlo dos veces */
    comprobando: false,
    /* true después de un 401 en el panel: /ingresar muestra "Tu sesión venció" */
    vencida: false,
  },
  reducers: {
    /** El backend respondió 401 en una ruta /admin: la sesión ya no vale. */
    sesionAdminVencida(state) {
      state.admin = null;
      state.checked = true;
      state.status = "idle";
      state.vencida = true;
    },
    clearAuthError(state) {
      state.error = null;
      state.errorInfo = null;
    },
    /**
     * Sesión de admin que viene del ingreso único: una cuenta con role "ADMIN".
     * Hoy pasa en la simulación; con el backend de roles, /auth/me ya lo va a devolver así.
     */
    setAdminDesdeUsuario(state, action) {
      const u = action.payload;
      state.admin = u ? { id: u.id, email: u.email, name: u.displayName, role: u.role, via: "usuario" } : null;
      state.checked = true;
      if (u) state.vencida = false;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(login.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(login.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.vencida = false;
        state.admin = action.payload?.admin ?? action.payload;
        state.checked = true;
      })
      .addCase(login.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message || "No se pudo iniciar sesión";
        state.errorInfo = action.payload || null;
        state.admin = null;
        state.checked = true;
      })
      .addCase(fetchMe.pending, (state) => {
        state.comprobando = true;
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.comprobando = false;
        state.admin = action.payload;
        state.checked = true;
        state.status = "succeeded";
      })
      .addCase(fetchMe.rejected, (state) => {
        state.comprobando = false;
        state.admin = null;
        state.checked = true;
        state.status = "idle";
      })
      .addCase(logout.fulfilled, (state) => {
        state.admin = null;
        state.status = "idle";
        state.checked = true;
      })
      /* Si no había sesión del panel en el servidor (entró con su cuenta de usuario), igual se cierra. */
      .addCase(logout.rejected, (state) => {
        state.admin = null;
        state.status = "idle";
        state.checked = true;
      });
  },
});

export const { clearAuthError, setAdminDesdeUsuario, sesionAdminVencida } = authSlice.actions;
export default authSlice.reducer;
