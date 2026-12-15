import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchAdminSocial,
  removeSocial,
  upsertSocial,
} from "../../redux/slices/socialSlice";
import { socialService } from "../../services";
import { AdminButton } from "../components/AdminButton";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminSortableList, nextDisplayOrder } from "../components/AdminSortableList";
import {
  AdminAlert,
  AdminField,
  AdminIconButton,
  AdminInput,
  AdminPageHeader,
  AdminSection,
  AdminSelect,
  AdminStatCard,
  AdminTable,
} from "../components/AdminForm";

const empty = { platform: "INSTAGRAM", url: "" };

const DOMINIOS = {
  INSTAGRAM: "instagram.com",
  FACEBOOK: "facebook.com",
  YOUTUBE: "youtube.com",
};

/**
 * Completa la dirección: "@peregrinos" o "instagram.com/peregrinos" → "https://www.instagram.com/peregrinos".
 * Devuelve { url, error }.
 */
function normalizarUrlRed(plataforma, texto) {
  let t = String(texto || "").trim();
  if (!t) return { url: "", error: "Completá este dato." };
  const dominio = DOMINIOS[plataforma];
  if (t.startsWith("@")) t = `${dominio}/${plataforma === "YOUTUBE" ? t : t.slice(1)}`;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  let u;
  try {
    u = new URL(t);
  } catch {
    return { url: t, error: "No parece una dirección web. Copiala desde el navegador." };
  }
  const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
  const valeYoutube = plataforma === "YOUTUBE" && host === "youtu.be";
  if (host !== dominio && !host.endsWith(`.${dominio}`) && !valeYoutube) {
    return { url: u.toString(), error: `Ese link no es de ${PLATFORM_LABEL[plataforma]}.` };
  }
  if (u.toString().length > 500) return { url: u.toString(), error: "La dirección es demasiado larga." };
  return { url: u.toString(), error: null };
}

const PLATFORM_LABEL = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  YOUTUBE: "YouTube",
};

