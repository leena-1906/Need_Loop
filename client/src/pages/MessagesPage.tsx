import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Send,
  Phone,
  Video,
  Paperclip,
  MoreVertical,
  ShieldCheck,
  Flag,
  UserX,
  X
} from 'lucide-react';
import { api } from '../services/api';
import { resolveMediaUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useCall } from '../context/CallContext';
import { useToast } from '../context/ToastContext';
import { Conversation, Message } from '../types';

export const MessagesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeConvParam = searchParams.get('conversationId');

  const { user } = useAuth();
  const toast = useToast();
  const {
    socket,
    isConnected,
    isUserOnline,
    typingUsers,
    joinConversation,
    leaveConversation,
    sendMessage,
    sendTyping,
    onNewMessage
  } = useSocket();
  const { initiateCall } = useCall();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showOptions, setShowOptions] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);
  const activeConvIdRef = useRef<string | null>(null);

  const upsertMessageList = (prev: Message[], incoming: Message, tempIdToReplace?: string): Message[] => {
    const filtered = tempIdToReplace
      ? prev.filter(m => m._id !== tempIdToReplace && m._id !== incoming._id)
      : prev.filter(m => m._id !== incoming._id);
    const next = [...filtered, incoming];
    next.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    return next;
  };

  useEffect(() => {
    fetchConversations();
  }, [user]);

  useEffect(() => {
    if (!activeConvParam || conversations.length === 0) return;
    if (activeConvIdRef.current === activeConvParam) return;
    const match = conversations.find(c => c._id === activeConvParam);
    if (match) {
      selectConversation(match);
    }
  }, [activeConvParam, conversations]);

  useEffect(() => {
    if (!isConnected || !activeConvIdRef.current) return;
    const convId = activeConvIdRef.current;
    joinConversation(convId);
    api
      .get<{ messages: Message[] }>(`/conversations/${convId}/messages`)
      .then((res) => {
        if (activeConvIdRef.current !== convId) return;
        setMessages((prev) => {
          const pendingOptimistic = prev.filter((m) => m._id.startsWith('temp-'));
          let merged = [...(res.messages || [])];
          for (const tempMsg of pendingOptimistic) {
            merged = upsertMessageList(merged, tempMsg);
          }
          return merged;
        });
      })
      .catch(() => {});
  }, [isConnected, joinConversation]);

  useEffect(() => {
    if (!socket) return;
    const handleSocketError = (payload: { error?: string }) => {
      if (payload?.error) {
        toast.error(payload.error);
      }
    };
    socket.on('socket_error', handleSocketError);
    return () => {
      socket.off('socket_error', handleSocketError);
    };
  }, [socket, toast]);

  const fetchConversations = async () => {
    setLoadError(null);
    try {
      const res = await api.get<{ conversations: Conversation[] }>('/conversations');
      setConversations(res.conversations || []);

      if (res.conversations.length > 0) {
        if (activeConvParam) {
          const match = res.conversations.find(c => c._id === activeConvParam);
          if (match) selectConversation(match);
          else selectConversation(res.conversations[0]);
        } else {
          selectConversation(res.conversations[0]);
        }
      }
    } catch (e: any) {
      setLoadError(e?.message || 'Unable to load conversations.');
    } finally {
      setIsLoading(false);
    }
  };

  const selectConversation = async (conv: Conversation) => {
    if (activeConvIdRef.current && activeConvIdRef.current !== conv._id) {
      leaveConversation(activeConvIdRef.current);
    }
    activeConvIdRef.current = conv._id;
    setActiveConversation(conv);
    setMessages([]);
    joinConversation(conv._id);
    setSearchParams({ conversationId: conv._id });

    try {
      const res = await api.get<{ messages: Message[] }>(`/conversations/${conv._id}/messages`);
      if (activeConvIdRef.current !== conv._id) return;
      setMessages(res.messages || []);
    } catch (e: any) {
      if (activeConvIdRef.current !== conv._id) return;
      toast.error(e?.message || 'Failed to load chat history');
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const unsubscribe = onNewMessage(({ message, conversationId, clientTempId }) => {
      if (activeConvIdRef.current === conversationId) {
        setMessages(prev => upsertMessageList(prev, message, clientTempId));
      }
      setConversations(prev =>
        prev.map(c => {
          if (c._id === conversationId) {
            return {
              ...c,
              lastMessageText: message.text || 'Image attachment',
              lastMessageAt: message.createdAt
            };
          }
          return c;
        })
      );
    });

    return () => {
      unsubscribe();
    };
  }, [onNewMessage]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (activeConversation) {
      sendTyping(activeConversation._id, true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        sendTyping(activeConversation._id, false);
      }, 2000);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !activeConversation || !user) return;

    const convId = activeConversation._id;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();
    const optimisticMsg: Message = {
      _id: tempId,
      conversationId: convId,
      sender: String(user._id),
      senderName: user.name,
      text: trimmed,
      messageType: 'text',
      readBy: [String(user._id)],
      createdAt: nowIso
    };

    setMessages(prev => upsertMessageList(prev, optimisticMsg));
    setConversations(prev =>
      prev.map(c =>
        c._id === convId
          ? { ...c, lastMessageText: trimmed, lastMessageAt: nowIso }
          : c
      )
    );
    setInputText('');
    sendTyping(convId, false);

    try {
      const saved = await sendMessage({
        conversationId: convId,
        text: trimmed,
        messageType: 'text',
        clientTempId: tempId
      });
      if (saved && activeConvIdRef.current === convId) {
        setMessages(prev => upsertMessageList(prev, saved, tempId));
      }
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m._id !== tempId));
      toast.error(err?.message || 'Failed to send message');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && activeConversation && user) {
      const convId = activeConversation._id;
      const tempId = `temp-img-${Date.now()}`;
      setIsUploading(true);
      try {
        const res = await api.uploadImage(e.target.files[0]);
        const nowIso = new Date().toISOString();
        const optimisticImg: Message = {
          _id: tempId,
          conversationId: convId,
          sender: String(user._id),
          senderName: user.name,
          text: '',
          imageUrl: res.url,
          messageType: 'image',
          readBy: [String(user._id)],
          createdAt: nowIso
        };
        setMessages(prev => upsertMessageList(prev, optimisticImg));
        const saved = await sendMessage({
          conversationId: convId,
          text: '',
          imageUrl: res.url,
          messageType: 'image',
          clientTempId: tempId
        });
        if (saved && activeConvIdRef.current === convId) {
          setMessages(prev => upsertMessageList(prev, saved, tempId));
        }
      } catch (err: any) {
        setMessages(prev => prev.filter(m => m._id !== tempId));
        toast.error(err.message || 'Error uploading image');
      } finally {
        setIsUploading(false);
      }
    }
  };

  const recipientProfile = activeConversation?.participantDetails?.find(
    p => String(p.id) !== String(user?._id)
  ) || {
    id: 'unknown',
    name: 'Peer User',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'
  };

  const isRecipientOnline = isUserOnline(recipientProfile.id);
  const isTyping = activeConversation && typingUsers[activeConversation._id];

  const handleCall = (type: 'audio' | 'video') => {
    if (!activeConversation) return;
    initiateCall(
      {
        id: recipientProfile.id,
        name: recipientProfile.name,
        avatar: recipientProfile.avatar
      },
      type,
      activeConversation._id
    );
  };

  const handleBlockReport = async (reason: string) => {
    if (!activeConversation) return;
    try {
      await api.post(`/conversations/${activeConversation._id}/report`, {
        reason,
        blockUser: true
      });
      toast.info('Participant reported and blocked.');
      setShowOptions(false);
    } catch (e: any) {
      toast.error(e.message || 'Report failed');
    }
  };

  return (
    <div className="h-[calc(100dvh-8.5rem)] lg:h-[calc(100dvh-4rem)] p-2 sm:p-4 lg:p-6 max-w-7xl mx-auto flex flex-col animate-fadeIn">
      <div className="flex-grow flex rounded-3xl overflow-hidden border border-th-border bg-th-surface shadow-card">
        {/* Left Column: Conversations List */}
        <div className={`w-full md:w-80 lg:w-96 border-r border-th-border flex flex-col bg-th-surface ${
          activeConversation ? 'hidden md:flex' : 'flex'
        }`}>
          {/* Header */}
          <div className="p-4 border-b border-th-border flex items-center justify-between">
            <div>
              <h2 className="font-heading font-extrabold text-lg text-th-text">Messages</h2>
              <p className="text-[11px] text-th-text-muted">Persistent Socket.IO Peer Chat</p>
            </div>
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
              title={isConnected ? 'Socket Connected' : 'Connecting...'}
            />
          </div>

          {/* List */}
          <div className="flex-grow overflow-y-auto divide-y divide-th-border">
            {isLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-2xl bg-th-elevated animate-pulse" />
                ))}
              </div>
            ) : loadError ? (
              <div className="p-6 text-center space-y-2 text-xs text-th-text-secondary">
                <p>{loadError}</p>
                <button
                  type="button"
                  onClick={fetchConversations}
                  className="px-3 py-1.5 rounded-lg bg-th-accent text-white font-semibold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-th-text-muted">
                No conversations yet. Message an item owner to get started!
              </div>
            ) : (
              conversations.map((conv) => {
                const other = conv.participantDetails?.find(p => p.id !== user?._id) || {
                  id: '',
                  name: 'Peer',
                  avatar: ''
                };
                const isSelected = activeConversation?._id === conv._id;
                const online = isUserOnline(other.id || '');

                return (
                  <button
                    key={conv._id}
                    onClick={() => selectConversation(conv)}
                    className={`w-full p-4 text-left transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected ? 'bg-th-accent-soft border-l-4 border-th-accent' : 'hover:bg-th-elevated/70'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={other.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'}
                        alt={other.name}
                        className="w-11 h-11 rounded-2xl object-cover border border-th-border"
                      />
                      {online && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-th-surface" />
                      )}
                    </div>

                    <div className="flex-grow overflow-hidden">
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="font-heading font-bold text-xs text-th-text truncate max-w-[140px]">
                          {other.name}
                        </span>
                        <span className="text-[10px] text-th-text-muted font-mono">
                          {conv.lastMessageAt ? new Date(conv.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                        </span>
                      </div>

                      {conv.itemContext && (
                        <p className="text-[11px] text-th-accent-text truncate font-medium">
                          Item: {conv.itemContext.title}
                        </p>
                      )}

                      <p className="text-xs text-th-text-secondary truncate mt-0.5">
                        {conv.lastMessageText || 'Start conversation...'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Chat Feed & Controls */}
        {activeConversation ? (
          <div className="flex-grow flex flex-col bg-th-canvas/50 overflow-hidden">
            {/* Chat Header */}
            <div className="p-3.5 sm:p-4 bg-th-surface border-b border-th-border flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    activeConvIdRef.current = null;
                    leaveConversation(activeConversation._id);
                    setActiveConversation(null);
                    setSearchParams({});
                  }}
                  aria-label="Back to conversations list"
                  className="md:hidden p-1.5 text-th-text-secondary hover:text-th-text cursor-pointer shrink-0"
                >
                  <X size={20} />
                </button>

                <div className="relative shrink-0">
                  <img
                    src={recipientProfile.avatar}
                    alt={recipientProfile.name}
                    className="w-10 h-10 rounded-2xl object-cover border border-th-accent-border"
                  />
                  {isRecipientOnline && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-th-surface" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-heading font-bold text-sm text-th-text truncate">
                      {recipientProfile.name}
                    </span>
                    <ShieldCheck size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                    {isRecipientOnline ? 'Online now' : 'NeedLoop Peer'}
                  </p>
                </div>
              </div>

              {/* WebRTC Calling & More Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCall('audio')}
                  aria-label="Start WebRTC Voice Call"
                  title="Start WebRTC Voice Call"
                  className="p-2.5 rounded-xl bg-th-elevated hover:bg-th-accent text-th-text-secondary hover:text-white border border-th-border hover:border-th-accent transition-all cursor-pointer"
                >
                  <Phone size={17} />
                </button>

                <button
                  type="button"
                  onClick={() => handleCall('video')}
                  aria-label="Start WebRTC Video Call"
                  title="Start WebRTC Video Call"
                  className="p-2.5 rounded-xl bg-th-accent-soft hover:bg-th-accent text-th-accent-text hover:text-white border border-th-accent-border hover:border-th-accent transition-all cursor-pointer"
                >
                  <Video size={17} />
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowOptions(!showOptions)}
                    aria-label="More conversation options"
                    aria-expanded={showOptions}
                    className="p-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary border border-th-border transition-colors cursor-pointer"
                  >
                    <MoreVertical size={17} />
                  </button>

                  {showOptions && (
                    <div className="absolute right-0 top-12 w-48 p-2 rounded-2xl bg-th-surface border border-th-border shadow-xl z-30 space-y-1 text-xs">
                      <button
                        onClick={() => handleBlockReport('Inappropriate communication')}
                        className="w-full text-left p-2 rounded-xl text-th-text-secondary hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-2 cursor-pointer"
                      >
                        <Flag size={14} />
                        <span>Report Participant</span>
                      </button>
                      <button
                        onClick={() => handleBlockReport('Harassment or spam')}
                        className="w-full text-left p-2 rounded-xl text-th-text-secondary hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-2 cursor-pointer"
                      >
                        <UserX size={14} />
                        <span>Block User</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Item Context Banner */}
            {activeConversation.itemContext && (
              <div className="px-4 py-2.5 bg-th-elevated/80 border-b border-th-border flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <img
                    src={resolveMediaUrl(activeConversation.itemContext.image)}
                    alt=""
                    className="w-8 h-8 rounded-lg object-cover border border-th-border"
                  />
                  <div>
                    <span className="text-th-text-muted text-[10px]">Discussing Loop Item:</span>
                    <p className="font-semibold text-th-text leading-tight">
                      {activeConversation.itemContext.title}
                    </p>
                  </div>
                </div>

                <Link
                  to={`/items/${activeConversation.itemContext.id}`}
                  className="text-th-accent-text hover:underline font-bold text-[11px]"
                >
                  View Listing →
                </Link>
              </div>
            )}

            {/* Message History Feed */}
            <div className="flex-grow p-4 sm:p-6 overflow-y-auto space-y-4">
              {messages.map((msg) => {
                const isMe = String(msg.sender) === String(user?._id);

                return (
                  <div
                    key={msg._id}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-end gap-2 max-w-[80%] sm:max-w-md">
                      {!isMe && (
                        <img
                          src={recipientProfile.avatar}
                          alt=""
                          className="w-6 h-6 rounded-full object-cover shrink-0 mb-1"
                        />
                      )}

                      <div
                        className={`p-3.5 rounded-2xl text-xs leading-relaxed ${
                          isMe
                            ? 'bg-th-accent text-white rounded-br-none shadow-sm'
                            : 'bg-th-surface text-th-text border border-th-border rounded-bl-none shadow-sm'
                        }`}
                      >
                        {msg.imageUrl && (
                          <img
                            src={resolveMediaUrl(msg.imageUrl)}
                            alt="Attachment"
                            className="rounded-xl mb-2 max-h-60 w-auto object-cover border border-th-border"
                          />
                        )}
                        {msg.text && <p>{msg.text}</p>}
                      </div>
                    </div>

                    <span className="text-[10px] text-th-text-muted mt-1 font-mono px-1">
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                );
              })}

              {/* Typing indicator */}
              {isTyping && (
                <div className="flex items-center gap-2 text-xs text-th-accent-text animate-pulse pl-8">
                  <span className="w-1.5 h-1.5 rounded-full bg-th-accent" />
                  <span>{isTyping} is typing...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Message Input Bar */}
            <form onSubmit={handleSendMessage} className="p-3 sm:p-4 bg-th-surface border-t border-th-border flex items-center gap-2">
              <label aria-label="Attach image" className="p-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-th-text-secondary hover:text-th-accent-text transition-colors cursor-pointer">
                <Paperclip size={16} aria-hidden="true" />
                <input type="file" onChange={handleFileUpload} disabled={isUploading} accept="image/*" aria-label="Upload chat image attachment" className="hidden" />
              </label>

              <input
                type="text"
                value={inputText}
                onChange={handleInputChange}
                aria-label="Message text"
                placeholder={isUploading ? 'Uploading image...' : 'Type a message or discuss pickup details...'}
                className="flex-grow min-w-0 py-3 px-4 bg-th-elevated border border-th-border focus:border-th-accent rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none"
              />

              <button
                type="submit"
                disabled={!inputText.trim()}
                aria-label="Send message"
                className="p-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white transition-all shadow-sm cursor-pointer disabled:opacity-40"
              >
                <Send size={16} aria-hidden="true" />
              </button>
            </form>
          </div>
        ) : (
          <div className="hidden md:flex flex-grow items-center justify-center p-8 text-center text-xs text-th-text-muted">
            Select a conversation on the left to start messaging.
          </div>
        )}
      </div>
    </div>
  );
};
