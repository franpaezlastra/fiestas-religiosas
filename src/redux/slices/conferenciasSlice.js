import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { adminConferenciasService, conferenciasService } from "../../services";
import { payloadDeError } from "../../services/errores";
import { condicionAdmin, registrarCacheAdmin, shouldFetchPublic } from "../stale";

/** Conferencias y recorridos: charlas, visitas, muestras, entrevistas… con fotos. */

const reject = payloadDeError;

export const fetchConferencias = createAsyncThunk(
  "conferencias/fetchPublic",
  async (_, { rejectWithValue }) => {
    try {
      const data = await conferenciasService.list();
      return Array.isArray(data) ? data : data?.items || [];
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { status, lastFetchedAt } = getState().conferencias;
      return shouldFetchPublic(status, lastFetchedAt);
    },
  },
);

export const fetchConferencia = createAsyncThunk("conferencias/fetchOne", async (slug, { rejectWithValue }) => {
  try {
    return await conferenciasService.get(slug);
  } catch (error) {
    return rejectWithValue(reject(error));
  }
});

export const fetchAdminConferencias = createAsyncThunk("conferencias/fetchAdmin", async (_, { rejectWithValue }) => {
  try {
    const data = await adminConferenciasService.list();
    return Array.isArray(data) ? data : data?.items || [];
  } catch (error) {
    return rejectWithValue(reject(error));
  }
}, {
  condition: condicionAdmin((state) => state.conferencias),
});

export const createConferencia = createAsyncThunk("conferencias/create", async (body, { rejectWithValue }) => {
  try {
    return await adminConferenciasService.create(body);
  } catch (error) {
    return rejectWithValue(reject(error));
  }
});

export const updateConferencia = createAsyncThunk("conferencias/update", async ({ id, body }, { rejectWithValue }) => {
  try {
    return await adminConferenciasService.update(id, body);
  } catch (error) {
    return rejectWithValue(reject(error));
  }
});

export const archiveConferencia = createAsyncThunk("conferencias/archive", async (id, { rejectWithValue }) => {
  try {
    await adminConferenciasService.archive(id);
    return id;
  } catch (error) {
    return rejectWithValue(reject(error));
  }
});

/** Lo que se edita en el admin se ve enseguida en el sitio. */
function invalidarPublico(state) {
  state.lastFetchedAt = null;
  state.bySlug = {};
}

const conferenciasSlice = createSlice({
  name: "conferencias",
  initialState: {
    publicItems: [],
    status: "idle",
    error: null,
    lastFetchedAt: null,
    bySlug: {},
    adminItems: [],
    adminStatus: "idle",
    adminError: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchConferencias.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchConferencias.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.publicItems = action.payload;
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchConferencias.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message || "No pudimos cargar las publicaciones.";
      })
      .addCase(fetchConferencia.pending, (state, action) => {
        const actual = state.bySlug[action.meta.arg];
        state.bySlug[action.meta.arg] = { item: actual?.item || null, status: "loading", error: null };
      })
      .addCase(fetchConferencia.fulfilled, (state, action) => {
        state.bySlug[action.meta.arg] = { item: action.payload, status: "succeeded", error: null };
      })
      .addCase(fetchConferencia.rejected, (state, action) => {
        state.bySlug[action.meta.arg] = { item: null, status: "failed", error: action.payload };
      })
      .addCase(fetchAdminConferencias.pending, (state) => {
        state.adminStatus = "loading";
        state.adminError = null;
      })
      .addCase(fetchAdminConferencias.fulfilled, (state, action) => {
        state.adminStatus = "succeeded";
        state.adminItems = action.payload;
      })
      .addCase(fetchAdminConferencias.rejected, (state, action) => {
        state.adminStatus = "failed";
        state.adminError = action.payload?.message || "No pudimos cargar las publicaciones.";
      })
      .addCase(createConferencia.fulfilled, (state, action) => {
        state.adminItems.unshift(action.payload);
        invalidarPublico(state);
      })
      .addCase(updateConferencia.fulfilled, (state, action) => {
        state.adminItems = state.adminItems.map((n) => (n.id === action.payload.id ? action.payload : n));
        invalidarPublico(state);
      })
      .addCase(archiveConferencia.fulfilled, (state, action) => {
        state.adminItems = state.adminItems.filter((n) => n.id !== action.payload);
        invalidarPublico(state);
      });
    registrarCacheAdmin(builder, fetchAdminConferencias);
  },
});

export default conferenciasSlice.reducer;
