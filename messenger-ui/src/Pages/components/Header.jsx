import React, { useState, useEffect, useRef } from 'react';
import { imageLoader } from '../utils/imageLoader';
import NotificationItem from './NotificationItem';
import {
    SearchIcon,
    PlusIcon,
    BellIcon,
    SettingsIcon,
    CloseIcon,
    SunIcon,
    MoonIcon,
    BanIcon,
    LogOutIcon,
    MenuIcon,
} from './Icons';
import '../Styles/Header.css';

import defaultProfile from '../images/profile-default.png';

function Header({
    userData,
    avatarId,
    onLogout,
    onSearchClick,
    onCreateGroupClick,
    onProfileClick,
    notifications,
    unreadCount,
    onNotificationOpen,
    onDeleteAllNotificationsClick,
    isConnected,
    onBlacklistClick,
}) {
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isNotificationMenuOpen, setIsNotificationMenuOpen] = useState(false);
    const [isDark, setIsDark] = useState(localStorage.getItem('theme') === 'dark');
    const [avatarSrc, setAvatarSrc] = useState(defaultProfile);

    const settingsRef = useRef(null);
    const mobileMenuRef = useRef(null);
    const notificationMenuRef = useRef(null);
    const notificationMenuMobileRef = useRef(null);

    const [connectionTitle, setConnectionTitle] = useState('Соединение');

    useEffect(() => {
        if (avatarId) {
            imageLoader.getImageSrc(avatarId).then(setAvatarSrc);
        } else {
            setAvatarSrc(defaultProfile);
        }
    }, [avatarId]);

    const toggleTheme = () => {
        const newTheme = isDark ? 'light' : 'dark';
        setIsDark(!isDark);
        document.documentElement.setAttribute('data-theme', newTheme);
        document.body.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
    };

    useEffect(() => {
        const handleClickOutside = (event) => {
            const target = event.target;

            if (isSettingsOpen && settingsRef.current && !settingsRef.current.contains(target)) {
                setIsSettingsOpen(false);
            }

            if (isMobileMenuOpen && mobileMenuRef.current && !mobileMenuRef.current.contains(target)) {
                setIsMobileMenuOpen(false);
            }

            if (isNotificationMenuOpen) {
                const clickedInsideDesktop = notificationMenuRef.current?.contains(target);
                const clickedInsideMobile = notificationMenuMobileRef.current?.contains(target);

                if (!clickedInsideDesktop && !clickedInsideMobile) {
                    setIsNotificationMenuOpen(false);
                }
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isSettingsOpen, isMobileMenuOpen, isNotificationMenuOpen]);

    const handleToggleNotifications = () => {
        const isOpening = !isNotificationMenuOpen;
        setIsNotificationMenuOpen(isOpening);
        if (isOpening) {
            onNotificationOpen();
        }
    };

    useEffect(() => {
        let interval = null;
        let localPointCount = 0;

        if (!isConnected) {
            interval = setInterval(() => {
                localPointCount = (localPointCount % 3) + 1;
                setConnectionTitle('Соединение' + '.'.repeat(localPointCount));
            }, 500);
        }

        return () => {
            if (interval) clearInterval(interval);
        };
    }, [isConnected]);

    return (
        <>
            {/* 1. ДЕСКТОПНАЯ ШАПКА */}
            <header className="main-header">
                <div className="header-buttons left">
                    <button className="header-action-btn" onClick={onSearchClick} title="Поиск людей">
                        <SearchIcon size={16} />
                        <span>Найти</span>
                    </button>
                    <button className="header-action-btn" onClick={onCreateGroupClick} title="Создать группу">
                        <PlusIcon size={16} />
                        <span>Группа</span>
                    </button>
                </div>

                <div className="user-info-header" onClick={onProfileClick} title="Открыть профиль">
                    <h3>{userData?.name} {userData?.surname}</h3>
                    <span className="my-profile-btn">
                        <img src={avatarSrc} alt="Profile" />
                    </span>
                </div>

                <div className="header-buttons right">
                    {!isConnected && (
                        <div className="connection-container">
                            <div className="connection-spinner" />
                            <p className="connection-title">{connectionTitle}</p>
                        </div>
                    )}

                    <div ref={notificationMenuRef} className="notification-wrapper">
                        <button
                            className="header-icon-btn"
                            onClick={handleToggleNotifications}
                            title="Уведомления"
                            style={{ position: 'relative' }}
                        >
                            <BellIcon size={20} />
                            {unreadCount > 0 && (
                                <span className="unread-badge-mini">{unreadCount}</span>
                            )}
                        </button>

                        {isNotificationMenuOpen && (
                            <div className="notification-dropdown-menu">
                                <div className="notification-dropdown-header">
                                    <span>Уведомления</span>
                                    <button className="close-btn-simple" onClick={() => setIsNotificationMenuOpen(false)}>
                                        <CloseIcon size={18} />
                                    </button>
                                </div>

                                <div className="notification-list-container">
                                    {notifications.length > 0 ? (
                                        notifications.map(n => <NotificationItem key={n.id} ntf={n} />)
                                    ) : (
                                        <div className="notification-empty-state">
                                            <div className="empty-icon">
                                                <BellIcon size={40} />
                                            </div>
                                            <p>У вас пока нет уведомлений</p>
                                            <span>Здесь будут появляться важные события</span>
                                        </div>
                                    )}
                                </div>

                                {notifications.length !== 0 && (
                                    <div className="notification-dropdown-footer">
                                        <button className="delete-all-btn" onClick={onDeleteAllNotificationsClick}>
                                            Удалить все
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div ref={settingsRef} style={{ position: 'relative' }}>
                        <button className="header-icon-btn" onClick={() => setIsSettingsOpen(!isSettingsOpen)} title="Настройки">
                            <SettingsIcon size={20} />
                        </button>
                        {isSettingsOpen && (
                            <div className="dropdown-menu">
                                <div className="dropdown-item" onClick={toggleTheme}>
                                    {isDark ? <SunIcon size={17} /> : <MoonIcon size={17} />}
                                    <span>{isDark ? 'Светлая тема' : 'Тёмная тема'}</span>
                                </div>
                                <div className="dropdown-item" onClick={() => { onBlacklistClick(); setIsSettingsOpen(false); }}>
                                    <BanIcon size={17} />
                                    <span>Чёрный список</span>
                                </div>
                                <div className="dropdown-item danger" onClick={onLogout}>
                                    <LogOutIcon size={17} />
                                    <span>Выйти</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* 2. МОБИЛЬНАЯ ШАПКА */}
            <header className="mobile-header">
                <div className="user-info-header-mobile" onClick={onProfileClick}>
                    <button className="my-profile-btn" type="button">
                        <img src={avatarSrc} alt="Profile" />
                    </button>
                    <h3>{userData?.name}</h3>
                </div>
                {!isConnected && (
                    <div className="connection-container">
                        <div className="connection-spinner" />
                        <p className="connection-title">{connectionTitle}</p>
                    </div>
                )}
                <div className="mobile-header-right">
                    <div ref={notificationMenuMobileRef} className="notification-wrapper">
                        <button
                            className="header-icon-btn"
                            onClick={handleToggleNotifications}
                            title="Уведомления"
                        >
                            <BellIcon size={21} />
                            {unreadCount > 0 && <span className="notification-badge-header">{unreadCount}</span>}
                        </button>

                        {isNotificationMenuOpen && (
                            <div className="notification-dropdown-menu mobile-dropdown">
                                <div className="notification-dropdown-header">
                                    <span>Уведомления</span>
                                    <button className="close-btn-simple" onClick={() => setIsNotificationMenuOpen(false)}>
                                        <CloseIcon size={18} />
                                    </button>
                                </div>

                                <div className="notification-list-container">
                                    {notifications.length > 0 ? (
                                        notifications.map(n => <NotificationItem key={n.id} ntf={n} />)
                                    ) : (
                                        <div className="notification-empty-state">
                                            <div className="empty-icon">
                                                <BellIcon size={36} />
                                            </div>
                                            <p>Уведомлений нет</p>
                                        </div>
                                    )}
                                </div>

                                {notifications.length !== 0 && (
                                    <div className="notification-dropdown-footer">
                                        <button className="delete-all-btn" onClick={onDeleteAllNotificationsClick}>
                                            Удалить все
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div ref={mobileMenuRef} style={{ position: 'relative' }}>
                        <button className="header-icon-btn" onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} title="Меню">
                            <MenuIcon size={22} />
                        </button>

                        {isMobileMenuOpen && (
                            <div className="dropdown-menu" id="mobileDropdownMenu">
                                <div className="dropdown-item" onClick={() => { onSearchClick(); setIsMobileMenuOpen(false); }}>
                                    <SearchIcon size={17} />
                                    <span>Поиск людей</span>
                                </div>
                                <div className="dropdown-item" onClick={() => { onCreateGroupClick(); setIsMobileMenuOpen(false); }}>
                                    <PlusIcon size={17} />
                                    <span>Создать группу</span>
                                </div>
                                <div className="dropdown-item" onClick={toggleTheme}>
                                    {isDark ? <SunIcon size={17} /> : <MoonIcon size={17} />}
                                    <span>{isDark ? 'Светлая тема' : 'Тёмная тема'}</span>
                                </div>
                                <div className="dropdown-item" onClick={() => { onBlacklistClick(); setIsMobileMenuOpen(false); }}>
                                    <BanIcon size={17} />
                                    <span>Чёрный список</span>
                                </div>
                                <div className="dropdown-item danger" onClick={onLogout}>
                                    <LogOutIcon size={17} />
                                    <span>Выйти</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </header>
        </>
    );
}

export default Header;
