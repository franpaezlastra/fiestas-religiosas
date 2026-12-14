import { useEffect, useState } from "react";
import { adminShopService } from "../../../services";
import { AdminModal, AdminModalActions } from "../AdminModal";
import { useAdminToast } from "../AdminToast";
import {
  AdminAlert,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminSection,
  AdminSelect,
} from "../AdminForm";
import { MP_MAX_DESCRIPTOR, PROVINCIAS } from "../../../utils/tienda";

const FORM_ID = "shop-settings-form";

/*
 * Datos de la tienda que no son de un producto:
 * - Andreani: remitente y dirección de origen de cada orden de envío.
 * - Mercado Pago: cómo se arma el checkout (nombre en el resumen, cuotas, medios).
 * - Envíos: embalaje, envío gratis y retiro sin cargo.
 * Las credenciales (token de Mercado Pago, usuario/contraseña, contrato y cliente de Andreani)
 * NO van acá: viven en el .env del backend.
 */

const str = (x) => (x == null ? "" : String(x));

function toForm(s) {
  return {
    packagingWeightGrams: str(s.packagingWeightGrams),
    freeShippingThreshold: str(s.freeShippingThreshold),
    pickupEnabled: Boolean(s.pickupEnabled),
    pickupAddress: s.pickupAddress || "",
    sender: { ...s.sender },
    payments: {
      ...s.payments,
      maxInstallments: str(s.payments?.maxInstallments),
      pendingExpirationHours: str(s.payments?.pendingExpirationHours),
    },
  };
}

