import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { adminOrdersService } from "../../services";

const reject = (error) => ({ message: error.message, code: error.code });

export const fetchAdminOrders = createAsyncThunk(
  "orders/fetchAdmin",
  async (params = {}, { rejectWithValue }) => {
    try {
      return await adminOrdersService.list(params);
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const fetchOrderCounts = createAsyncThunk("orders/counts", async (estados, { rejectWithValue }) => {
  try {
    return await adminOrdersService.counts(estados);
  } catch (error) {
    return rejectWithValue(reject(error));
  }
});

export const updateOrderStatus = createAsyncThunk(
  "orders/updateStatus",
  async ({ id, status, note }, { rejectWithValue }) => {
    try {
      return await adminOrdersService.updateStatus(id, { status, note });
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const createOrderShipment = createAsyncThunk(
  "orders/createShipment",
  async (id, { rejectWithValue }) => {
    try {
      return await adminOrdersService.createShipment(id);
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

function replaceOrder(state, order) {
  state.adminItems = state.adminItems.map((o) => (o.id === order.id ? order : o));
}

const ordersSlice = createSlice({
  name: "orders",
  initialState: {
    adminItems: [],
    /* Total en el servidor con los filtros actuales (para la paginación) */
    adminTotal: 0,
    /* Cantidad por estado para las tarjetas: { pending_payment: 3, … } */
    counts: {},
    status: "idle",
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchAdminOrders.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchAdminOrders.fulfilled, (state, action) => {
        state.adminItems = action.payload.items;
        state.adminTotal = action.payload.total;
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(fetchAdminOrders.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message || null;
      })
      .addCase(fetchOrderCounts.fulfilled, (state, action) => {
        state.counts = action.payload;
      })
      .addCase(updateOrderStatus.fulfilled, (state, action) => {
        replaceOrder(state, action.payload);
      })
      .addCase(createOrderShipment.fulfilled, (state, action) => {
        replaceOrder(state, action.payload);
      });
  },
});

export default ordersSlice.reducer;
