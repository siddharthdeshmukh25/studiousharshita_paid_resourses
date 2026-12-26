import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import PaymentSettings from '@/models/PaymentSettings';
import { hasAdminSession } from '@/lib/auth/admin';

export async function GET(request: NextRequest) {
  try {
    if (!(await hasAdminSession(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    await connectDB();
    let settings = await PaymentSettings.findOne();
    
    // If no settings exist, create default ones
    if (!settings) {
      settings = await PaymentSettings.create({
        gateway: 'cashfree',
        environment: 'sandbox',
        razorpay: { keyId: '', keySecret: '', webhookSecret: '' },
        payu: { key: '', salt: '' },
        cashfree: { clientId: '', clientSecret: '', webhookSecret: '' },
        paypal: { clientId: '', clientSecret: '', environment: 'sandbox', internationalEnabled: false },
      });
    }

    // Don't send secrets in response for security
    const safeSettings = {
      gateway: settings.gateway,
      environment: settings.environment,
      razorpay: {
        keyId: settings.razorpay.keyId,
        hasSecret: !!settings.razorpay.keySecret,
        hasWebhookSecret: !!settings.razorpay.webhookSecret,
      },
      payu: {
        key: settings.payu.key,
        hasSalt: !!settings.payu.salt,
      },
      cashfree: {
        clientId: settings.cashfree.clientId,
        hasSecret: !!settings.cashfree.clientSecret,
        hasWebhookSecret: !!settings.cashfree.webhookSecret,
      },
      // Used automatically for visitors outside India (USD payments).
      paypal: {
        clientId: settings.paypal?.clientId || '',
        hasSecret: !!settings.paypal?.clientSecret,
        environment: settings.paypal?.environment || 'sandbox',
        internationalEnabled: settings.paypal?.internationalEnabled === true,
      },
    };

    return NextResponse.json({ settings: safeSettings });
  } catch (error) {
    console.error('Error fetching payment settings:', error);
    return NextResponse.json({ error: 'Failed to fetch payment settings' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    if (!(await hasAdminSession(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    await connectDB();

    let settings = await PaymentSettings.findOne();
    
    if (!settings) {
      // Create new settings
      settings = await PaymentSettings.create({
        gateway: body.gateway || 'cashfree',
        environment: body.environment || 'sandbox',
        razorpay: {
          keyId: body.razorpay?.keyId || '',
          keySecret: body.razorpay?.keySecret || '',
          webhookSecret: body.razorpay?.webhookSecret || '',
        },
        payu: {
          key: body.payu?.key || '',
          salt: body.payu?.salt || '',
        },
        cashfree: {
          clientId: body.cashfree?.clientId || '',
          clientSecret: body.cashfree?.clientSecret || '',
          webhookSecret: body.cashfree?.webhookSecret || '',
        },
        paypal: {
          clientId: body.paypal?.clientId || '',
          clientSecret: body.paypal?.clientSecret || '',
          environment: body.paypal?.environment === 'production' ? 'production' : 'sandbox',
          internationalEnabled: body.paypal?.internationalEnabled === true,
        },
      });
    } else {
      // Update existing settings
      const previousGateway = settings.gateway;
      settings.gateway = body.gateway || settings.gateway;
      settings.environment = body.environment || settings.environment;

      // Security: Clear credentials of previous gateway when switching
      if (previousGateway !== settings.gateway) {
        if (previousGateway === 'razorpay') {
          settings.razorpay.keyId = '';
          settings.razorpay.keySecret = '';
          settings.razorpay.webhookSecret = '';
        } else if (previousGateway === 'payu') {
          settings.payu.key = '';
          settings.payu.salt = '';
        } else if (previousGateway === 'cashfree') {
          settings.cashfree.clientId = '';
          settings.cashfree.clientSecret = '';
          settings.cashfree.webhookSecret = '';
        }
      }

      if (body.razorpay) {
        settings.razorpay.keyId = body.razorpay.keyId || settings.razorpay.keyId;
        settings.razorpay.keySecret = body.razorpay.keySecret || settings.razorpay.keySecret;
        settings.razorpay.webhookSecret = body.razorpay.webhookSecret || settings.razorpay.webhookSecret;
      }

      if (body.payu) {
        settings.payu.key = body.payu.key || settings.payu.key;
        settings.payu.salt = body.payu.salt || settings.payu.salt;
      }

      if (body.cashfree) {
        settings.cashfree.clientId = body.cashfree.clientId || settings.cashfree.clientId;
        settings.cashfree.clientSecret = body.cashfree.clientSecret || settings.cashfree.clientSecret;
        settings.cashfree.webhookSecret = body.cashfree.webhookSecret || settings.cashfree.webhookSecret;
      }

      // PayPal is kept separate from the domestic gateway: it is only ever used
      // for international USD payments, so switching the ₹ gateway must not
      // wipe these credentials.
      if (body.paypal) {
        settings.paypal = settings.paypal || { clientId: '', clientSecret: '', environment: 'sandbox', internationalEnabled: false };
        settings.paypal.clientId = body.paypal.clientId || settings.paypal.clientId || '';
        settings.paypal.clientSecret = body.paypal.clientSecret || settings.paypal.clientSecret || '';
        if (body.paypal.environment === 'production' || body.paypal.environment === 'sandbox') {
          settings.paypal.environment = body.paypal.environment;
        }
        if (typeof body.paypal.internationalEnabled === 'boolean') {
          settings.paypal.internationalEnabled = body.paypal.internationalEnabled;
        }
      }

      await settings.save();
    }

    return NextResponse.json({ success: true, gateway: settings.gateway });
  } catch (error) {
    console.error('Error updating payment settings:', error);
    return NextResponse.json({ error: 'Failed to update payment settings' }, { status: 500 });
  }
}