export function ConfiguracionTienda({ open, onClose }) {
  const toast = useAdminToast();
  const [form, setForm] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return;
    let vivo = true;
    setForm(null);
    setDirty(false);
    setError(null);
    adminShopService
      .getSettings()
      .then((s) => vivo && setForm(toForm(s)))
      .catch((err) => vivo && setError(err.message));
    return () => {
      vivo = false;
    };
  }, [open]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };
  const setSender = (key, value) => {
    setForm((f) => ({ ...f, sender: { ...f.sender, [key]: value } }));
    setDirty(true);
  };
  const setPayments = (key, value) => {
    setForm((f) => ({ ...f, payments: { ...f.payments, [key]: value } }));
    setDirty(true);
  };

  async function guardar(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await adminShopService.updateSettings({
        packagingWeightGrams: Number(form.packagingWeightGrams) || 0,
        freeShippingThreshold: form.freeShippingThreshold === "" ? null : Number(form.freeShippingThreshold),
        pickupEnabled: form.pickupEnabled,
        pickupAddress: form.pickupAddress.trim(),
        sender: Object.fromEntries(
          Object.entries(form.sender).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]),
        ),
        payments: {
          ...form.payments,
          maxInstallments: Number(form.payments.maxInstallments) || 1,
          pendingExpirationHours: Number(form.payments.pendingExpirationHours) || 48,
        },
      });
      toast.push({ type: "success", message: "Configuración guardada." });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const s = form?.sender;
  const p = form?.payments;

  return (
    <AdminModal
      open={open}
      title="Configuración de la tienda"
      subtitle="Envíos con Andreani y cobros con Mercado Pago. Las credenciales no se cargan acá: van en el servidor."
      onClose={onClose}
      dirty={dirty}
      footer={
        <AdminModalActions formId={FORM_ID} saving={saving} dirty={dirty} submitLabel="Guardar" onCancel={onClose} />
      }
    >
      {!form ? (
        error ? <AdminAlert type="error">{error}</AdminAlert> : <p className="text-sm">Cargando…</p>
      ) : (
        <form id={FORM_ID} onSubmit={guardar}>
          {error ? <AdminAlert type="error">{error}</AdminAlert> : null}

          <AdminSection
            title="Andreani: quién envía y desde dónde"
            description="Andreani los pide en cada orden de envío (remitente y origen) y aparecen en la etiqueta."
          >
            <AdminField label="Nombre o razón social" required span={2}>
              <AdminInput value={s.name} onChange={(e) => setSender("name", e.target.value)} required />
            </AdminField>
            <AdminField label="Tipo de documento">
              <AdminSelect value={s.documentType} onChange={(e) => setSender("documentType", e.target.value)}>
                <option value="CUIT">CUIT</option>
                <option value="DNI">DNI</option>
              </AdminSelect>
            </AdminField>
            <AdminField label="Número" hint="Sin guiones.">
              <AdminInput inputMode="numeric" value={s.documentNumber} onChange={(e) => setSender("documentNumber", e.target.value)} />
            </AdminField>
            <AdminField label="Email de contacto">
              <AdminInput type="email" value={s.email} onChange={(e) => setSender("email", e.target.value)} />
            </AdminField>
            <AdminField label="Teléfono" hint="Con código de área.">
              <AdminInput type="tel" value={s.phone} onChange={(e) => setSender("phone", e.target.value)} />
            </AdminField>
            <AdminField label="Calle">
              <AdminInput value={s.street} onChange={(e) => setSender("street", e.target.value)} />
            </AdminField>
            <div className="grid grid-cols-2 gap-3">
              <AdminField label="Número">
                <AdminInput value={s.number} onChange={(e) => setSender("number", e.target.value)} />
              </AdminField>
              <AdminField label="Piso / depto">
                <AdminInput value={s.apartment} onChange={(e) => setSender("apartment", e.target.value)} />
              </AdminField>
            </div>
            <AdminField label="Localidad">
              <AdminInput value={s.city} onChange={(e) => setSender("city", e.target.value)} />
            </AdminField>
            <div className="grid grid-cols-2 gap-3">
              <AdminField label="Provincia">
                <AdminSelect value={s.province} onChange={(e) => setSender("province", e.target.value)}>
                  {PROVINCIAS.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>
              <AdminField label="Código postal">
                <AdminInput value={s.postalCode} onChange={(e) => setSender("postalCode", e.target.value)} />
              </AdminField>
            </div>
            <AdminField label="Cómo le entregás los paquetes a Andreani" span={2}>
              <AdminSelect value={s.dispatch} onChange={(e) => setSender("dispatch", e.target.value)}>
                <option value="branch">Los llevo a una sucursal Andreani</option>
                <option value="pickup">Andreani los retira por mi domicilio (colecta)</option>
              </AdminSelect>
            </AdminField>
          </AdminSection>

          <AdminSection title="Envíos" description="Se aplican al cotizar en el checkout.">
            <AdminField label="Peso del embalaje (g)" hint="Sobre o caja: se suma al peso de cada envío.">
              <AdminInput type="number" min="0" value={form.packagingWeightGrams} onChange={(e) => set("packagingWeightGrams", e.target.value)} />
            </AdminField>
            <AdminField label="Envío gratis desde ($)" hint="Vacío = nunca es gratis.">
              <AdminInput type="number" min="0" value={form.freeShippingThreshold} onChange={(e) => set("freeShippingThreshold", e.target.value)} />
            </AdminField>
            <div className="sm:col-span-2">
              <AdminCheckbox
                label="Ofrecer retiro sin cargo"
                hint="El comprador pasa a buscar el pedido por una dirección tuya."
                checked={form.pickupEnabled}
                onChange={(e) => set("pickupEnabled", e.target.checked)}
              />
            </div>
            {form.pickupEnabled ? (
              <AdminField label="Dirección y horario de retiro" span={2}>
                <AdminInput value={form.pickupAddress} onChange={(e) => set("pickupAddress", e.target.value)} />
              </AdminField>
            ) : null}
          </AdminSection>

          <AdminSection title="Mercado Pago" description="Cómo se arma el pago en Checkout Pro.">
            <AdminField
              label="Nombre en el resumen de la tarjeta"
              hint={`Lo que ve el comprador en su resumen. Hasta ${MP_MAX_DESCRIPTOR} caracteres.`}
            >
              <AdminInput
                maxLength={MP_MAX_DESCRIPTOR}
                value={p.statementDescriptor}
                onChange={(e) => setPayments("statementDescriptor", e.target.value.toUpperCase())}
              />
            </AdminField>
            <AdminField label="Cuotas máximas" hint="Las cuotas sin interés se configuran en tu cuenta de Mercado Pago y tienen costo.">
              <AdminSelect value={p.maxInstallments} onChange={(e) => setPayments("maxInstallments", e.target.value)}>
                {[1, 3, 6, 9, 12].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "Solo un pago" : `Hasta ${n} cuotas`}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            <AdminField label="Un pago pendiente vence a las (horas)" hint="Ej. Rapipago / Pago Fácil sin pagar: se libera el stock.">
              <AdminInput type="number" min="1" max="720" value={p.pendingExpirationHours} onChange={(e) => setPayments("pendingExpirationHours", e.target.value)} />
            </AdminField>
            <div className="flex items-end">
              <AdminCheckbox
                label="No aceptar efectivo"
                hint="Saca Rapipago y Pago Fácil: el stock no queda reservado días."
                checked={Boolean(p.excludeCash)}
                onChange={(e) => setPayments("excludeCash", e.target.checked)}
              />
            </div>
          </AdminSection>
        </form>
      )}
    </AdminModal>
  );
}
