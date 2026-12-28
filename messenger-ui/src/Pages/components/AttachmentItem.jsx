import React, { useRef, useEffect, useState, useCallback } from 'react';
import photoViewer from '../utils/photoViewer';
import { imageLoader } from '../utils/imageLoader';
import { apiFetch } from '../utils/apiClient';
import {
    FileTextIcon,
    DownloadIcon,
    SparklesIcon,
    AlertTriangleIcon,
} from './Icons';

const attachmentSummaryCache = new Map();

const AttachmentItem = ({ att, type, onMouseOverAI, onMouseOutAI }) => {
    const containerRef = useRef(null);
    const [src, setSrc] = useState(null);
    const [isLoaded, setIsLoaded] = useState(false);
    const [isInView, setIsInView] = useState(false);

    const [isAiExpanded, setIsAiExpanded] = useState(false);
    const [aiSummary, setAiSummary] = useState('');
    const [isAiLoading, setIsAiLoading] = useState(false);

    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setIsInView(true);
                observer.disconnect();
            }
        }, { threshold: 0.1 });

        if (containerRef.current) observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (isInView && att.fileId && (type === 'IMAGE' || type === 'VIDEO')) {
            imageLoader.getImageSrc(att.fileId)
                .then(url => setSrc(url))
                .catch(err => {
                    console.error("Ошибка загрузки медиа:", err);
                    setSrc("error");
                });
        }
    }, [isInView, att.fileId, type]);

    const handleDownload = useCallback(async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            const metadata = await apiFetch(`/api/files/${att.fileId}`);
            const responseData = await apiFetch(`/api/media-storage/generate-download-url`, {
                method: 'POST',
                body: JSON.stringify({ url: metadata.path })
            });

            const presignedUrl = responseData.url || responseData;
            const link = document.createElement('a');
            link.href = presignedUrl;
            link.setAttribute('download', att.fileName || 'file');
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (err) {
            console.error("Не удалось скачать файл:", err);
            alert("Ошибка при скачивании файла");
        }
    }, [att.fileId, att.fileName]);

    const handleToggleInlineAI = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (isAiExpanded) {
            setIsAiExpanded(false);
            return;
        }

        setIsAiExpanded(true);
        if (attachmentSummaryCache.has(att.fileId)) {
            setAiSummary(attachmentSummaryCache.get(att.fileId));
            return;
        }

        setIsAiLoading(true);
        try {
            const metadata = await apiFetch(`/api/metadata/by-file-id/${att.fileId}`);
            const text = metadata?.summary || 'Описание анализа недоступно.';
            attachmentSummaryCache.set(att.fileId, text);
            setAiSummary(text);
        } catch (err) {
            setAiSummary('Не удалось загрузить результат AI-анализа.');
        } finally {
            setIsAiLoading(false);
        }
    };

    if (type === 'IMAGE') {
        return (
            <div
                ref={containerRef}
                className="attachment-item image-attachment viewer-enabled"
                onClick={() => photoViewer.open(att.fileId)}
            >
                {!isLoaded && src !== "error" && <div className="skeleton skeleton-tile" />}

                {src && src !== "error" && (
                    <img
                        src={src}
                        className="attachment-image"
                        onLoad={() => setIsLoaded(true)}
                        style={{
                            opacity: isLoaded ? 1 : 0,
                            transition: 'opacity 0.3s ease'
                        }}
                        alt=""
                    />
                )}

                {src === "error" && (
                    <div className="error-placeholder">
                        <AlertTriangleIcon size={20} />
                        <span>Ошибка загрузки</span>
                    </div>
                )}

                {att.hasAnalysis && (
                    <button
                        type="button"
                        className="attachment-tile-ai-badge"
                        onClick={(e) => {
                            e.stopPropagation();
                            onMouseOverAI?.(e, att.fileId);
                        }}
                        onMouseOver={(e) => onMouseOverAI?.(e, att.fileId)}
                        onMouseOut={() => onMouseOutAI?.()}
                        title="AI-анализ"
                    >
                        <SparklesIcon size={11} />
                        <span>AI</span>
                    </button>
                )}
            </div>
        );
    }

    if (type === 'VIDEO') {
        return (
            <div ref={containerRef} className="attachment-item video-attachment">
                {!isLoaded && src !== "error" && <div className="skeleton skeleton-tile" />}
                {src && src !== "error" && (
                    <video
                        src={src}
                        className="lazy-load-attachment"
                        onLoadedData={() => setIsLoaded(true)}
                        controls
                        style={{
                            opacity: isLoaded ? 1 : 0,
                            width: '100%',
                            borderRadius: '8px'
                        }}
                    />
                )}
                {src === "error" && (
                    <div className="error-placeholder">
                        <AlertTriangleIcon size={20} />
                        <span>Ошибка загрузки</span>
                    </div>
                )}
                {att.hasAnalysis && (
                    <button
                        type="button"
                        className="attachment-tile-ai-badge"
                        onClick={(e) => {
                            e.stopPropagation();
                            onMouseOverAI?.(e, att.fileId);
                        }}
                        onMouseOver={(e) => onMouseOverAI?.(e, att.fileId)}
                        onMouseOut={() => onMouseOutAI?.()}
                        title="AI-анализ"
                    >
                        <SparklesIcon size={11} />
                        <span>AI</span>
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="attachment-list-card">
            <div className="attachment-list-item">
                <div className="file-icon">
                    <FileTextIcon size={20} />
                </div>
                <div className="file-info">
                    <span className="file-name" title={att.fileName}>{att.fileName || 'Файл'}</span>
                    <div className="file-actions">
                        {att.hasAnalysis && (
                            <button
                                type="button"
                                className={`ai-badge-btn ${isAiExpanded ? 'active' : ''}`}
                                onClick={handleToggleInlineAI}
                                title="Показать результат AI-анализа"
                            >
                                <SparklesIcon size={12} />
                                <span>AI-сводка</span>
                            </button>
                        )}
                        <button type="button" className="download-link-btn" onClick={handleDownload}>
                            <DownloadIcon size={14} />
                            <span>Скачать</span>
                        </button>
                    </div>
                </div>
            </div>

            {isAiExpanded && (
                <div className="attachment-ai-panel">
                    <div className="attachment-ai-panel-title">
                        <SparklesIcon size={13} />
                        <span>Результат AI-анализа</span>
                    </div>
                    <div>{isAiLoading ? 'Загрузка сводки...' : aiSummary}</div>
                </div>
            )}
        </div>
    );
};

export default AttachmentItem;
