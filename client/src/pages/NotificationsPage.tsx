import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Repeat,
  Star,
  CheckCheck
} from 'lucide-react';
import { api } from '../services/api';
import { useSocket } from '../context/SocketContext';
import { NotificationItem } from '../types';

export const NotificationsPage: React.FC = () => {
  const { onNotification, refreshUnreadNotifications } = useSocket();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    fetchNotifications();
  }, []);

  useEffect(() => {
    const unsubscribe = onNotification((incoming) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === incoming._id)) return prev;
        return [incoming, ...prev];
      });
    });
    return () => {
      unsubscribe();
    };
  }, [onNotification]);

  const fetchNotifications = async () => {
    setIsLoading(true);
    try {
      const res = await api.get<{ notifications: NotificationItem[] }>('/notifications');
      setNotifications(res.notifications || []);
      await refreshUnreadNotifications();
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/notifications/mark-all-read');
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      await refreshUnreadNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const markSingleRead = async (notif: NotificationItem) => {
    if (notif.read) return;
    try {
      await api.patch(`/notifications/${notif._id}/read`);
      setNotifications(prev => prev.map(n => (n._id === notif._id ? { ...n, read: true } : n)));
      await refreshUnreadNotifications();
    } catch {
      // ignore
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'request_received':
      case 'request_approved':
        return <Repeat size={16} className="text-th-accent-text" />;
      case 'loop_started':
      case 'loop_returned':
        return <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />;
      case 'review_received':
        return <Star size={16} className="text-amber-500 dark:text-amber-400" />;
      default:
        return <Bell size={16} className="text-th-text-secondary" />;
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-th-border pb-5">
        <div>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            Notifications
          </h1>
          <p className="text-xs text-th-text-muted mt-0.5">
            Real-time updates regarding your borrow requests, messages, and loops.
          </p>
        </div>

        <button
          onClick={markAllRead}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-th-surface hover:bg-th-elevated border border-th-border text-xs font-semibold text-th-text-secondary hover:text-th-text transition-all cursor-pointer"
        >
          <CheckCheck size={15} />
          <span>Mark All as Read</span>
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-20 rounded-2xl bg-th-surface animate-pulse border border-th-border" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="p-12 text-center bg-th-surface rounded-3xl border border-th-border text-xs text-th-text-muted shadow-card">
          <Bell size={28} className="mx-auto text-th-text-muted/40 mb-2" />
          <p>No notifications at the moment.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => (
            <Link
              key={notif._id}
              to={notif.link || '#'}
              onClick={() => markSingleRead(notif)}
              className={`block p-4 rounded-2xl border transition-all shadow-card ${
                notif.read
                  ? 'bg-th-surface border-th-border hover:border-th-accent-border'
                  : 'bg-th-accent-soft/60 border-th-accent-border'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 rounded-xl bg-th-elevated border border-th-border shrink-0">
                  {getIcon(notif.type)}
                </div>

                <div className="flex-grow min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-heading font-bold text-xs sm:text-sm text-th-text truncate">
                      {notif.title}
                    </h3>
                    <span className="text-[10px] text-th-text-muted font-mono shrink-0">
                      {new Date(notif.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-th-text-secondary mt-1 leading-relaxed">
                    {notif.message}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
