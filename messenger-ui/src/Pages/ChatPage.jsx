import React, { useState, useRef, useEffect, useCallback, useMemo, lazy, use } from 'react';
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import Header from './components/Header';
import ChatList from './components/ChatList';
import ChatWindow from './components/ChatWindow';
import { apiFetch, GATEWAY_URL, logout } from './utils/apiClient';
import { imageLoader } from './utils/imageLoader';
import photoViewer from './utils/photoViewer';
import UserProfileModal from './components/UserProfileModal';
import GroupProfileModal from './components/GroupProfileModal';
import MyProfileManager from './components/MyProfileManager';
import ChatSearchModal from './components/ChatSearchModal';
import UserSearchModal from './components/UserSearchModal';
import CreateGroupModal from './components/CreateGroupModal';
import ConfirmationModal from './components/ConfirmationModal';
import BlackListModal from './components/BlackListModal';

import { useChatWebSocket } from '../hooks/useChatWebSocket';

import ContextMenu from './components/ContextMenu';
import {
    PinIcon,
    TrashIcon,
    ReplyIcon,
    CheckSquareIcon,
    CopyIcon,
    EditIcon,
} from './components/Icons';

import useSound from 'use-sound';
import messageSound from '../sound/message.mp3'

import './Styles/Messages.css'
import './Styles/PhotoViewer.css'
import './Styles/MyProfile.css'
import './Styles/UsersProfile.css'
import './Styles/Group.css'
import './Styles/SearchModal.css'
import './Styles/auth.css';

import DeleteMessagesConfirmationModal from './components/DeleteMessagesConfirmationModal';

const API_BASE_URL = ""

