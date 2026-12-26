/**
 * Minimal PayPal REST helpers used for international (USD) payments.
 *
 * Credentials live in the PaymentSettings document, exactly like the Razorpay
 * and Cashfree keys, so nothing has to be added to the environment.
 */

export interface PaypalCredentials {
  clientId?: string;
  clientSecret?: string;
  environment?: 'sandbox' | 'production';
}

export interface PaypalCaptureResult {
  paypalOrderId: string;
  captureId: string;
  status: string;
  amountUsd: number;
  currency: string;
  /** `${userId}:${resourceId}` — set when the order was created. */
  customId: string;
  /** Our own order id. */
  invoiceId: string;
}

function baseUrl(settings: PaypalCredentials): string {
  return settings.environment === 'production'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

export function paypalConfigured(settings?: PaypalCredentials | null): boolean {
  return Boolean(settings?.clientId && settings?.clientSecret);
}

async function getAccessToken(settings: PaypalCredentials): Promise<string> {
  const auth = Buffer.from(`${settings.clientId}:${settings.clientSecret}`).toString('base64');
  const response = await fetch(`${baseUrl(settings)}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`PayPal authentication failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('PayPal did not return an access token.');
  return data.access_token;
}

export async function createPaypalOrder(params: {
  settings: PaypalCredentials;
  amountUsd: number;
  description: string;
  invoiceId: string;
  customId: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{ paypalOrderId: string; approvalUrl: string }> {
  const token = await getAccessToken(params.settings);

  const response = await fetch(`${baseUrl(params.settings)}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          amount: { currency_code: 'USD', value: params.amountUsd.toFixed(2) },
          description: params.description.slice(0, 127),
          invoice_id: params.invoiceId.slice(0, 127),
          custom_id: params.customId.slice(0, 127),
        },
      ],
      application_context: {
        brand_name: 'Studious Harshita',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
        return_url: params.returnUrl,
        cancel_url: params.cancelUrl,
      },
    }),
  });

  const data = (await response.json()) as {
    id?: string;
    message?: string;
    details?: { issue?: string; description?: string }[];
    links?: { rel?: string; href?: string }[];
  };

  if (!response.ok || !data.id) {
    // PayPal puts the real reason in details[0] (for example
    // PAYEE_ACCOUNT_RESTRICTED), so show that instead of the generic message.
    // These errors are logged on the server only; checkout returns a simple
    // public message instead of exposing the merchant account status.
    const detail = data.details?.[0];
    const reason = detail?.description || detail?.issue || data.message;
    if (detail?.issue === 'PAYEE_ACCOUNT_RESTRICTED') {
      throw new Error('PayPal rejected the order (PAYEE_ACCOUNT_RESTRICTED).');
    }
    throw new Error(reason || 'PayPal could not create the payment order.');
  }

  const approvalUrl =
    data.links?.find((link) => link.rel === 'approve' || link.rel === 'payer-action')?.href || '';

  if (!approvalUrl) throw new Error('PayPal did not return an approval link.');

  return { paypalOrderId: data.id, approvalUrl };
}

interface PaypalOrderPayload {
  id?: string;
  status?: string;
  purchase_units?: {
    custom_id?: string;
    invoice_id?: string;
    payments?: {
      captures?: {
        id?: string;
        status?: string;
        amount?: { value?: string; currency_code?: string };
      }[];
    };
  }[];
  message?: string;
  name?: string;
}

function readCapture(order: PaypalOrderPayload): PaypalCaptureResult | null {
  const unit = order.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  const value = Number(capture?.amount?.value);
  if (!capture?.id || !Number.isFinite(value)) return null;
  return {
    paypalOrderId: order.id || '',
    captureId: capture.id,
    status: capture.status || order.status || '',
    amountUsd: value,
    currency: capture.amount?.currency_code || 'USD',
    customId: unit?.custom_id || '',
    invoiceId: unit?.invoice_id || '',
  };
}

/**
 * Captures an approved PayPal order. When PayPal reports the order as already
 * captured, the existing capture is read back instead of failing the purchase.
 */
export async function capturePaypalOrder(params: {
  settings: PaypalCredentials;
  paypalOrderId: string;
}): Promise<PaypalCaptureResult> {
  const token = await getAccessToken(params.settings);
  const url = `${baseUrl(params.settings)}/v2/checkout/orders/${encodeURIComponent(params.paypalOrderId)}`;

  const captureResponse = await fetch(`${url}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const captured = (await captureResponse.json()) as PaypalOrderPayload;

  if (captureResponse.ok) {
    const result = readCapture(captured);
    if (result) return result;
    throw new Error('PayPal did not return a completed capture.');
  }

  if (captured.name === 'ORDER_ALREADY_CAPTURED') {
    const existingResponse = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    const existing = (await existingResponse.json()) as PaypalOrderPayload;
    const result = readCapture(existing);
    if (result) return result;
  }

  throw new Error(captured.message || 'PayPal could not capture this payment.');
}
