import React, { useState, useEffect } from 'react';
import { apiFetch } from '../utils/apiClient';
import { imageLoader } from '../utils/imageLoader';
import { formatChatListTime } from '../utils/dateUtils';
import { CloseIcon, FileTextIcon, DownloadIcon } from './Icons';
import defaultProfile from '../images/profile-default.png';

const ChatSearchModal = ({ isOpen, onClose, chatId, participantCache }) => {
    const [activeTab, setActiveTab] = useState('messages'); // 'messages' | 'attachments'
    const [messageQuery, setMessageQuery] = useState('');
    const [attachmentQuery, setAttachmentQuery] = useState('');
    const [messageResults, setMessageResults] = useState([]);
    const [attachmentResults, setAttachmentResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);

    // Очистка при закрытии/открытии
    useEffect(() => {
        if (isOpen) {
            setMessageQuery('');
            setAttachmentQuery('');
            setMessageResults([]);
            setAttachmentResults([]);
            setIsSearching(false);
            setActiveTab('messages');
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        const handleKeydown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener('keydown', handleKeydown);

        return () => {
            document.removeEventListener('keydown', handleKeydown);
        };
    }, [isOpen, onClose]);

    const handleMessageSearch = async (e) => {
        e.preventDefault();
        if (!messageQuery.trim()) return;

        setIsSearching(true);
        try {
            const data = await apiFetch('/api/search/messages/find-by-content-in-chat', {
                method: 'POST',
                body: JSON.stringify({ chatId, content: messageQuery })
            });
            setMessageResults(data || []);
        } catch (error) {
            console.error("Ошибка поиска сообщений:", error);
        } finally {
            setIsSearching(false);
        }
    };

    const handleAttachmentSearch = async (e) => {
        e.preventDefault();
        if (!attachmentQuery.trim()) return;

        setIsSearching(true);
        try {
            const data = await apiFetch('/api/metadata', {
                method: 'POST',
                body: JSON.stringify({ chatId, query: attachmentQuery })
            });
            setAttachmentResults(data || []);
        } catch (error) {
            console.error("Ошибка поиска вложений:", error);
        } finally {
            setIsSearching(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="modal" onClick={(e) => e.target.className === 'modal' && onClose()}>
            <div className="modal-content search-modal-content">
                <div className="modal-header">
                    <h2>Поиск в чате</h2>
                    <button className="header-icon-btn" onClick={onClose} title="Закрыть">
                        <CloseIcon size={20} />
                    </button>
                </div>

                <div className="search-tabs">
                    <button
                        className={`tab-btn ${activeTab === 'messages' ? 'active' : ''}`}
                        onClick={() => setActiveTab('messages')}
                    >
                        Поиск сообщений
                    </button>
                    <button
                        className={`tab-btn ${activeTab === 'attachments' ? 'active' : ''}`}
                        onClick={() => setActiveTab('attachments')}
                    >
                        Поиск вложений
                    </button>
                </div>

                <div className="search-content">
                    {/* ВКЛАДКА СООБЩЕНИЙ */}
                    {activeTab === 'messages' && (
                        <div className="search-tab-content active">
                            <form className="search-form" onSubmit={handleMessageSearch}>
                                <input
                                    type="text"
                                    className="search-input"
                                    placeholder="Введите текст сообщения..."
                                    value={messageQuery}
                                    onChange={(e) => setMessageQuery(e.target.value)}
                                    autoFocus
                                />
                                <button type="submit" className="search-button" disabled={isSearching}>
                                    {isSearching ? '...' : 'Найти'}
                                </button>
                            </form>
                            <div className="user-list-container">
                                {messageResults.length > 0 ? (
                                    messageResults.map(msg => (
                                        <FoundMessageItem
                                            key={msg.id}
                                            msg={msg}
                                            senderName={participantCache[msg.senderId]}
                                        />
                                    ))
                                ) : (
                                    !isSearching && <p className="placeholder">Результатов нет</p>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ВКЛАДКА ВЛОЖЕНИЙ */}
                    {activeTab === 'attachments' && (
                        <div className="search-tab-content active">
                            <form className="search-form" onSubmit={handleAttachmentSearch}>
                                <input
                                    type="text"
                                    className="search-input"
                                    placeholder="Поиск по содержимому файлов..."
                                    value={attachmentQuery}
                                    onChange={(e) => setAttachmentQuery(e.target.value)}
                                    autoFocus
                                />
                                <button type="submit" className="search-button" disabled={isSearching}>
                                    {isSearching ? '...' : 'Найти'}
                                </button>
                            </form>
                            <div className="user-list-container">
                                {attachmentResults.length > 0 ? (
                                    attachmentResults.map(file => (
                                        <FoundFileItem key={file.fileId} file={file} />
                                    ))
                                ) : (
                                    !isSearching && <p className="placeholder">Ничего не найдено</p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

// --- Вспомогательный компонент для сообщения ---
const FoundMessageItem = ({ msg, senderName }) => {
    const [avatar, setAvatar] = useState(defaultProfile);

    useEffect(() => {
        apiFetch(`/api/profiles/images/user-avatar/${msg.senderId}`)
            .then(avatarId => {
                if (avatarId) imageLoader.getImageSrc(avatarId).then(setAvatar);
            }).catch(() => { });
    }, [msg.senderId]);

    return (
        <div className="user-item">
            <img className="user-item-avatar" src={avatar} alt="" />
            <div className="user-item-info">
                <div className="user-item-name">
                    {senderName || `Пользователь #${msg.senderId}`}
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-placeholder)', marginLeft: '8px', fontWeight: 400 }}>
                        {formatChatListTime(msg.createdAt)}
                    </span>
                </div>
                <div className="user-item-username">{msg.content || 'Вложение'}</div>
            </div>
        </div>
    );
};

// --- Вспомогательный компонент для файла ---
const FoundFileItem = ({ file }) => {
    const handleDownload = async () => {
        try {
            const metadata = await apiFetch(`/api/files/${file.fileId}`);
            const responseData = await apiFetch(`/api/media-storage/generate-download-url`, {
                method: 'POST',
                body: JSON.stringify({ url: metadata.path })
            });
            const presignedUrl = responseData.url || responseData;

            const link = document.createElement('a');
            link.href = presignedUrl;
            link.setAttribute('download', file.title || 'file');
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (err) {
            console.error("Ошибка скачивания файла:", err);
            alert("Не удалось скачать файл");
        }
    };

    return (
        <div className="found-file-item">
            <div className="found-file-preview">
                <FileTextIcon size={24} />
            </div>
            <div className="found-file-info">
                <div className="found-file-title">{file.title || 'Без названия'}</div>
                <div className="found-file-summary">{file.summary || 'Нет описания.'}</div>
                <button type="button" onClick={handleDownload} className="found-file-download-btn">
                    <DownloadIcon size={14} />
                    <span>Скачать</span>
                </button>
            </div>
        </div>
    );
};

export default ChatSearchModal;