function ChatPage() {

    const [isMobile, setIsMobile] = useState(false);

    // --- Состояние ---
    const [profile, setProfile] = useState(null);
    const [user, setUser] = useState(null);
    const [activeChat, setActiveChat] = useState(null);
    const [participantCache, setParticipantCache] = useState({});
    const [notifications, setNotifications] = useState([]);
    const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

    const [replyingTo, setReplyingTo] = useState(null);
    const replyCache = useRef(new Map());

    const [isSelectionMode, setSelectionMode] = useState(false);
    const [firstSelectedMessage, setFirstSelectedMessage] = useState(null);
    const [forwardingMessages, setForwardingMessages] = useState([])

    // Состояния модальных окон
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [selectedUserProfile, setSelectedUserProfile] = useState(null);
    const [isGroupProfileOpen, setIsGroupProfileOpen] = useState(false);
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [isUserSearchOpen, setIsUserSearchOpen] = useState(false);
    const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
    const [contextMenu, setContextMenu] = useState(null);
    const [confirmConfig, setConfirmConfig] = useState({ isOpen: false, message: '', onConfirm: null });
    const [deleteMessagesConfirmConfig, setDeleteMessagesConfirmConfig] = useState({ isOpen: false, message: '', onConfirm: null, canForAll: false });
    const [isBlacklistOpen, setIsBlacklistOpen] = useState(false);

    const [isConnected, setIsConnected] = useState(false);


    // События WebSocket
    const [socketUpdates, setSocketUpdates] = useState([]);

    const [deleteEvent, setDeleteEvent] = useState(null);
    const [messageUpdateEvent, setMessageUpdateEvent] = useState(null);
    const [editingMessage, setEditingMessage] = useState(null);
    const [blacklistUpdate, setBlacklistUpdate] = useState(null);

    const chatListRef = useRef();
    const activeChatRef = useRef(null);

    const [activeChatOnline, setActiveChatOnline] = useState(null);

    const [isForbidden, setIsForbidden] = useState(false); // для групп

    const [playMessageSound] = useSound(messageSound, {
        volume: 0.5,
    });

    const chatWindowRef = useRef();

    useEffect(() => {
        activeChatRef.current = activeChat;
    }, [activeChat])

    useEffect(() => {
        const checkMobile = () => {
            const userAgentMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
            const isSmallScreen = window.innerWidth <= 768;
            setIsMobile(userAgentMobile || isSmallScreen);
        };

        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // --- Обработчики WebSocket ---
    const onMessageReceived = useCallback((newMsg) => {
        const curActive = activeChatRef.current;
        const isMsgForActive = curActive && String(curActive.chatId) === String(newMsg.chatId);

        if (newMsg.senderId !== user?.id) {
            playMessageSound();
        }

        chatListRef.current?.updateChatFromSocket(newMsg, isMsgForActive);

        if (isMsgForActive) {
            chatWindowRef.current?.addMessageFromSocket(newMsg);
        }
    }, [user, playMessageSound]);

    const onMessageRead = useCallback((messageRead) => {
        const curActive = activeChatRef.current;
        const isMsgForActive = curActive && String(curActive.chatId) === String(messageRead.chatId);
        if (isMsgForActive) {
            chatWindowRef.current?.readMessageEvent(messageRead);
        }
    }, []);

    const onMessageUpdate = useCallback((updatedMsg) => {
        if (activeChatRef.current?.chatId === updatedMsg.chatId) {
            setMessageUpdateEvent({ ...updatedMsg, _ts: Date.now() });
        }

        chatListRef.current?.updateChatFromSocket(updatedMsg, true, true);
    }, []);

    const onDeleteEvent = useCallback((info) => {
        setDeleteEvent({ ...info, _ts: Date.now() });
    }, []);

    useEffect(() => {
        const fetchInitialNotifications = async () => {
            try {
                const [list, count] = await Promise.all([
                    apiFetch('/api/notifications?page=0&size=10'),
                    apiFetch('/api/notifications/unread-count')
                ]);
                setNotifications(list || []);
                setUnreadNotificationsCount(count || 0);
            } catch (e) {
                console.error("Ошибка загрузки уведомлений", e);
            }
        };
        fetchInitialNotifications();
    }, []);

    const onNotificationReceived = useCallback((notification) => {
        console.log(notification);
        setNotifications(prev => [notification, ...prev]);
        setUnreadNotificationsCount(prev => prev + 1);
    }, []);

    const markAllNotificationsAsRead = useCallback(async () => {
        if (unreadNotificationsCount === 0) return;
        try {
            setUnreadNotificationsCount(0);
            await apiFetch('/api/notifications/read-all', { method: 'POST' });
        } catch (e) {
            console.error("Не удалось отметить уведомления прочитанными", e);
        }
    }, [unreadNotificationsCount]);

    const handleRemoveAllNotifications = async () => {
        const response = await apiFetch('/api/notifications/delete-all', {
            method: 'DELETE'
        })
        setNotifications([]);
    }

    const onUserOnlineChanged = useCallback((userOnlineDto) => {
        chatListRef.current?.updateUserOnlineStatus(userOnlineDto.userId, userOnlineDto.online);
        setActiveChatOnline(userOnlineDto);
    }, []);

    const onBlackListChanged = useCallback((msg) => {
        console.log("WebSocket blacklist event:", msg);
        setBlacklistUpdate(msg);
    }, []);


    useChatWebSocket(
        API_BASE_URL,
        onMessageReceived,
        onMessageRead,
        onDeleteEvent,
        onNotificationReceived,
        onMessageUpdate,
        onUserOnlineChanged,
        onBlackListChanged,
        isConnected,
        setIsConnected
    );

    const markMessagesAsRead = useCallback(async (messagesToRead) => {
        if (!messagesToRead.length) return;
        const chatId = messagesToRead[0].chatId;
        chatListRef.current?.decrementBadge(chatId, messagesToRead.length);

        const payload = messagesToRead.map(m => ({
            messageId: m.messageId,
            senderId: m.senderId,
            chatId: m.chatId
        }));

        try {
            await apiFetch('/api/messages/read-messages', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        } catch (e) { console.error("Ошибка при отправке прочтения", e); }
    }, []);

    const messageReadObserver = useMemo(() => new IntersectionObserver((entries) => {
        const toRead = entries
            .filter(e => e.isIntersecting)
            .map(e => {
                messageReadObserver.unobserve(e.target);
                return {
                    messageId: parseInt(e.target.dataset.messageId),
                    senderId: parseInt(e.target.dataset.senderId),
                    chatId: activeChatRef.current?.chatId
                };
            })
            .filter(m => m.chatId);

        if (toRead.length > 0) markMessagesAsRead(toRead);
    }, { threshold: 0.5 }), [markMessagesAsRead]);

    // --- Инициализация данных ---
    useEffect(() => {
        imageLoader.init(API_BASE_URL);
        photoViewer.init({ apiBaseUrl: API_BASE_URL });

        apiFetch('/api/users/me')
            .then(data => {
                setUser(data);
                setParticipantCache(prev => ({ ...prev, [data.id]: `${data.name} ${data.surname || ''}` }));
                return apiFetch(`/api/profiles/${data.id}`);
            })
            .then(profData => setProfile(profData))
            .catch(err => {
                console.error("Ошибка инициализации", err);
                logout();
            });
    }, []);

    const refreshUserData = async () => {
        try {
            const me = await apiFetch('/api/users/me');
            setUser(me);
            const profileData = await apiFetch(`/api/profiles/${me.id}`);
            setProfile(profileData);
        } catch (error) { console.error("Ошибка обновления данных:", error); }
    };

    const handleChatSelect = (chat) => {
        setActiveChat(chat);
        setSocketUpdates([]);
        setIsGroupProfileOpen(false);
        document.body.classList.add('chat-active');
    };


    const handleStartChat = async (targetUser) => {
        try {
            const chat = await apiFetch(`/api/chats/by-user/${targetUser.id}`);
            handleChatSelect(chat);
        } catch (error) {
            const pseudoChat = {
                chatId: null,
                name: `${targetUser.name} ${targetUser.surname || ''}`,
                isGroup: false,
                isNew: true,
                recipient: targetUser
            };
            handleChatSelect(pseudoChat);
        }
    };

    const openConfirm = useCallback((message, action) => {
        setConfirmConfig({
            isOpen: true,
            message: message,
            onConfirm: () => {
                action();
                setConfirmConfig(prev => ({ ...prev, isOpen: false }));
            }
        });
    }, []);

    const openDeleteAllMessagesConfirm = useCallback((message, canForAll, action) => {
        setDeleteMessagesConfirmConfig({
            isOpen: true,
            message: message,
            canForAll: canForAll,
            onConfirm: (chosenForAll) => {
                action(chosenForAll);
                setDeleteMessagesConfirmConfig(prev => ({ ...prev, isOpen: false }));
            }
        });
    }, []);

    const handleGroupCreated = (newChat) => {
        if (chatListRef.current) {
            chatListRef.current.prependChat(newChat);
        }
        handleChatSelect(newChat);
    };

    const imageObserver = useMemo(() => new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const media = entry.target;
                const fileId = media.getAttribute('data-file-id');
                if (fileId) {
                    imageLoader.getImageSrc(fileId).then(src => {
                        media.src = src;
                        media.onload = () => {
                            media.style.opacity = '1';
                            media.parentElement.querySelector('.skeleton')?.remove();
                        };
                    });
                }
                imageObserver.unobserve(media);
            }
        });
    }, { threshold: 0.1 }), []);


    const deleteMessages = async (messageIds, canForAll, messageText) => {
        openDeleteAllMessagesConfirm(messageText, canForAll, async (selectedForAllValue) => {
            const payload = {
                messagesId: messageIds,
                senderId: user.id,
                chatId: activeChat.chatId,
                forAll: selectedForAllValue // Используем значение из модалки
            };

            try {
                await apiFetch('/api/messages', {
                    method: 'DELETE',
                    body: JSON.stringify(payload)
                });

                if (!selectedForAllValue) {
                    setDeleteEvent({ messagesId: messageIds, chatId: activeChat.chatId, _ts: Date.now() });
                }
            } catch (error) {
                console.error('Ошибка при удалении сообщения:', error);
            }
        });
    };

    const deleteChat = useCallback((chatId) => {
        openConfirm(
            "Вы действительно хотите удалить этот чат? Это действие необратимо.",
            async () => {
                try {
                    await apiFetch(`/api/chats/${chatId}`, { method: 'DELETE' });
                    setActiveChat(null);
                    setContextMenu(null);
                    chatListRef.current?.removeChatFromList(chatId);
                } catch (error) {
                    alert("Не удалось удалить чат.");
                }
            }
        );
    }, [openConfirm]);

    const handleForwardMessages = useCallback((messages) => {
        setForwardingMessages(messages);
        setSelectionMode(false);
        setIsUserSearchOpen(true);
    });

    const handlePinnedChatAction = async (chat) => {
        const isPinning = !chat.pinned;
        const method = isPinning ? 'POST' : 'POST';

        const url = isPinning
            ? `/api/pinned-chats?chatId=${chat.chatId}`
            : `/api/pinned-chats/delete/${chat.chatId}`;

        try {
            await apiFetch(url, { method });

            if (chatListRef.current) {
                chatListRef.current.updateChatPinStatus({ ...chat, pinned: isPinning });
            }

        } catch (error) {
            console.error("Ошибка при изменении статуса закрепления:", error);
            alert("Не удалось изменить статус закрепления чата");
        }
    };

    const handleChatContextMenu = useCallback((e, chat) => {
        e.preventDefault();
        setContextMenu({
            x: e.clientX,
            y: e.clientY,
            options: [
                {
                    label: chat.pinned ? 'Открепить' : 'Закрепить',
                    icon: <PinIcon size={16} />,
                    action: () => handlePinnedChatAction(chat)
                },
                {
                    label: 'Удалить чат',
                    icon: <TrashIcon size={16} />,
                    danger: true,
                    action: () => deleteChat(chat.chatId)
                }
            ]
        });
    }, [deleteChat]);

    const handleMessageContextMenu = useCallback((e, msg) => {
        e.preventDefault();
        e.stopPropagation();

        const isSentByMe = msg.senderId === user?.id;

        const options = [];

        options.push({ label: 'Ответить', icon: <ReplyIcon size={16} />, action: () => setReplyingTo(msg) });
        options.push({ label: 'Выделить', icon: <CheckSquareIcon size={16} />, action: () => { setSelectionMode(true); setFirstSelectedMessage(msg) } });

        if (msg.content) {
            options.push({
                label: 'Копировать текст',
                icon: <CopyIcon size={16} />,
                action: () => {
                    navigator.clipboard.writeText(msg.content)
                        .then(() => {
                            toast.success("Текст скопирован");
                        })
                        .catch(err => {
                            toast.error("Ошибка при копировании текста");
                        });
                }
            });
        }

        if (isSentByMe && msg.type === 'TEXT') {
            options.push({
                label: 'Изменить',
                icon: <EditIcon size={16} />,
                action: () => setEditingMessage(msg)
            });
        }

        options.push({
            label: 'Удалить у себя',
            icon: <TrashIcon size={16} />,
            danger: true,
            action: () => deleteMessages([msg.id], false, 'Вы действительно хотите удалить это сообщение? Это действие необратимо.')
        });


        if (isSentByMe) {
            options.push({
                label: 'Удалить у всех',
                icon: <TrashIcon size={16} />,
                danger: true,
                action: () => deleteMessages([msg.id], true, 'Вы действительно хотите удалить это сообщение? Это действие необратимо.')
            });
        }



        setContextMenu({ x: e.clientX, y: e.clientY, options });
    }, [user, deleteMessages]);


    const handleCurrentUserProfileClose = useCallback(() => {
        setIsProfileOpen(false);
    }, []);

    const handleUserProfileClose = useCallback(() => {
        setSelectedUserProfile(false)
    }, []);

    const handleCreateGroupModalClose = useCallback(() => {
        setIsCreateGroupOpen(false);
    }, [])

    const handleUserSearchClose = useCallback(() => {
        setIsUserSearchOpen(false)
    }, [])

    const handleChatSearchClose = useCallback(() => {
        setIsSearchOpen(false)
    }, [])

    const handleGroupProfileClose = useCallback(() => {
        setIsGroupProfileOpen(false)
    }, [])

    const handleChatWindowClose = useCallback(() => {
        setActiveChat(null);
        document.body.classList.remove('chat-active');
    }, []);

    const clearSocketUpdates = useCallback(() => {
        setSocketUpdates([]);
    }, []);

    return (
        <div className="container">
            <Header
                userData={user}
                onLogout={logout}
                onSearchClick={() => setIsUserSearchOpen(true)}
                onCreateGroupClick={() => setIsCreateGroupOpen(true)}
                onProfileClick={() => setIsProfileOpen(true)}
                avatarId={profile?.avatarId}
                notifications={notifications}
                unreadCount={unreadNotificationsCount}
                onNotificationOpen={markAllNotificationsAsRead}
                onDeleteAllNotificationsClick={handleRemoveAllNotifications}
                isConnected={isConnected}
                onBlacklistClick={() => setIsBlacklistOpen(true)}
            />

            <main className="chat-wrapper">
                <ChatList
                    activeChatId={activeChat?.chatId}
                    onChatSelect={handleChatSelect}
                    ref={chatListRef}
                    onContextMenu={handleChatContextMenu}
                    currentUserId={user?.id}
                />

                <ChatWindow
                    ref={chatWindowRef}
                    activeChat={activeChat}
                    currentUserId={user?.id}
                    participantCache={participantCache}
                    imageObserver={imageObserver}
                    photoViewer={photoViewer}
                    messageReadObserver={messageReadObserver}
                    onBack={handleChatWindowClose}
                    onOpenProfile={(id, chatId, name) => setSelectedUserProfile({ id, chatId, name })}
                    onOpenGroupProfile={() => setIsGroupProfileOpen(true)}
                    onOpenSearch={() => setIsSearchOpen(true)}
                    socketUpdates={socketUpdates}
                    deleteEvent={deleteEvent}
                    apiBaseUrl={API_BASE_URL}
                    onMessageContextMenu={handleMessageContextMenu}
                    onChatCreated={handleGroupCreated}
                    messageUpdateEvent={messageUpdateEvent}
                    editingMessage={editingMessage}
                    setEditingMessage={setEditingMessage}
                    deleteMessages={deleteMessages}

                    replyingTo={replyingTo}
                    setReplyingTo={setReplyingTo}
                    replyCache={replyCache.current}

                    firstSelectedMessage={firstSelectedMessage}
                    setFirstSelectedMessage={setFirstSelectedMessage}
                    isSelectionMode={isSelectionMode}
                    setSelectionMode={setSelectionMode}

                    forwardingMessages={forwardingMessages}
                    setForwardingMessages={setForwardingMessages}
                    onForwardMessages={handleForwardMessages}
                    userOnlineChanged={activeChatOnline}
                    clearSocketUpdates={clearSocketUpdates}
                    blacklistUpdate={blacklistUpdate}

                    isForbidden={isForbidden}
                    setIsForbidden={setIsForbidden}
                    isMobile={isMobile}
                    onSearchUsersClick={() => setIsUserSearchOpen(true)}
                    onCreateGroupClick={() => setIsCreateGroupOpen(true)}

                />

                {/* Модальные окна */}
                <MyProfileManager
                    isOpen={isProfileOpen}
                    onClose={handleCurrentUserProfileClose}
                    userData={user}
                    onUserDataUpdate={refreshUserData}
                    onOpenConfirm={openConfirm}
                />

                <UserProfileModal
                    isOpen={!!selectedUserProfile}
                    onClose={handleUserProfileClose}
                    {...selectedUserProfile}
                    imageObserver={imageObserver}
                    currentUserId={user?.id}
                    blacklistUpdate={blacklistUpdate}
                />

                <GroupProfileModal
                    isOpen={isGroupProfileOpen}
                    onClose={handleGroupProfileClose}
                    onCloseChat={() => setActiveChat(null)}
                    chatId={activeChat?.chatId}
                    chatName={activeChat?.name}
                    currentUserId={user?.id}
                    imageObserver={imageObserver}
                    onOpenUserProfile={(p) => setSelectedUserProfile({ id: p.id, chatId: null, name: `${p.name} ${p.surname}` })}
                    onOpenConfirm={openConfirm}
                    participantCache={participantCache}
                    setIsForbidden={setIsForbidden}
                />

                <ChatSearchModal
                    isOpen={isSearchOpen}
                    onClose={handleChatSearchClose}
                    chatId={activeChat?.chatId}
                    participantCache={participantCache}
                />

                <UserSearchModal
                    currentUserId={user?.id}
                    isOpen={isUserSearchOpen}
                    onClose={handleUserSearchClose}
                    onUserSelect={handleStartChat}
                />

                <CreateGroupModal
                    isOpen={isCreateGroupOpen}
                    onClose={handleCreateGroupModalClose}
                    onGroupCreated={handleGroupCreated}
                />

                {contextMenu && (
                    <ContextMenu
                        x={contextMenu.x}
                        y={contextMenu.y}
                        options={contextMenu.options}
                        onClose={() => setContextMenu(null)} // Очищаем состояние
                    />
                )}

                <ConfirmationModal
                    isOpen={confirmConfig.isOpen}
                    message={confirmConfig.message}
                    onConfirm={confirmConfig.onConfirm}
                    onCancel={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
                />

                <DeleteMessagesConfirmationModal
                    isOpen={deleteMessagesConfirmConfig.isOpen}
                    message={deleteMessagesConfirmConfig.message}
                    onConfirm={deleteMessagesConfirmConfig.onConfirm}
                    forAll={deleteMessagesConfirmConfig.canForAll}
                    onCancel={() => setDeleteMessagesConfirmConfig(prev => ({ ...prev, isOpen: false }))}
                />

                <BlackListModal
                    isOpen={isBlacklistOpen}
                    onClose={() => setIsBlacklistOpen(false)}
                    currentUserId={user?.id}
                    onUserSelect={(blockedUser) => {
                        setIsBlacklistOpen(false);
                        handleStartChat(blockedUser);
                    }}
                />

                <ToastContainer
                    position="top-right"
                    autoClose={3000}
                    theme="colored"
                />
            </main>
        </div>
    );
}

export default ChatPage;