export function AdminSocialPage() {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.social.adminItems);
  const adminStatus = useSelector((state) => state.social.adminStatus);
  const loadError = useSelector((state) => state.social.error);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  const [form, setForm] = useState(empty);
  const [editingPlatform, setEditingPlatform] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [modoOrdenar, setModoOrdenar] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [errorUrl, setErrorUrl] = useState("");

  useEffect(() => {
    dispatch(fetchAdminSocial());
  }, [dispatch]);

  const sorted = useMemo(
    () =>
      [...(Array.isArray(items) ? items : [])].sort(
        (a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999),
      ),
    [items],
  );

  const loading = adminStatus === "loading" || adminStatus === "idle";

  function setField(key, value) {
    setDirty(true);
    setErrorUrl("");
    setForm((f) => ({ ...f, [key]: value }));
  }

  function openCreate() {
    setEditingPlatform(null);
    setErrorUrl("");
    /* Solo se ofrece una red que todavía no esté cargada (cargar la misma la reemplaza) */
    const libre = Object.keys(PLATFORM_LABEL).find((p) => !sorted.some((i) => i.platform === p));
    setForm({ ...empty, platform: libre || "INSTAGRAM" });
    setDirty(false);
    setError("");
    setModalOpen(true);
  }

  function openEdit(row) {
    setEditingPlatform(row.platform);
    setErrorUrl("");
    setForm({
      platform: row.platform,
      url: row.url || "",
    });
    setDirty(false);
    setError("");
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingPlatform(null);
    setForm(empty);
    setDirty(false);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    const { url, error: problema } = normalizarUrlRed(form.platform, form.url);
    if (problema) {
      setErrorUrl(problema);
      return;
    }
    setForm((f) => ({ ...f, url }));
    setSaving(true);
    /* El backend pide displayOrder siempre (antes, editar fallaba con 400): al editar, el que ya tiene */
    const actual = sorted.find((i) => i.platform === form.platform);
    const payload = {
      platform: form.platform,
      url,
      displayOrder: actual?.displayOrder ?? nextDisplayOrder(sorted),
    };
    const action = await dispatch(upsertSocial(payload));
    setSaving(false);
    if (action.meta.requestStatus === "rejected") {
      setError(action.payload?.message || "No se pudo guardar.");
      return;
    }
    toast.push({ type: "success", message: "Enlace guardado.", link: { href: "/", label: "Ver en el sitio" } });
    closeModal();
    dispatch(fetchAdminSocial({ force: true }));
  }

  async function onReorder(ids, reordered) {
    setReorderBusy(true);
    try {
      await socialService.reorder(ids, reordered);
      toast.push({ type: "success", message: "Orden de redes actualizado." });
      dispatch(fetchAdminSocial({ force: true }));
    } catch (err) {
      toast.push({
        type: "error",
        message: err.message || "No se pudo reordenar",
      });
      /* Si se cortó a mitad, algunas redes ya cambiaron de número: se vuelve a pedir. */
      dispatch(fetchAdminSocial({ force: true }));
    } finally {
      setReorderBusy(false);
    }
  }

  async function onDelete(row) {
    const ok = await confirm.ask({
      title: "Borrar enlace",
      message: `¿Borrar el enlace de ${PLATFORM_LABEL[row.platform] || row.platform}? Deja de verse en el sitio. Esto no se puede deshacer, pero lo podés volver a cargar.`,
      confirmLabel: "Borrar",
    });
    if (!ok) return;
    const action = await dispatch(removeSocial(row.id));
    if (action.meta.requestStatus === "rejected") {
      toast.push({
        type: "error",
        message: action.payload?.message || "No se pudo borrar",
      });
      return;
    }
    toast.push({ type: "success", message: "Enlace eliminado." });
  }

  const columns = [
    {
      key: "platform",
      label: "Plataforma",
      render: (row) => (
        <span className="font-medium text-[var(--admin-text)]">
          {PLATFORM_LABEL[row.platform] || row.platform}
        </span>
      ),
    },
    {
      key: "url",
      label: "Dirección",
      render: (row) => (
        <a
          href={row.url}
          target="_blank"
          rel="noreferrer"
          className="text-[var(--admin-accent)] hover:underline"
        >
          {row.url}
        </a>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <AdminIconButton label="Editar" onClick={() => openEdit(row)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label="Borrar" danger onClick={() => onDelete(row)}>
            ⌫
          </AdminIconButton>
        </div>
      ),
    },
  ];

  return (
    <div>
      {confirm.dialog}
      <AdminPageHeader
        title="Redes sociales"
        subtitle="Enlaces públicos del sitio. El orden se define arrastrando."
        actions={
          <div className="flex flex-wrap gap-2">
            <AdminButton
              tamano="sm"
              variante="secondary"
              onClick={() => setModoOrdenar((v) => !v)}
              disabled={!sorted.length}
            >
              {modoOrdenar ? "Salir" : "Reordenar"}
            </AdminButton>
            {!modoOrdenar ? (
              <AdminButton
                tamano="sm"
                onClick={openCreate}
                disabled={sorted.length >= Object.keys(PLATFORM_LABEL).length}
                title={sorted.length >= Object.keys(PLATFORM_LABEL).length ? "Ya están las tres redes. Editá la que quieras cambiar." : undefined}
              >
                + Agregar red
              </AdminButton>
            ) : null}
          </div>
        }
      />

      <div className="mb-6">
        <AdminStatCard label="Enlaces cargados" value={sorted.length} />
      </div>

      {loadError && adminStatus === "failed" ? (
        <div className="mb-4">
          <AdminAlert type="error">
            No se pudieron cargar las redes: {loadError}.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => dispatch(fetchAdminSocial({ force: true }))}
            >
              Reintentar
            </button>
          </AdminAlert>
        </div>
      ) : null}

      {loading && !sorted.length ? (
        <p className="mb-6 text-sm text-[var(--admin-text-muted)]">Cargando enlaces…</p>
      ) : null}

      {modoOrdenar ? (
        <div className="mb-6">
          <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
            Arrastrá para cambiar el orden. Se guarda al soltar.
          </p>
          <AdminSortableList
            items={sorted}
            busy={reorderBusy}
            empty="No hay redes para ordenar."
            onReorder={onReorder}
            renderItem={(item) => (
              <div>
                <p className="font-medium text-[var(--admin-text)]">
                  {PLATFORM_LABEL[item.platform] || item.platform}
                </p>
                <p className="truncate text-xs text-[var(--admin-text-muted)]">{item.url}</p>
              </div>
            )}
          />
        </div>
      ) : (
        <AdminTable
          columns={columns}
          rows={sorted}
          empty="Todavía no cargaste ninguna red. Las que cargues se ven en el pie del sitio."
          emptyAction={
            <AdminButton tamano="sm" onClick={openCreate}>
              Agregar la primera
            </AdminButton>
          }
        />
      )}

      <AdminModal
        open={modalOpen}
        onClose={closeModal}
        title={editingPlatform ? "Editar enlace" : "Nuevo enlace"}
        size="md"
        dirty={dirty}
        footer={
          <AdminModalActions
            formId="social-form"
            onCancel={closeModal}
            saving={saving}
            submitLabel={editingPlatform ? "Guardar cambios" : "Agregar red"}
            dirty={dirty}
          />
        }
      >
        <form id="social-form" onSubmit={onSubmit} noValidate>
          <AdminSection title="Red social">
            <AdminField label="Red" required span={2}>
              <AdminSelect
                value={form.platform}
                onChange={(e) => setField("platform", e.target.value)}
                disabled={Boolean(editingPlatform)}
              >
                {Object.entries(PLATFORM_LABEL).map(([valor, nombre]) => (
                  <option
                    key={valor}
                    value={valor}
                    disabled={!editingPlatform && sorted.some((i) => i.platform === valor)}
                  >
                    {nombre}
                    {!editingPlatform && sorted.some((i) => i.platform === valor) ? " (ya está cargada)" : ""}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            <AdminField
              label="Dirección de la cuenta"
              required
              span={2}
              campo="url"
              error={errorUrl}
              hint="Pegá el link de la cuenta o escribí el usuario con @ (por ejemplo @peregrinos)."
            >
              <AdminInput
                value={form.url}
                onChange={(e) => setField("url", e.target.value)}
                onBlur={() => {
                  const { url, error: problema } = normalizarUrlRed(form.platform, form.url);
                  if (form.url.trim() && !problema && url !== form.url) setForm((f) => ({ ...f, url }));
                }}
                placeholder={`https://www.${DOMINIOS[form.platform]}/…`}
                inputMode="url"
              />
            </AdminField>
          </AdminSection>
          {error ? (
            <div className="py-3">
              <AdminAlert type="error">{error}</AdminAlert>
            </div>
          ) : null}
        </form>
      </AdminModal>
    </div>
  );
}
