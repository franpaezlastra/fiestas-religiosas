import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { mediaService } from "../../services";
import { payloadDeError } from "../../services/errores";
import { condicionAdmin, registrarCacheAdmin } from "../stale";

export const fetchAdminMedia = createAsyncThunk(
  "media/fetchAdmin",
  async (_, { rejectWithValue }) => {
    try {
      return await mediaService.list();
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
  { condition: condicionAdmin((state) => state.media) },
);

export const uploadMedia = createAsyncThunk(
  "media/upload",
  async (arg, { rejectWithValue }) => {
    try {
      // Compat: FileList | File[] | { files, metadata }
      const files = arg?.files ?? arg;
      const metadata = arg?.metadata ?? {};
      return await mediaService.upload(files, metadata);
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

export const updateMedia = createAsyncThunk(
  "media/update",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await mediaService.update(id, body);
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

export const removeMedia = createAsyncThunk(
  "media/remove",
  async (id, { rejectWithValue }) => {
    try {
      await mediaService.remove(id);
      return id;
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

const mediaSlice = createSlice({
  name: "media",
  initialState: { items: [], status: "idle", error: null },
  reducers: {
    /**
     * Fotos recién subidas con AdminSubirImagenes (POST /admin/media devuelve la lista creada,
     * con la misma forma que el listado): se suman sin volver a pedir toda la biblioteca.
     */
    mediaSubidas(state, action) {
      const nuevas = (Array.isArray(action.payload) ? action.payload : [action.payload]).filter((m) => m?.id);
      const ids = new Set(nuevas.map((m) => m.id));
      state.items = [...nuevas, ...state.items.filter((m) => !ids.has(m.id))];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAdminMedia.fulfilled, (state, action) => {
        state.items = action.payload;
        state.status = "succeeded";
      })
      .addCase(uploadMedia.fulfilled, (state, action) => {
        const uploaded = Array.isArray(action.payload) ? action.payload : [action.payload];
        state.items = [...uploaded, ...state.items];
      })
      .addCase(updateMedia.fulfilled, (state, action) => {
        const updated = action.payload;
        if (!updated?.id) return;
        state.items = state.items.map((m) => (m.id === updated.id ? updated : m));
      })
      .addCase(removeMedia.fulfilled, (state, action) => {
        state.items = state.items.filter((m) => m.id !== action.payload);
      });
    registrarCacheAdmin(builder, fetchAdminMedia);
  },
});

export const { mediaSubidas } = mediaSlice.actions;
export default mediaSlice.reducer;
