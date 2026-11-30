'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';

interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

const timeAgo = (iso: string) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** Shows the signed-in customer's own updates (purchase confirmations etc.). */
export default function UserNotificationsCard() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/user/notifications?limit=5');
      if (!response.ok) return;
      const data = await response.json();
      setItems(data.notifications || []);
      setUnread(data.unreadCount || 0);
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

  const markAll = async () => {
    await fetch('/api/user/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    }).catch(() => null);
    setUnread(0);
    setItems((prev) => prev.map((item) => ({ ...item, read: true })));
  };

  if (loading || (!items.length && !unread)) return null;

  return (
    <section className="mb-6 rounded-xl border border-[var(--line)] bg-[#FFFDF8] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1A1A1A]">
          <Bell className="h-4 w-4 text-[var(--accent)]" />
          Notifications
          {unread > 0 && (
            <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-white">{unread}</span>
          )}
        </h2>
        {unread > 0 && (
          <button
            type="button"
            onClick={markAll}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
          </button>
        )}
      </div>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {items.map((item) => (
          <li key={item._id} className="flex items-start gap-3 py-2.5">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? 'bg-[var(--line)]' : 'bg-[var(--accent)]'}`} />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#1A1A1A]">{item.title}</p>
              <p className="text-xs leading-relaxed text-[#6B6257]">{item.message}</p>
              <p className="mt-0.5 text-[11px] text-[#A29785]">{timeAgo(item.createdAt)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
