import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, forwardRef, useLayoutEffect } from 'react';
import { apiFetch } from '../utils/apiClient';
import Message from './Message';
import { generateTempId, isDocumentType } from '../utils/messageUtils';
import { isSameDay, formatDateDivider } from '../utils/dateUtils';
import defaultProfileImage from '../images/profile-default.png';
import { imageLoader } from '../utils/imageLoader';
import {
    SearchIcon,
    PlusIcon,
    CloseIcon,
    TrashIcon,
    ForwardIcon,
    ReplyIcon,
    EditIcon,
    UsersIcon,
    FileTextIcon,
    PaperclipIcon,
    SendIcon,
    SparklesIcon,
    LockIcon,
    MessageSquareIcon,
    ChevronLeftIcon,
    UploadCloudIcon,
} from './Icons';

const PAGE_SIZE = 50;

const ChatWindow = forwardRef(({
    activeChat,
    currentUserId,
    participantCache,
    imageObserver,
    messageReadObserver,
    photoViewer,
    onOpenProfile,
    onBack,
    onOpenGroupProfile,
    onOpenSearch,
    onMessageContextMenu,
    socketUpdates,
    deleteEvent,
    onChatCreated,
    messageUpdateEvent,
    editingMessage,
    setEditingMessage,
    deleteMessages,
    replyingTo,
    setReplyingTo,
    replyCache,
    onForwardMessages,
    firstSelectedMessage,
    setFirstSelectedMessage,
    isSelectionMode,
    setSelectionMode,
    forwardingMessages,
    setForwardingMessages,
    userOnlineChanged,
    blacklistUpdate,
    clearSocketUpdates,
    isForbidden,
    setIsForbidden,
    isMobile,
    onSearchUsersClick,
    onCreateGroupClick
}, ref) => {
    const [messages, setMessages] = useState([]);
    const [page, setPage] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [isLoading, setIsLoading] = useState(false);
    const [chatDetails, setChatDetails] = useState({ title: 'Загрузка...', isGroup: false });
    const [recipientId, setRecipientId] = useState(null);

    const [avatar, setAvatar] = useState(defaultProfileImage);
    const [user, setUser] = useState(null);

    const [inputText, setInputText] = useState('');
    const [pendingFiles, setPendingFiles] = useState([]);

    const fileInputRef = useRef(null);
    const scrollContainerRef = useRef(null);
    const prevScrollHeightRef = useRef(0);
    const isInitialLoad = useRef(true);

    const inputTextRef = useRef(null);

    const [selectedMessages, setSelectedMessages] = useState([]);

    const [isBlockedByEither, setIsBlockedByEither] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const dragCounterRef = useRef(0);

    const fetchMessages = useCallback(async (chatId, pageNum, signal) => {
        try {
            const data = await apiFetch(`/api/messages?chatId=${chatId}&page=${pageNum}&pageSize=${PAGE_SIZE}`, { signal });
            const hasMoreData = Array.isArray(data) && data.length === PAGE_SIZE;
            return { fetchedMessages: data || [], hasMoreData };
        } catch (error) {
            if (error.name !== 'AbortError') console.error('Ошибка загрузки сообщений:', error);
            return { fetchedMessages: [], hasMoreData: false };
        }
    }, []);

    useImperativeHandle(ref, () => ({
        addMessageFromSocket(newMsg) {
            setMessages(prev => {
                if (newMsg.id && prev.some(m => m.id === newMsg.id)) {
                    return prev;
                }

                if (newMsg.tempId && prev.some(m => m.tempId === newMsg.tempId)) {
                    return prev.map(m => m.tempId === newMsg.tempId ? newMsg : m);
                }

                return [...prev, newMsg];
            });

            setTimeout(() => {
                if (scrollContainerRef.current) {
                    scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
                }
            }, 50);
        },
        readMessageEvent(readMsg) {
            const idsToUpdate = new Set(readMsg.messageIds);

            setMessages(prev => prev.map(m => {
                if (idsToUpdate.has(m.id)) {
                    return { ...m, read: true };
                }
                // 3. Если не совпало, возвращаем старое сообщение без изменений
                return m;
            }));
        }
    }));

    useEffect(() => {
        if (!window.visualViewport) return;

        const handleResize = () => {
            const viewport = window.visualViewport;
            // Устанавливаем высоту всего приложения равной видимой части
            document.documentElement.style.setProperty('--vv-height', `${viewport.height}px`);

            // Автоматическая прокрутка вниз при открытии клавиатуры (опционально)
            if (document.activeElement.tagName === 'TEXTAREA') {
                setTimeout(() => {
                    scrollContainerRef.current?.scrollTo({
                        top: scrollContainerRef.current.scrollHeight,
                        behavior: 'smooth'
                    });
                }, 300);
            }
        };

        window.visualViewport.addEventListener('resize', handleResize);
        window.visualViewport.addEventListener('scroll', handleResize); // Для iOS

        return () => {
            window.visualViewport.removeEventListener('resize', handleResize);
            window.visualViewport.removeEventListener('scroll', handleResize);
        };
    }, []);

    useEffect(() => {
        if (!activeChat) return;
        const controller = new AbortController();
        const { signal } = controller;

        const initChat = async () => {
            setMessages([]);
            setPage(0);
            setHasMore(true);
            isInitialLoad.current = true;
            setIsForbidden(false);
            setInputText('');
            setIsLoading(true);

            setIsBlockedByEither(false);

            if (activeChat.isNew) {
                const fullName = `${activeChat.recipient.name} ${activeChat.recipient.surname}`;
                setChatDetails({ title: fullName, isGroup: false });
                setRecipientId(activeChat.recipient.id);
                participantCache[activeChat.recipient.id] = fullName;

                setHasMore(false);

                try {
                    const blockCheck = await apiFetch(`/api/users/black-list/is_blocked_chat?targetUserId=${activeChat.recipient.id}`, {
                        method: 'POST',
                        signal
                    });
                    if (!signal.aborted) {
                        setIsBlockedByEither(blockCheck?.isBlocked || false);
                    }
                } catch (e) {
                    if (!signal.aborted) console.error("Ошибка проверки ЧС для нового чата:", e);
                }

                setIsLoading(false);
                return;
            }

            try {
                const promises = [
                    activeChat.group
                        ? Promise.resolve(null)
                        : apiFetch(`/api/chats/find-recipient-by-private-chat-id/${activeChat.chatId}`, { signal }),

                    apiFetch(`/api/chats/${activeChat.chatId}/participants`, { signal }),
                    fetchMessages(activeChat.chatId, 0, signal)
                ];

                const [recipient, participantsDto, msgData] = await Promise.all(promises);

                if (signal.aborted) return;

                participantsDto.participants.forEach(p => {
                    participantCache[p.id] = `${p.name} ${p.surname}`;
                });

                if (activeChat.group) {
                    setChatDetails({ title: activeChat.name, isGroup: true });
                } else if (recipient) {
                    setUser(recipient);
                    setChatDetails({ title: `${recipient.name} ${recipient.surname}`, isGroup: false });
                    setRecipientId(recipient.id);
                }

                if (participantsDto.removed) {
                    setIsForbidden(true);
                }

                setMessages(msgData.fetchedMessages);
                setHasMore(msgData.hasMoreData);
                setPage(1);

                if (recipient?.id) {
                    const blockCheck = await apiFetch(`/api/users/black-list/is_blocked_chat?targetUserId=${recipient.id}`, {
                        signal
                    });
                    if (!signal.aborted) {
                        setIsBlockedByEither(blockCheck?.isBlocked || false);
                    }
                }

            } catch (error) {
                if (signal.aborted) return;
                console.error('Ошибка инициализации чата:', error);
                setIsForbidden(true);
                setChatDetails({ title: 'Ошибка', isGroup: false });
                setInputText('Произошла ошибка при загрузке чата');
            } finally {
                if (!signal.aborted) setIsLoading(false);
            }
        };

        initChat();
        return () => controller.abort();
    }, [activeChat, fetchMessages]);

    useLayoutEffect(() => {
        const container = scrollContainerRef.current;
        if (!container || messages.length === 0) return;

        if (prevScrollHeightRef.current > 0) {
            // Загрузка старых сообщений - сохраняем позицию
            const heightDifference = container.scrollHeight - prevScrollHeightRef.current;
            const originalOverflow = container.style.overflowY;

            container.style.overflowY = 'hidden';
            container.scrollTop = heightDifference;
            container.style.overflowY = originalOverflow || 'auto';
            prevScrollHeightRef.current = 0;
        }
        else if (isInitialLoad.current) {
            // Первая загрузка чата - используем requestAnimationFrame для гарантии рендеринга
            requestAnimationFrame(() => {
                const firstUnread = messages.find(m => !m.read && m.senderId !== currentUserId);

                if (firstUnread) {
                    const element = container.querySelector(`[data-message-id="${firstUnread.id}"]`);
                    if (element) {
                        container.scrollTop = element.offsetTop - (container.clientHeight / 4);
                    } else {
                        container.scrollTop = container.scrollHeight;
                    }
                } else {
                    container.scrollTop = container.scrollHeight;
                }

                isInitialLoad.current = false;

                // Дополнительная прокрутка через 100мс на случай медленного рендеринга
                setTimeout(() => {
                    if (container.scrollTop < container.scrollHeight - container.clientHeight - 100) {
                        container.scrollTop = container.scrollHeight;
                    }
                }, 100);
            });
        }
    }, [messages, currentUserId]);

    // РедактированиеuseLayout
    useEffect(() => {
        if (editingMessage) {
            setInputText(editingMessage.content);
            inputTextRef.current?.focus();
        }
    }, [editingMessage]);

    // Автомасштабирование
    useEffect(() => {
        const textarea = inputTextRef.current;
        if (textarea) {
            textarea.style.height = 'auto';
            textarea.style.height = `${textarea.scrollHeight}px`;
        }
    }, [inputText]);

    useEffect(() => {
        if (!blacklistUpdate || !activeChat) return;

        // Определяем ID собеседника в текущем приватном чате
        const targetId = activeChat.isNew ? activeChat.recipient?.id : recipientId;

        if (targetId) {
            const isCurrentUserInvolved = Number(blacklistUpdate.currentUser) === Number(currentUserId);
            const isTargetUserInvolved = Number(blacklistUpdate.targetUser) === Number(currentUserId);
            const isPeerInvolved = Number(blacklistUpdate.currentUser) === Number(targetId) || Number(blacklistUpdate.targetUser) === Number(targetId);

            // Если пришедшее событие ЧС касается участников текущего чата
            if ((isCurrentUserInvolved || isTargetUserInvolved) && isPeerInvolved) {
                if (blacklistUpdate.lock) {
                    // 1. Если произошло действие БЛОКИРОВКИ, то чат точно закрыт (запрос делать не нужно)
                    setIsBlockedByEither(true);
                } else {
                    // 2. Если произошла РАЗБЛОКИРОВКА, запрашиваем у сервера актуальное состояние ЧС
                    let isMounted = true;

                    const checkChatBlockStatus = async () => {
                        try {
                            const response = await apiFetch(`/api/users/black-list/is_blocked_chat?targetUserId=${targetId}`);
                            if (isMounted) {
                                setIsBlockedByEither(response?.isBlocked || false);
                            }
                        } catch (error) {
                            console.error("Ошибка при проверке ЧС после события разблокировки:", error);
                        }
                    };

                    checkChatBlockStatus();

                    // Очистка эффекта для предотвращения race conditions при быстрой отправке событий
                    return () => {
                        isMounted = false;
                    };
                }
            }
        }
    }, [blacklistUpdate, activeChat, recipientId, currentUserId]);

    const cancelEdit = () => {
        setEditingMessage(null);
        setInputText('');
    };

    const handleScroll = async (e) => {
        const container = e.currentTarget;
        if (container.scrollTop < 100 && hasMore && !isLoading && activeChat) {
            prevScrollHeightRef.current = container.scrollHeight;
            setIsLoading(true);

            const { fetchedMessages, hasMoreData } = await fetchMessages(activeChat.chatId, page);

            if (fetchedMessages.length > 0) {
                setMessages(prev => [...fetchedMessages, ...prev]);
                setPage(p => p + 1);
                setHasMore(hasMoreData);
            } else {
                setHasMore(false);
            }
            setIsLoading(false);
        }
    };

    //WebSocket---------------------------------------------------------

    useEffect(() => {
        if (!activeChat || !socketUpdates || socketUpdates.length === 0) return;

        setMessages(prev => {
            let nextMessages = [...prev];
            let hasChanges = false;

            socketUpdates.forEach(update => {
                if (update.chatId !== activeChat.chatId) return;

                if (update.tempId && nextMessages.some(m => m.tempId === update.tempId)) {
                    nextMessages = nextMessages.map(m => m.tempId === update.tempId ? update : m);
                    hasChanges = true;
                } else if (!nextMessages.some(m => m.id === update.id)) {
                    nextMessages.push(update);
                    hasChanges = true;
                }
            });

            return hasChanges ? nextMessages : prev;
        });

        setTimeout(() => {
            if (scrollContainerRef.current)
                scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }, 50);

        clearSocketUpdates();

    }, [socketUpdates, activeChat, clearSocketUpdates]);


    useEffect(() => {
        if (messageUpdateEvent && activeChat && messageUpdateEvent.chatId === activeChat.chatId) {
            setMessages(prev => prev.map(message => {
                if (message.id === messageUpdateEvent.id) {
                    return messageUpdateEvent;
                }
                return message;
            }));
        }
    }, [messageUpdateEvent, activeChat?.chatId]);

    useEffect(() => {
        if (!activeChat || !deleteEvent) return;

        if (deleteEvent.chatId === activeChat.chatId) {
            setMessages(prev => prev.filter(m => !deleteEvent.messagesId.includes(m.id)));
        }
    }, [deleteEvent, activeChat]);


    useEffect(() => {
        if (!userOnlineChanged) return;

        setUser(prev => {
            if (!prev || prev.id !== userOnlineChanged.userId) return prev;

            return {
                ...prev,
                online: userOnlineChanged.online
            };
        });

    }, [userOnlineChanged]);

    //Отправка сообщения ------------------------------------------------
    // --- Логика выбора файлов ---
    const addFilesToPending = useCallback((fileList) => {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;
        const newPending = files.map(file => ({
            file,
            tempId: generateTempId(),
            isAnalysed: false,
            previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null
        }));
        setPendingFiles(prev => [...prev, ...newPending]);
    }, []);

    const handleFileSelect = (e) => {
        addFilesToPending(e.target.files);
        e.target.value = '';
    };

    const handleDragEnter = (e) => {
        if (isForbidden || isBlockedByEither) return;
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current += 1;
        if (e.dataTransfer?.items?.length > 0) {
            setIsDragging(true);
        }
    };

    const handleDragOver = (e) => {
        if (isForbidden || isBlockedByEither) return;
        e.preventDefault();
        e.stopPropagation();
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current -= 1;
        if (dragCounterRef.current <= 0) {
            dragCounterRef.current = 0;
            setIsDragging(false);
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current = 0;
        setIsDragging(false);
        if (isForbidden || isBlockedByEither) return;
        if (e.dataTransfer?.files?.length > 0) {
            addFilesToPending(e.dataTransfer.files);
        }
    };


    const removeFile = (tempId) => {
        setPendingFiles(prev => {
            const filtered = prev.filter(f => f.tempId !== tempId);
            // Важно освобождать память от URL.createObjectURL
            const removed = prev.find(f => f.tempId === tempId);
            if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
            return filtered;
        });
    };

    const toggleAnalyse = (tempId) => {
        setPendingFiles(prev => prev.map(f =>
            f.tempId === tempId ? { ...f, isAnalysed: !f.isAnalysed } : f
        ));
    };

    // --- ОТПРАВКА СООБЩЕНИЯ ---
    const handleFormSubmit = async (e) => {

        e.preventDefault();

        if (isForbidden || isBlockedByEither) return;

        const content = inputText.trim();
        const filesToSend = [...pendingFiles];
        if (!content && filesToSend.length === 0 && forwardingMessages.length === 0) return;

        const tempId = generateTempId();

        let currentChatId = activeChat.chatId;
        const isNewChat = activeChat.isNew;

        if (editingMessage) {
            try {
                const payload = {
                    content: content,
                    chatId: activeChat.chatId
                };

                await apiFetch(`/api/messages/${editingMessage.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify(payload)
                });

                setEditingMessage(null);
                setInputText('');

            } catch (error) {
                console.error('Ошибка при обновлении:', error);
                alert("Не удалось сохранить изменения");
            }
        } else {
            try {
                if (isNewChat) {
                    const createdChat = await apiFetch(`/api/chats/private/${activeChat.recipient.id}`, {
                        method: 'POST'
                    });

                    currentChatId = createdChat.chatId;

                    if (onChatCreated) {
                        onChatCreated(createdChat);
                    }

                    activeChat.isNew = false;
                    activeChat.chatId = currentChatId;
                }

                // 2. Оптимистичное обновление UI
                if (content || filesToSend.length > 0) {
                    const optimisticMsg = {
                        optimistic: true,
                        tempId: tempId,
                        chatId: currentChatId,
                        senderId: currentUserId,
                        content: content,
                        createdAt: new Date().toISOString(),
                        updatedAt: null,
                        isPending: true,
                        attachments: filesToSend.map(f => ({
                            fileId: f.tempId,
                            fileName: f.file.name,
                            mimeType: f.file.type,
                            localUrl: f.previewUrl
                        }))
                    };
                    setMessages(prev => [...prev, optimisticMsg]);
                }
                setInputText('');
                setPendingFiles([]);

                setTimeout(() => {
                    if (scrollContainerRef.current)
                        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
                }, 50);

                const uploadedAttachments = [];
                for (const item of filesToSend) {
                    try {
                        const data = await apiFetch('/api/media-storage/upload-url', {
                            method: 'POST',
                            body: JSON.stringify({ fileName: item.file.name, contentType: item.file.type })
                        });

                        const s3Response = await fetch(data.uploadUrl, {
                            method: "PUT",
                            headers: { "Content-Type": item.file.type },
                            body: item.file
                        });

                        if (!s3Response.ok) throw new Error(`S3 upload failed for ${item.file.name}`);

                        const fileMetadata = {
                            path: data.key,
                            filename: item.file.name,
                            chatId: currentChatId,
                            securityType: 'private'
                        };

                        const savedFile = await apiFetch('/api/files', {
                            method: 'POST',
                            body: JSON.stringify(fileMetadata)
                        });


                        if (item.isAnalysed) {
                            apiFetch('/api/analysis', {
                                method: 'POST',
                                body: JSON.stringify({
                                    key: data.key,
                                    fileId: savedFile.id,
                                    chatId: currentChatId,
                                    fileName: item.file.name
                                })
                            }).catch(e => console.error("Analysis trigger failed", e));
                        }

                        uploadedAttachments.push({
                            fileId: savedFile.id,
                            mimeType: item.file.type,
                            fileName: item.file.name,
                            hasAnalysis: item.isAnalysed
                        });
                    } catch (fileErr) {
                        console.error(`Error processing file ${item.file.name}:`, fileErr);
                        throw fileErr;
                    }
                }

                const messagePayload = {
                    chatId: currentChatId,
                    content: content,
                    attachments: uploadedAttachments,
                    tempId: tempId,
                    replyMessageId: replyingTo?.id || null
                };

                const forwardedMessagesIds = forwardingMessages.map((msg) => msg.id);
                if (forwardedMessagesIds.length > 0) {
                    const request = {
                        chatMessage: messagePayload,
                        forwardedMessagesIds: forwardedMessagesIds,
                    };

                    const responseData = await apiFetch(`/api/messages/forward`, {
                        method: 'POST',
                        body: JSON.stringify(request)
                    });

                    setMessages(prev => {
                        const optimisticIndex = prev.findIndex(m => m.tempId === tempId);

                        if (optimisticIndex !== -1) {
                            const newMessages = [...prev];
                            newMessages.splice(optimisticIndex, 1, ...responseData);
                            return newMessages;
                        }

                        return [...prev, ...responseData];
                    });

                    setForwardingMessages([]);
                } else {
                    const messageResponse = await apiFetch('/api/messages', {
                        method: 'POST',
                        body: JSON.stringify(messagePayload)
                    });

                    setMessages(prev => prev.map(m =>
                        m.tempId === tempId ? messageResponse : m
                    ));
                }
                setReplyingTo(null)

            } catch (err) {
                let errorMsg = "Не удалось отправить сообщение";
                if (err && typeof err === 'object') {

                } else if (typeof err === 'string') {
                    errorMsg = err;
                }

                setMessages(prev => prev.map(m =>
                    m.tempId === tempId ? {
                        ...m,
                        isError: true,
                        isPending: false,
                        errorMessage: errorMsg
                    } : m
                ));
            }
        }
    };

    useEffect(() => {
        if (replyingTo) {
            inputTextRef.current?.focus();
        }
    }, [replyingTo])

    // Выделение и пересылка
    useEffect(() => {
        if (firstSelectedMessage) {
            setSelectedMessages([firstSelectedMessage]);
        }
    }, [firstSelectedMessage]);

    const toggleMessageSelection = (message) => {
        setSelectedMessages(prev => {
            const isAlreadySelected = prev.some(m => m.id === message.id);
            if (isAlreadySelected) {
                return prev.filter(m => m.id !== message.id);
            }
            return [...prev, message];
        });
    };

    const clearSelection = () => {
        setSelectedMessages([]);
        setSelectionMode(false);
        setFirstSelectedMessage(null)
    };

    const deleteMessageGroup = async (messages) => {
        let forAll = true;
        messages.forEach(message => {
            if (message.senderId !== currentUserId) {
                forAll = false;
            }
        })
        const messagesIds = messages.map(message => message.id)
        deleteMessages(messagesIds, forAll, 'Вы действительно хотите удалить выбранные сообщения? Это действие необратимо.');
        clearSelection();
    }

    const handleForwardClick = () => {
        if (onForwardMessages && selectedMessages.length > 0) {
            onForwardMessages(selectedMessages);
            clearSelection();
        }
    };

    useEffect(() => {
        if (replyingTo || (forwardingMessages && forwardingMessages.length > 0)) {
            inputTextRef.current?.focus();
        }
    }, [replyingTo, forwardingMessages]);

    useEffect(() => {
        if (user) {
            apiFetch(`/api/profiles/images/user-avatar/${user.id}`).then(id => {
                if (id) {
                    imageLoader.getImageSrc(id)
                        .then(setAvatar)
                } else {
                    setAvatar(defaultProfileImage)
                }
            }).catch(() => {
            });
        }
    }, [user])

    const handleOnButtonClickEvent = (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            if (!isMobile) {
                event.preventDefault();
                handleFormSubmit(event);
            }
        }
    }

    if (!activeChat) {
        return (
            <section className="chat-window">
                <div className="chat-empty-state">
                    <div className="chat-empty-icon">
                        <MessageSquareIcon size={36} />
                    </div>
                    <h3>Выберите чат</h3>
                    <p>Выберите существующий диалог слева или начните новую переписку.</p>
                    <div className="chat-empty-actions">
                        {onSearchUsersClick && (
                            <button type="button" className="chat-empty-btn primary" onClick={onSearchUsersClick}>
                                <SearchIcon size={16} />
                                <span>Найти собеседника</span>
                            </button>
                        )}
                        {onCreateGroupClick && (
                            <button type="button" className="chat-empty-btn" onClick={onCreateGroupClick}>
                                <PlusIcon size={16} />
                                <span>Создать группу</span>
                            </button>
                        )}
                    </div>
                </div>
            </section>
        );
    }

    return (
        <section
            id="chatWindow"
            className="chat-window"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            {isDragging && (
                <div className="chat-drop-overlay">
                    <UploadCloudIcon size={40} />
                    <span>Отпустите файлы, чтобы прикрепить их</span>
                </div>
            )}

            <div className="chat-window__header">
                {isSelectionMode ? (
                    <div className="selection-header-wrapper">
                        <button className="header-icon-btn" onClick={clearSelection} title="Отменить выделение">
                            <CloseIcon size={20} />
                        </button>
                        <span className="selection-count">Выбрано: {selectedMessages.length}</span>
                        <div className="selection-actions">
                            <button className="header-icon-btn" onClick={() => deleteMessageGroup(selectedMessages)} title="Удалить">
                                <TrashIcon size={19} />
                            </button>
                            <button className="header-icon-btn" onClick={handleForwardClick} title="Переслать">
                                <ForwardIcon size={19} />
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="chat-header-left">
                            <button className="header-icon-btn mobile-back-btn" onClick={onBack} title="Назад к чатам">
                                <ChevronLeftIcon size={22} />
                            </button>

                            {!chatDetails.isGroup ? (
                                <div className="header-user-item"
                                    onClick={() => onOpenProfile(recipientId, activeChat.chatId, chatDetails.title)}>
                                    <div className="avatar-container">
                                        <img className="header-user-avatar" src={avatar} alt="" />
                                        {user?.online && (
                                            <span className="online-status-dot" />
                                        )}
                                    </div>
                                    <div className="header-user-info">
                                        <span className="header-user-name">{user?.name} {user?.surname}</span>
                                        <span className={`header-user-username ${user?.online ? 'header-user-status-online' : ''}`}>
                                            {user?.online ? 'в сети' : (user?.username ? `@${user.username}` : '')}
                                        </span>
                                    </div>
                                </div>
                            ) : (
                                <div className="header-user-item" onClick={onOpenGroupProfile}>
                                    <div className="header-group-avatar">
                                        <UsersIcon size={20} />
                                    </div>
                                    <div className="header-user-info">
                                        <span className="header-user-name">{chatDetails.title}</span>
                                        <span className="header-user-username">Информация о группе</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="chat-header-actions">
                            <button className="header-icon-btn" onClick={onOpenSearch} title="Поиск в чате">
                                <SearchIcon size={19} />
                            </button>
                            {chatDetails.isGroup && (
                                <button className="header-icon-btn" onClick={onOpenGroupProfile} title="Участники и вложения">
                                    <UsersIcon size={19} />
                                </button>
                            )}
                            <button className="header-icon-btn desktop-close-btn" onClick={onBack} title="Закрыть чат">
                                <CloseIcon size={20} />
                            </button>
                        </div>
                    </>
                )}
            </div>

            <div
                id="messages"
                className="messages"
                ref={scrollContainerRef}
                onScroll={handleScroll}
                style={{ overflowAnchor: 'none' }}
            >
                {messages.map((msg, index) => {
                    const prevMsg = index > 0 ? messages[index - 1] : null;
                    const showDateDivider = msg.createdAt && (!prevMsg?.createdAt || !isSameDay(prevMsg.createdAt, msg.createdAt));

                    return (
                        <React.Fragment key={msg.id || msg.tempId || index}>
                            {showDateDivider && (
                                <div className="date-divider">
                                    {formatDateDivider(msg.createdAt)}
                                </div>
                            )}
                            <Message
                                msg={msg}
                                isSentByMe={msg.senderId === currentUserId}
                                isGroup={chatDetails.isGroup}
                                participantCache={participantCache}
                                messageReadObserver={messageReadObserver}
                                imageObserver={imageObserver}
                                onOpenProfile={onOpenProfile}
                                photoViewer={photoViewer}
                                onContextMenu={onMessageContextMenu}
                                allMessages={messages}
                                replyCache={replyCache}
                                isSelected={selectedMessages.some(m => m.id === msg.id)}
                                selectionMode={isSelectionMode}
                                onSelect={() => toggleMessageSelection(msg)}
                                setReplyingTo={setReplyingTo}
                            />
                        </React.Fragment>
                    );
                })}
            </div>

            {/* ПРЕВЬЮ ВЛОЖЕНИЙ */}
            {!isForbidden && !isBlockedByEither && pendingFiles.length > 0 && (
                <div className="attachment-preview-container">
                    {pendingFiles.map(f => (
                        <div key={f.tempId}
                            className={`attachment-preview-item ${f.previewUrl ? 'is-image' : 'is-file'}`}>
                            {f.previewUrl ? (
                                <img src={f.previewUrl} alt="" />
                            ) : (
                                <div className="file-preview-info">
                                    <span className="file-icon">
                                        <FileTextIcon size={18} />
                                    </span>
                                    <span className="file-preview-name" title={f.file.name}>{f.file.name}</span>
                                </div>
                            )}

                            {isDocumentType(f.file.type) && (
                                <button
                                    type="button"
                                    className={`ai-toggle-pill ${f.isAnalysed ? 'active' : ''}`}
                                    onClick={() => toggleAnalyse(f.tempId)}
                                    title="Проанализировать содержимое документа с помощью ИИ"
                                >
                                    <SparklesIcon size={13} />
                                    <span>{f.isAnalysed ? 'AI-анализ включён' : 'AI-анализ'}</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className="remove-attachment-btn"
                                onClick={() => removeFile(f.tempId)}
                                title="Удалить вложение"
                            >
                                <CloseIcon size={12} />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {editingMessage && (
                <div className="edit-message-bar">
                    <div className="edit-bar-icon">
                        <EditIcon size={17} />
                    </div>
                    <div className="edit-bar-content">
                        <div className="edit-bar-title">Редактирование сообщения</div>
                        <div className="edit-bar-text">{editingMessage.content}</div>
                    </div>
                    <button className="header-icon-btn" onClick={cancelEdit} title="Отменить">
                        <CloseIcon size={19} />
                    </button>
                </div>
            )}

            {replyingTo && (
                <div className="edit-message-bar reply-bar">
                    <div className="edit-bar-icon">
                        <ReplyIcon size={17} />
                    </div>
                    <div className="edit-bar-content">
                        <div className="edit-bar-title">Ответ пользователю {participantCache[replyingTo.senderId]}</div>
                        <div className="edit-bar-text">{replyingTo.content || 'Вложение'}</div>
                    </div>
                    <button className="header-icon-btn" onClick={() => setReplyingTo(null)} title="Отменить">
                        <CloseIcon size={19} />
                    </button>
                </div>
            )}

            {forwardingMessages && forwardingMessages.length > 0 && (
                <div className="edit-message-bar forward-bar">
                    <div className="edit-bar-icon">
                        <ForwardIcon size={17} />
                    </div>
                    <div className="edit-bar-content">
                        <div className="edit-bar-title">Пересылка сообщений</div>
                        <div className="edit-bar-text">
                            Выбрано сообщений: {forwardingMessages.length}
                        </div>
                    </div>
                    <button className="header-icon-btn" onClick={() => setForwardingMessages([])} title="Отменить">
                        <CloseIcon size={19} />
                    </button>
                </div>
            )}

            <form className="message-form" onSubmit={handleFormSubmit}>
                {!isForbidden && !isBlockedByEither && (
                    <>
                        <input type="file" ref={fileInputRef} onChange={handleFileSelect} hidden multiple />
                        <button type="button" className="attach-btn" onClick={() => fileInputRef.current.click()} disabled={isForbidden || isBlockedByEither} title="Прикрепить файл">
                            <PaperclipIcon size={21} />
                        </button>
                    </>
                )}

                {!isForbidden && !isBlockedByEither ? (
                    <textarea
                        ref={inputTextRef}
                        className="message-input"
                        rows={1}
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        onKeyDown={handleOnButtonClickEvent}
                        placeholder="Введите сообщение..."
                    />
                ) : isForbidden ? (
                    <div className="forbidden-plaque">
                        <LockIcon size={17} />
                        <span>У вас нет доступа к этому чату</span>
                    </div>
                ) : (
                    <div className="forbidden-plaque">
                        <LockIcon size={17} />
                        <span>У вас нет доступа к данному чату, пользователь добавил вас в черный список</span>
                    </div>
                )}

                {!isForbidden && !isBlockedByEither && (
                    <button
                        type="submit"
                        className="send-btn"
                        disabled={isForbidden || isBlockedByEither || (!inputText.trim() && pendingFiles.length === 0 && forwardingMessages.length === 0)}
                        title="Отправить"
                    >
                        <SendIcon size={19} />
                    </button>
                )}
            </form>
        </section>
    );
});

export default ChatWindow;