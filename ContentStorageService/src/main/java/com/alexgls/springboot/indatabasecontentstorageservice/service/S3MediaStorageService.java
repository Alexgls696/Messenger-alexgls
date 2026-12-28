package com.alexgls.springboot.indatabasecontentstorageservice.service;

import com.alexgls.springboot.indatabasecontentstorageservice.client.S3StorageClient;
import com.alexgls.springboot.indatabasecontentstorageservice.dto.UploadUrlResponse;
import com.alexgls.springboot.indatabasecontentstorageservice.dto.UrlResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
@Slf4j
public class S3MediaStorageService {

    private final S3StorageClient s3StorageClient;

    public UrlResponse generateDownloadUrl(String key) {
        return new UrlResponse(s3StorageClient.generateDownloadUrl(key));
    }

    public UploadUrlResponse generateUploadUrl(String filename, String contentType) {
        return s3StorageClient.generateUploadUrl(filename, contentType);
    }

    public void deleteFile(String key) {
        s3StorageClient.deleteObject(key);
    }

}
