export type EstadoPago = "pendiente" | "en_proceso" | "aprobado" | "rechazado" | "cancelado" | "reembolsado" | "contracargo";

/**
 * Normaliza el estado que informa Mercado Pago (campo status) al estado interno (Parte 1, 9.4.2).
 * PENDIENTE DE VERIFICAR con la documentación oficial vigente antes de la etapa 4 (Parte 2, sección 12).
 * Un estado no mapeado (por ejemplo in_mediation) devuelve null: no se aplica y queda para revisión.
 */
export function normalizarEstado(status: string | undefined | null): EstadoPago | null {
  switch (status) {
    case "pending":
      return "pendiente";
    case "in_process":
    case "authorized":
      return "en_proceso";
    case "approved":
      return "aprobado";
    case "rejected":
      return "rechazado";
    case "cancelled":
      return "cancelado";
    case "refunded":
      return "reembolsado";
    case "charged_back":
      return "contracargo";
    default:
      return null;
  }
}
