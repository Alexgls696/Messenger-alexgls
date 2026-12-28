package com.alexgls.springboot.indatabasecontentstorageservice.client;

import com.alexgls.springboot.indatabasecontentstorageservice.dto.UploadUrlResponse;
import com.alexgls.springboot.indatabasecontentstorageservice.utils.FileCategoryDetector;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.ContentDisposition;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
@RequiredArgsConstructor
@Slf4j
public class S3StorageClient {

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final FileCategoryDetector categoryDetector;

    @Value("${storage.bucket}")
    private String bucket;

    @Value("${storage.auto-create-bucket:true}")
    private boolean autoCreateBucket;

    @Value("${storage.presigned-upload-expiration-minutes:10}")
    private long presignedUploadExpirationMinutes;

    @Value("${storage.presigned-download-expiration-minutes:5}")
    private long presignedDownloadExpirationMinutes;

    private final AtomicBoolean bucketEnsured = new AtomicBoolean(false);

    @EventListener(ApplicationReadyEvent.class)
    public void initBucket() {
        if (!autoCreateBucket) {
            return;
        }
        try {
            ensureBucketExists();
        } catch (Exception e) {
            log.warn("Could not verify/create S3 bucket '{}' on startup (will retry on first upload): {}",
                    bucket, e.getMessage());
        }
    }

    public void ensureBucketExists() {
        if (!autoCreateBucket || bucketEnsured.get()) {
            return;
        }
        synchronized (this) {
            if (bucketEnsured.get()) {
                return;
            }
            try {
                s3Client.headBucket(HeadBucketRequest.builder().bucket(bucket).build());
                log.info("S3 bucket '{}' is ready", bucket);
            } catch (NoSuchBucketException e) {
                createBucket();
            } catch (S3Exception e) {
                if (e.statusCode() == 404) {
                    createBucket();
                } else {
                    throw e;
                }
            }
            bucketEnsured.set(true);
        }
    }

    private void createBucket() {
        s3Client.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
        log.info("Created S3 bucket '{}'", bucket);
    }

    public UploadUrlResponse generateUploadUrl(String fileName, String contentType) {
        ensureBucketExists();

        UUID fileId = UUID.randomUUID();
        String folder = categoryDetector.getFolderName(contentType);
        String safeFileName = (fileName == null || fileName.isBlank()) ? "file" : fileName;
        String key = String.format("%s/%s_%s", folder, fileId, safeFileName);

        PutObjectRequest.Builder putObjectBuilder = PutObjectRequest.builder()
                .bucket(bucket)
                .key(key);

        if (contentType != null && !contentType.isBlank()) {
            putObjectBuilder.contentType(contentType);
        }

        PutObjectPresignRequest presignRequest = PutObjectPresignRequest.builder()
                .signatureDuration(Duration.ofMinutes(presignedUploadExpirationMinutes))
                .putObjectRequest(putObjectBuilder.build())
                .build();

        PresignedPutObjectRequest presignedRequest = s3Presigner.presignPutObject(presignRequest);

        return new UploadUrlResponse(
                fileId,
                presignedRequest.url().toString(),
                key
        );
    }

    public String generateDownloadUrl(String key) {
        String originalFileName = extractOriginalFileName(key);
        String contentDisposition = ContentDisposition.attachment()
                .filename(originalFileName, StandardCharsets.UTF_8)
                .build()
                .toString();

        GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                .bucket(bucket)
                .key(key)
                .responseContentDisposition(contentDisposition)
                .build();

        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                .signatureDuration(Duration.ofMinutes(presignedDownloadExpirationMinutes))
                .getObjectRequest(getObjectRequest)
                .build();

        PresignedGetObjectRequest presignedRequest = s3Presigner.presignGetObject(presignRequest);

        return presignedRequest.url().toString();
    }

    public void deleteObject(String key) {
        s3Client.deleteObject(DeleteObjectRequest.builder()
                .bucket(bucket)
                .key(key)
                .build());
    }

    private String extractOriginalFileName(String key) {
        if (key == null || key.isBlank()) {
            return "file";
        }
        String filePart = key.contains("/") ? key.substring(key.lastIndexOf('/') + 1) : key;
        String[] parts = filePart.split("_", 2);
        return parts.length > 1 && !parts[1].isBlank() ? parts[1] : filePart;
    }

}
