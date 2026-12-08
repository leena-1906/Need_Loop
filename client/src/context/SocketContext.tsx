import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { api } from '../services/api';
import { getSocketUrl } from '../utils/media';
import { Message, NotificationItem } from '../types';

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  onlineUserIds: string[];
  unreadNotificationCount: number;
  refreshUnreadNotifications: () => Promise<void>;
  isUserOnline: (userId: string) => boolean;
  typingUsers: Record<string, string>; // conversationId -> typingUserName
  joinConversation: (conversationId: string) => Promise<boolean>;
  leaveConversation: (conversationId: string) => void;
  sendMessage: (payload: {
    conversationId: string;
    text: string;
    imageUrl?: string;
    messageType?: 'text' | 'image';
    clientTempId?: string;
  }) => Promise<Message | null>;
  sendTyping: (conversationId: string, isTyping: boolean) => void;
  onNewMessage: (callback: (msg: { message: Message; conversationId: string; clientTempId?: string }) => void) => () => void;
  onNotification: (callback: (notif: NotificationItem) => void) => () => void;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0);
  const joinedConvRef = useRef<string | null>(null);

  const refreshUnreadNotifications = useCallback(async () => {
    if (!token || !user) {
      setUnreadNotificationCount(0);
      return;
    }
    try {
      const res = await api.get<{ notifications: NotificationItem[]; unreadCount: number }>('/notifications');
      setUnreadNotificationCount(res.unreadCount || 0);
    } catch {
      // ignore transient notification load failures
    }
  }, [token, user]);

  useEffect(() => {
    refreshUnreadNotifications();
  }, [refreshUnreadNotifications]);

  useEffect(() => {
    if (!token || !user) {
      setSocket(null);
      setIsConnected(false);
      setOnlineUserIds([]);
      setTypingUsers({});
      setUnreadNotificationCount(0);
      joinedConvRef.current = null;
      return;
    }

    const activeSocket = io(getSocketUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    setSocket(activeSocket);

    activeSocket.on('connect', () => {
      setIsConnected(true);
      if (joinedConvRef.current) {
        activeSocket.emit('join_conversation', joinedConvRef.current);
      }
      refreshUnreadNotifications();
    });

    activeSocket.on('disconnect', () => {
      setIsConnected(false);
    });

    activeSocket.on('user_presence_update', (data: { userId: string; status: string; onlineUserIds: string[] }) => {
      if (Array.isArray(data.onlineUserIds)) {
        setOnlineUserIds(data.onlineUserIds);
      }
    });

    activeSocket.on('user_typing', (data: { conversationId: string; userId: string; userName: string; isTyping: boolean }) => {
      setTypingUsers(prev => {
        const next = { ...prev };
        if (data.isTyping) {
          next[data.conversationId] = data.userName;
        } else {
          delete next[data.conversationId];
        }
        return next;
      });
    });

    activeSocket.on('notification_created', () => {
      setUnreadNotificationCount(prev => prev + 1);
    });

    activeSocket.on('notifications_updated', (data: { unreadCount?: number }) => {
      if (typeof data?.unreadCount === 'number') {
        setUnreadNotificationCount(data.unreadCount);
      } else {
        refreshUnreadNotifications();
      }
    });

    return () => {
      activeSocket.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [token, user?._id, refreshUnreadNotifications]);

  const isUserOnline = useCallback((userId: string) => {
    return onlineUserIds.includes(String(userId));
  }, [onlineUserIds]);

  const joinConversation = useCallback((conversationId: string): Promise<boolean> => {
    joinedConvRef.current = conversationId || null;
    if (!socket || !socket.connected || !conversationId) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 2000);
      socket.emit('join_conversation', conversationId, (ack?: { ok?: boolean }) => {
        clearTimeout(timer);
        resolve(Boolean(ack?.ok));
      });
    });
  }, [socket]);

  const leaveConversation = useCallback((conversationId: string) => {
    if (joinedConvRef.current === conversationId) {
      joinedConvRef.current = null;
    }
    if (socket && conversationId) {
      socket.emit('leave_conversation', conversationId);
    }
  }, [socket]);

  const sendMessage = useCallback(async (payload: {
    conversationId: string;
    text: string;
    imageUrl?: string;
    messageType?: 'text' | 'image';
    clientTempId?: string;
  }): Promise<Message | null> => {
    if (!user) return null;

    const sendViaRest = async (): Promise<Message> => {
      const res = await api.post<{ message: Message }>(
        `/conversations/${encodeURIComponent(payload.conversationId)}/messages`,
        {
          text: payload.text,
          imageUrl: payload.imageUrl,
          messageType: payload.messageType
        }
      );
      return res.message;
    };

    if (!socket || !socket.connected) {
      return sendViaRest();
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(async () => {
        if (settled) return;
        settled = true;
        try {
          resolve(await sendViaRest());
        } catch (err) {
          reject(err);
        }
      }, 2500);

      socket.emit('send_message', payload, async (ack?: { ok?: boolean; message?: Message; error?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ack?.ok && ack.message) {
          resolve(ack.message);
        } else if (ack?.error) {
          reject(new Error(ack.error));
        } else {
          try {
            resolve(await sendViaRest());
          } catch (err) {
            reject(err);
          }
        }
      });
    });
  }, [socket, user]);

  const sendTyping = useCallback((conversationId: string, isTyping: boolean) => {
    if (socket && user) {
      socket.emit(isTyping ? 'typing_start' : 'typing_stop', { conversationId });
    }
  }, [socket, user]);

  const onNewMessage = useCallback((callback: (msg: { message: Message; conversationId: string; clientTempId?: string }) => void) => {
    if (!socket) return () => {};
    socket.on('new_message', callback);
    return () => {
      socket.off('new_message', callback);
    };
  }, [socket]);

  const onNotification = useCallback((callback: (notif: NotificationItem) => void) => {
    if (!socket) return () => {};
    const handler = (payload: { notification?: NotificationItem }) => {
      if (payload?.notification) {
        callback(payload.notification);
      }
    };
    socket.on('notification_created', handler);
    return () => {
      socket.off('notification_created', handler);
    };
  }, [socket]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        onlineUserIds,
        unreadNotificationCount,
        refreshUnreadNotifications,
        isUserOnline,
        typingUsers,
        joinConversation,
        leaveConversation,
        sendMessage,
        sendTyping,
        onNewMessage,
        onNotification
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};
