import React, { useState, useEffect, memo } from 'react';
import { apiFetch } from '../utils/apiClient';
import { formatChatListTime } from '../utils/dateUtils';
import { imageLoader } from '../utils/imageLoader';
import { PinIcon, PaperclipIcon } from './Icons';
import defaultAvatar from '../images/profile-default.png'


const ChatItem = memo(({ chat, isActive, onSelect, onContextMenu }) => {
    const [avatar, setAvatar] = useState(defaultAvatar);
    const [chatTitle, setChatTitle] = useState(chat.group ? chat.name : "...");

    useEffect(() => {
        let isMounted = true;

        const fetchDetails = async () => {
            try {
                const recipient = chat.recipient;
                let recipientId = recipient.id;
                if (!chat.group) {
                    if (isMounted) {
                        setChatTitle(`${recipient.name} ${recipient.surname || ''}`);
                        chat.recipientId = recipient.id;
                        chat.isOnline = recipient.online;
                    }
                    chat.recipientId = recipient.id;
                }

                // Загружаем аватар
                if (recipientId || (chat.group && chat.avatarId)) {
                    const idToLoad = recipientId || chat.avatarId;
                    const avatarId = await apiFetch(`/api/profiles/images/user-avatar/${idToLoad}`);
                    if (avatarId && isMounted && avatarId > 0) {
                        const url = await imageLoader.getImageSrc(avatarId);
                        if (isMounted) setAvatar(url);
                    }
                }
            } catch (error) {
                console.warn("Error in ChatItem:", error);
            }
        };

        fetchDetails();

        return () => { isMounted = false; };
    }, [chat.chatId]);

    return (
        <li
            className={`${isActive ? 'active' : ''} ${chat.pinned ? 'pinned' : ''}`}
            onClick={() => onSelect(chat)}
            onContextMenu={(e) => {
                e.preventDefault();
                onContextMenu(e, chat);
            }}
        >

            <div className="avatar-container">
                <img className="chat-item-avatar" src={avatar} alt="" />
                {!chat.group && chat.isOnline && (
                    <span className="online-status-dot"></span>
                )}
            </div>

            <div className="chat-info">
                <div className="chat-info-header">
                    <div className="chat-title">{chatTitle}</div>
                    <div className="message-time">
                        {chat.lastMessage ? formatChatListTime(chat.lastMessage.createdAt) : ''}
                    </div>
                </div>

                <div className="chat-info-footer">
                    <div className="last-message">
                        {chat.lastMessage
                            ? (chat.lastMessage.content || (
                                <>
                                    <PaperclipIcon size={13} />
                                    <span>Вложение</span>
                                </>
                            ))
                            : 'Нет сообщений'}
                    </div>

                    <div className="chat-status-icons">
                        {chat.pinned && (
                            <div className="pin-icon" title="Закреплён">
                                <PinIcon size={14} />
                            </div>
                        )}
                        {chat.numberOfUnreadMessages > 0 && (
                            <div className="unread-badge">{chat.numberOfUnreadMessages}</div>
                        )}
                    </div>
                </div>
            </div>
        </li>
    );
}, (prevProps, nextProps) => {
    return (
        prevProps.isActive === nextProps.isActive &&
        prevProps.chat === nextProps.chat
    );
});

export default ChatItem;