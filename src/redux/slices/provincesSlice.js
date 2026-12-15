import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { provincesService } from "../../services";
import { payloadDeError } from "../../services/errores";
import { shouldFetchPublic } from "../stale";

/** Provincias: casi nunca cambian. No se piden si ya están (o se están pidiendo). */
export const fetchProvinces = createAsyncThunk(
  "provinces/fetch",
  async (_, { rejectWithValue }) => {
    try {
      return await provincesService.list();
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { status, lastFetchedAt } = getState().provinces;
      return shouldFetchPublic(status, lastFetchedAt);
    },
  },
);

const provincesSlice = createSlice({
  name: "provinces",
  initialState: { items: [], status: "idle", error: null, lastFetchedAt: null },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchProvinces.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchProvinces.fulfilled, (state, action) => {
        state.items = Array.isArray(action.payload) ? action.payload : [];
        state.status = "succeeded";
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchProvinces.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message;
      });
  },
});

export default provincesSlice.reducer;
