import { WebhookSignatureValidator } from "mercadopago";

/**
 * Valida la firma del aviso con MP_WEBHOOK_SECRET usando el validador oficial del SDK (9.4.1, paso 1).
 * Devuelve false ante firma ausente, mal formada o distinta.
 */
export function firmaValida(p: { xSignature: string | null; xRequestId: string | null; dataId: string | null; secreto: string }): boolean {
  if (!p.xSignature || !p.dataId) return false;
  try {
    WebhookSignatureValidator.validate({ xSignature: p.xSignature, xRequestId: p.xRequestId, dataId: p.dataId, secret: p.secreto });
    return true;
  } catch {
    return false;
  }
}
