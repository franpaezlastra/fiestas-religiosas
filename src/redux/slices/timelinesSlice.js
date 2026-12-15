import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { timelinesService } from "../../services";
import { payloadDeError } from "../../services/errores";
import { condicionAdmin, registrarCacheAdmin, shouldFetchPublic } from "../stale";

export const fetchPublicTimelines = createAsyncThunk(
  "timelines/fetchPublic",
  async (_, { rejectWithValue }) => {
    try {
      const data = await timelinesService.publicList();
      return Array.isArray(data) ? data : [];
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { status, lastFetchedAt } = getState().timelines;
      return shouldFetchPublic(status, lastFetchedAt);
    },
  },
);

export const fetchAdminTimelines = createAsyncThunk(
  "timelines/fetchAdmin",
  async (_, { rejectWithValue }) => {
    try {
      return await timelinesService.adminList();
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
  { condition: condicionAdmin((state) => state.timelines) },
);

export const createTimeline = createAsyncThunk(
  "timelines/create",
  async (body, { rejectWithValue }) => {
    try {
      return await timelinesService.create(body);
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

export const updateTimeline = createAsyncThunk(
  "timelines/update",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await timelinesService.update(id, body);
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

export const archiveTimeline = createAsyncThunk(
  "timelines/archive",
  async (id, { rejectWithValue }) => {
    try {
      await timelinesService.archive(id);
      return id;
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

const timelinesSlice = createSlice({
  name: "timelines",
  initialState: {
    publicItems: [],
    adminItems: [],
    status: "idle",
    lastFetchedAt: null,
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPublicTimelines.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchPublicTimelines.fulfilled, (state, action) => {
        state.publicItems = action.payload;
        state.status = "succeeded";
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchPublicTimelines.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message || "Error al cargar timelines";
      })
      .addCase(fetchAdminTimelines.fulfilled, (state, action) => {
        state.adminItems = action.payload;
      })
      .addCase(createTimeline.fulfilled, (state, action) => {
        state.adminItems = [action.payload, ...state.adminItems];
      })
      .addCase(updateTimeline.fulfilled, (state, action) => {
        state.adminItems = state.adminItems.map((t) =>
          t.id === action.payload.id ? action.payload : t,
        );
      })
      .addCase(archiveTimeline.fulfilled, (state, action) => {
        /* DELETE archiva (status ARCHIVED), no borra: el listado del panel lo sigue trayendo. */
        state.adminItems = state.adminItems.map((x) => (x.id === action.payload ? { ...x, status: "ARCHIVED" } : x));
      });
    registrarCacheAdmin(builder, fetchAdminTimelines);
  },
});

export default timelinesSlice.reducer;
