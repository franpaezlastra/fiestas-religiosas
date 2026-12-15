import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { videosService } from "../../services";
import { payloadDeError } from "../../services/errores";
import { condicionAdmin, registrarCacheAdmin, shouldFetchPublic } from "../stale";

export const fetchPublicVideos = createAsyncThunk(
  "videos/fetchPublic",
  async (_, { rejectWithValue }) => {
    try {
      return await videosService.publicList();
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { status, lastFetchedAt } = getState().videos;
      return shouldFetchPublic(status, lastFetchedAt);
    },
  },
);

export const fetchAdminVideos = createAsyncThunk(
  "videos/fetchAdmin",
  async (_, { rejectWithValue }) => {
    try {
      return await videosService.adminList();
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
  { condition: condicionAdmin((state) => state.videos) },
);

export const createVideo = createAsyncThunk(
  "videos/create",
  async (body, { rejectWithValue }) => {
    try {
      return await videosService.create(body);
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

export const updateVideo = createAsyncThunk(
  "videos/update",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await videosService.update(id, body);
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

export const archiveVideo = createAsyncThunk(
  "videos/archive",
  async (id, { rejectWithValue }) => {
    try {
      await videosService.archive(id);
      return id;
    } catch (error) {
      return rejectWithValue(payloadDeError(error));
    }
  },
);

const videosSlice = createSlice({
  name: "videos",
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
      .addCase(fetchPublicVideos.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchPublicVideos.fulfilled, (state, action) => {
        state.publicItems = action.payload;
        state.status = "succeeded";
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchPublicVideos.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message || null;
      })
      .addCase(fetchAdminVideos.fulfilled, (state, action) => {
        state.adminItems = action.payload;
      })
      .addCase(createVideo.fulfilled, (state, action) => {
        state.adminItems = [action.payload, ...state.adminItems];
      })
      .addCase(updateVideo.fulfilled, (state, action) => {
        state.adminItems = state.adminItems.map((v) =>
          v.id === action.payload.id ? action.payload : v,
        );
      })
      .addCase(archiveVideo.fulfilled, (state, action) => {
        /* DELETE archiva (status ARCHIVED), no borra: el listado del panel lo sigue trayendo. */
        state.adminItems = state.adminItems.map((x) => (x.id === action.payload ? { ...x, status: "ARCHIVED" } : x));
      });
    registrarCacheAdmin(builder, fetchAdminVideos);
  },
});

export default videosSlice.reducer;
