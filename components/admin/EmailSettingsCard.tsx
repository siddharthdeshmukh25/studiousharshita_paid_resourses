'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail } from 'lucide-react';

interface EmailSettings {
  enabled: boolean;
  host: string;
  port: number | string;
  secure: boolean;
  user: string;
  fromName: string;
  fromEmail: string;
  hasPassword: boolean;
}

const blank: EmailSettings = {
  enabled: false,
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  user: '',
  fromName: 'Studious Harshita',
  fromEmail: '',
  hasPassword: false,
};

const inputClass =
  'mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-[#0d1413] dark:text-gray-100';

/**
 * Email (nodemailer) settings: the admin's SMTP app id + app password used for
 * invoices and purchase receipts.
 */
export default function EmailSettingsCard() {
  const [settings, setSettings] = useState<EmailSettings>(blank);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/email-settings');
      const data = await response.json();
      if (response.ok && data.settings) setSettings({ ...blank, ...data.settings });
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/admin/email-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...settings, port: Number(settings.port) || 465, pass: password || undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save email settings.');
      setMessage({ kind: 'ok', text: 'Email settings saved. Invoices and receipts will be emailed after payment.' });
      setPassword('');
      void load();
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Could not save email settings.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center rounded-xl border border-slate-200 bg-gray-50 p-10 dark:border-gray-800 dark:bg-gray-900">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-gray-50 p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-900">
      <div>
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-lg font-semibold">Email (invoices &amp; receipts)</h2>
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Uses your own SMTP account through nodemailer. For Gmail: host <b>smtp.gmail.com</b>, port <b>465</b>, app id =
          your Gmail address and password = the 16-character Google <b>app password</b> (not your normal password).
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })}
          className="h-4 w-4"
        />
        Send emails after payment
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          SMTP host
          <input value={settings.host} onChange={(e) => setSettings({ ...settings, host: e.target.value })} className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Port
          <input
            value={settings.port}
            onChange={(e) => setSettings({ ...settings, port: e.target.value.replace(/[^0-9]/g, '') })}
            className={inputClass}
            placeholder="465"
          />
        </label>
        <label className="text-sm font-medium">
          App id / SMTP username
          <input
            value={settings.user}
            onChange={(e) => setSettings({ ...settings, user: e.target.value })}
            className={inputClass}
            placeholder="you@gmail.com"
            autoComplete="off"
          />
        </label>
        <label className="text-sm font-medium">
          App password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder={settings.hasPassword ? '•••• saved — leave empty to keep' : '16-character app password'}
            autoComplete="new-password"
          />
        </label>
        <label className="text-sm font-medium">
          From name
          <input value={settings.fromName} onChange={(e) => setSettings({ ...settings, fromName: e.target.value })} className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          From email (optional)
          <input
            value={settings.fromEmail}
            onChange={(e) => setSettings({ ...settings, fromEmail: e.target.value })}
            className={inputClass}
            placeholder="defaults to the app id"
          />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={settings.secure}
          onChange={(event) => setSettings({ ...settings, secure: event.target.checked })}
          className="h-4 w-4"
        />
        Secure connection (TLS — keep on for port 465)
      </label>

      {message && (
        <p className={message.kind === 'ok' ? 'text-sm text-green-700 dark:text-green-400' : 'text-sm text-red-600'}>{message.text}</p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-md bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-600 disabled:opacity-50"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        {saving ? 'Saving…' : 'Save email settings'}
      </button>
    </section>
  );
}
