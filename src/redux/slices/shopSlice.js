import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { adminShopService, shopService } from "../../services";
import { payloadDeError } from "../../services/errores";
import { condicionAdmin, isFresh, registrarCacheAdmin, shouldFetchPublic } from "../stale";

const reject = payloadDeError;

/* ---------- Público ---------- */

export const fetchShopCategories = createAsyncThunk(
  "shop/fetchCategories",
  async (_, { rejectWithValue }) => {
    try {
      const data = await shopService.listCategories();
      return Array.isArray(data) ? data : [];
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { categoriesStatus, categoriesFetchedAt } = getState().shop;
      return shouldFetchPublic(categoriesStatus, categoriesFetchedAt);
    },
  },
);

/**
 * El catálogo entero, una vez (el backend no filtra: la búsqueda y la categoría se aplican en
 * PaginaTienda). Con caché como el resto de lo público (redux/stale.js).
 */
export const fetchShopProducts = createAsyncThunk(
  "shop/fetchProducts",
  async (_, { rejectWithValue }) => {
    try {
      const data = await shopService.listProducts();
      return Array.isArray(data) ? data : [];
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { productsStatus, productsFetchedAt } = getState().shop;
      return shouldFetchPublic(productsStatus, productsFetchedAt);
    },
  },
);

/** Si el producto ya está en el catálogo cargado (y fresco), no se vuelve a pedir la lista. */
export const fetchShopProduct = createAsyncThunk(
  "shop/fetchProduct",
  async (slug, { getState, rejectWithValue }) => {
    const { products, productsStatus, productsFetchedAt } = getState().shop;
    if (productsStatus === "succeeded" && isFresh(productsFetchedAt)) {
      const enCatalogo = products.find((p) => p.slug === slug);
      if (enCatalogo) return enCatalogo;
    }
    try {
      return await shopService.getProduct(slug);
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
  {
    condition: (slug, { getState }) => getState().shop.bySlug[slug]?.status !== "loading",
  },
);

/* ---------- Admin ---------- */

export const fetchAdminShopProducts = createAsyncThunk(
  "shop/fetchAdminProducts",
  async (_, { rejectWithValue }) => {
    try {
      return await adminShopService.listProducts();
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
  { condition: condicionAdmin((state) => state.shop) },
);

export const fetchAdminShopCategories = createAsyncThunk(
  "shop/fetchAdminCategories",
  async (_, { rejectWithValue }) => {
    try {
      return await adminShopService.listCategories();
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const createShopProduct = createAsyncThunk(
  "shop/createProduct",
  async (body, { rejectWithValue }) => {
    try {
      return await adminShopService.createProduct(body);
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const updateShopProduct = createAsyncThunk(
  "shop/updateProduct",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await adminShopService.updateProduct(id, body);
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const archiveShopProduct = createAsyncThunk(
  "shop/archiveProduct",
  async (id, { rejectWithValue }) => {
    try {
      await adminShopService.archiveProduct(id);
      return id;
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const adjustVariantStock = createAsyncThunk(
  "shop/adjustStock",
  async ({ variantId, delta, reason }, { rejectWithValue }) => {
    try {
      return await adminShopService.adjustStock(variantId, { delta, reason });
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const createShopCategory = createAsyncThunk(
  "shop/createCategory",
  async (body, { rejectWithValue }) => {
    try {
      return await adminShopService.createCategory(body);
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

function replaceProduct(state, product) {
  state.adminItems = state.adminItems.map((p) => (p.id === product.id ? product : p));
}

const shopSlice = createSlice({
  name: "shop",
  initialState: {
    categories: [],
    categoriesStatus: "idle",
    categoriesFetchedAt: null,
    products: [],
    productsStatus: "idle",
    productsFetchedAt: null,
    productsError: null,
    bySlug: {},
    adminItems: [],
    adminCategories: [],
    status: "idle",
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchShopCategories.pending, (state) => {
        state.categoriesStatus = "loading";
      })
      .addCase(fetchShopCategories.fulfilled, (state, action) => {
        state.categories = action.payload;
        state.categoriesStatus = "succeeded";
        state.categoriesFetchedAt = Date.now();
      })
      .addCase(fetchShopCategories.rejected, (state) => {
        state.categoriesStatus = "failed";
      })
      .addCase(fetchShopProducts.pending, (state) => {
        state.productsStatus = "loading";
        state.productsError = null;
      })
      .addCase(fetchShopProducts.fulfilled, (state, action) => {
        state.products = action.payload;
        state.productsStatus = "succeeded";
        state.productsFetchedAt = Date.now();
      })
      .addCase(fetchShopProducts.rejected, (state, action) => {
        state.productsStatus = "failed";
        state.productsError = action.payload?.message || "No pudimos cargar los productos.";
      })
      .addCase(fetchShopProduct.pending, (state, action) => {
        const slug = action.meta.arg;
        state.bySlug[slug] = { ...state.bySlug[slug], status: "loading", error: null };
      })
      .addCase(fetchShopProduct.fulfilled, (state, action) => {
        state.bySlug[action.meta.arg] = { item: action.payload, status: "succeeded", error: null };
      })
      .addCase(fetchShopProduct.rejected, (state, action) => {
        state.bySlug[action.meta.arg] = {
          item: null,
          status: "failed",
          error: action.payload || { message: "No pudimos cargar el producto." },
        };
      })
      .addCase(fetchAdminShopProducts.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchAdminShopProducts.fulfilled, (state, action) => {
        state.adminItems = action.payload;
        state.status = "succeeded";
      })
      .addCase(fetchAdminShopProducts.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload?.message || null;
      })
      .addCase(fetchAdminShopCategories.fulfilled, (state, action) => {
        state.adminCategories = action.payload;
      })
      /* Un cambio en el panel deja viejo el catálogo público: la próxima visita lo vuelve a pedir. */
      .addCase(createShopProduct.fulfilled, (state, action) => {
        state.adminItems = [action.payload, ...state.adminItems];
        state.productsFetchedAt = null;
      })
      .addCase(updateShopProduct.fulfilled, (state, action) => {
        replaceProduct(state, action.payload);
        state.productsFetchedAt = null;
      })
      .addCase(adjustVariantStock.fulfilled, (state, action) => {
        replaceProduct(state, action.payload);
        state.productsFetchedAt = null;
      })
      .addCase(archiveShopProduct.fulfilled, (state, action) => {
        state.adminItems = state.adminItems.filter((p) => p.id !== action.payload);
        state.productsFetchedAt = null;
      })
      .addCase(createShopCategory.fulfilled, (state, action) => {
        state.adminCategories = [...state.adminCategories, action.payload];
        state.categoriesFetchedAt = null;
      });
    registrarCacheAdmin(builder, fetchAdminShopProducts);
  },
});

export default shopSlice.reducer;
