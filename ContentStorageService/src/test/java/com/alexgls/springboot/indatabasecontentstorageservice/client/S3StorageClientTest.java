package com.alexgls.springboot.indatabasecontentstorageservice.client;

import com.alexgls.springboot.indatabasecontentstorageservice.dto.UploadUrlResponse;
import com.alexgls.springboot.indatabasecontentstorageservice.utils.FileCategoryDetector;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class S3StorageClientTest {

    private static final String BUCKET = "alexgls-messenger-media";
    private static final String PUBLIC_ENDPOINT = "http://localhost:9000";

    @Mock
    private S3Client s3Client;

    private S3Presigner s3Presigner;
    private S3StorageClient s3StorageClient;

    @BeforeEach
    void setUp() {
        AwsBasicCredentials credentials = AwsBasicCredentials.create("minioadmin", "minioadmin123");
        s3Presigner = S3Presigner.builder()
                .endpointOverride(URI.create(PUBLIC_ENDPOINT))
                .region(Region.US_EAST_1)
                .credentialsProvider(StaticCredentialsProvider.create(credentials))
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(true)
                        .build())
                .build();

        s3StorageClient = new S3StorageClient(s3Client, s3Presigner, new FileCategoryDetector());
        ReflectionTestUtils.setField(s3StorageClient, "bucket", BUCKET);
        ReflectionTestUtils.setField(s3StorageClient, "autoCreateBucket", true);
        ReflectionTestUtils.setField(s3StorageClient, "presignedUploadExpirationMinutes", 10L);
        ReflectionTestUtils.setField(s3StorageClient, "presignedDownloadExpirationMinutes", 5L);
    }

    @AfterEach
    void tearDown() {
        if (s3Presigner != null) {
            s3Presigner.close();
        }
    }

    @Test
    void generateUploadUrl_usesPublicEndpointPathStyleAndCreatesMissingBucket() {
        when(s3Client.headBucket(any(HeadBucketRequest.class)))
                .thenThrow(NoSuchBucketException.builder().message("not found").build());

        UploadUrlResponse response = s3StorageClient.generateUploadUrl("avatar.png", "image/png");

        assertThat(response.fileId()).isNotNull();
        assertThat(response.key()).startsWith("images/").endsWith("_avatar.png");

        URI uri = URI.create(response.uploadUrl());
        assertThat(uri.getScheme()).isEqualTo("http");
        assertThat(uri.getHost()).isEqualTo("localhost");
        assertThat(uri.getPort()).isEqualTo(9000);
        assertThat(uri.getPath()).isEqualTo("/" + BUCKET + "/" + response.key());
        assertThat(uri.getRawQuery())
                .contains("X-Amz-Algorithm=AWS4-HMAC-SHA256")
                .contains("X-Amz-Expires=600")
                .contains("X-Amz-SignedHeaders=content-type%3Bhost")
                .doesNotContain("x-amz-checksum")
                .doesNotContain("x-amz-sdk-checksum-algorithm");

        ArgumentCaptor<CreateBucketRequest> createCaptor = ArgumentCaptor.forClass(CreateBucketRequest.class);
        verify(s3Client, times(1)).createBucket(createCaptor.capture());
        assertThat(createCaptor.getValue().bucket()).isEqualTo(BUCKET);

        // Second call should reuse verified bucket state
        s3StorageClient.generateUploadUrl("second.png", "image/png");
        verify(s3Client, times(1)).headBucket(any(HeadBucketRequest.class));
    }

    @Test
    void generateUploadUrl_withBlankContentType_doesNotSignContentTypeHeader() {
        UploadUrlResponse response = s3StorageClient.generateUploadUrl("notes.log", "");

        assertThat(response.key()).startsWith("others/").endsWith("_notes.log");
        URI uri = URI.create(response.uploadUrl());
        assertThat(uri.getRawQuery())
                .contains("X-Amz-SignedHeaders=host")
                .doesNotContain("content-type");
    }

    @Test
    void generateDownloadUrl_supportsUtf8FilenamesAndPathStyle() {
        String key = "documents/123e4567-e89b-12d3-a456-426614174000_отчет.pdf";

        String url = s3StorageClient.generateDownloadUrl(key);

        URI uri = URI.create(url);
        assertThat(uri.getHost()).isEqualTo("localhost");
        assertThat(uri.getPort()).isEqualTo(9000);
        assertThat(uri.getPath()).startsWith("/" + BUCKET + "/documents/");
        assertThat(uri.getRawQuery())
                .contains("X-Amz-Expires=300")
                .contains("response-content-disposition=")
                .contains("UTF-8");
    }

    @Test
    void deleteObject_delegatesToS3Client() {
        String key = "images/some-uuid_photo.jpg";

        s3StorageClient.deleteObject(key);

        ArgumentCaptor<DeleteObjectRequest> captor = ArgumentCaptor.forClass(DeleteObjectRequest.class);
        verify(s3Client).deleteObject(captor.capture());
        assertThat(captor.getValue().bucket()).isEqualTo(BUCKET);
        assertThat(captor.getValue().key()).isEqualTo(key);
    }

}
