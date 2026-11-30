import nodemailer from 'nodemailer';
import connectDB from '@/lib/db/mongodb';
import EmailSettings, { type IEmailSettings } from '@/models/EmailSettings';

/**
 * Transactional email through the admin's own SMTP account (Gmail app password
 * or any SMTP provider). Nothing is sent until the admin saves app id/password
 * in Settings → Email, so a missing config never breaks a payment.
 */

export type EmailSettingsDoc = IEmailSettings & { _id?: unknown };

export async function getEmailSettings(): Promise<EmailSettingsDoc | null> {
  try {
    await connectDB();
    return (await EmailSettings.findOne().lean()) as EmailSettingsDoc | null;
  } catch (error) {
    console.error('Could not load email settings:', error);
    return null;
  }
}

export function emailConfigured(settings: EmailSettingsDoc | null): boolean {
  return Boolean(settings?.enabled && settings.host && settings.user && settings.pass);
}

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/** Sends one email. Returns false (and logs) instead of throwing. */
export async function sendMail({ to, subject, html, text }: SendMailInput): Promise<boolean> {
  const settings = await getEmailSettings();
  if (!emailConfigured(settings) || !settings) {
    console.log('Email skipped: SMTP is not configured in admin settings.');
    return false;
  }

  try {
    const transporter = nodemailer.createTransport({
      host: settings.host,
      port: Number(settings.port) || 465,
      secure: Boolean(settings.secure),
      auth: { user: settings.user, pass: settings.pass },
    });

    const fromEmail = settings.fromEmail || settings.user;
    await transporter.sendMail({
      from: `"${settings.fromName || 'Studious Harshita'}" <${fromEmail}>`,
      to,
      subject,
      html,
      text,
    });
    console.log('Email sent to:', to);
    return true;
  } catch (error) {
    console.error('Email send failed:', error);
    return false;
  }
}
