# Сборка
FROM maven:3.9.6-eclipse-temurin-17 AS builder
WORKDIR /build

COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B clean package -DskipTests

# Запуск
FROM eclipse-temurin:17-jre-alpine
WORKDIR /app

COPY gigachat_cert/russian_trusted_root_ca.cer /usr/local/share/ca-certificates/root.crt
COPY gigachat_cert/russian_trusted_root_ca_gost_2025.cer /usr/local/share/ca-certificates/root_gost.crt
COPY gigachat_cert/russian_trusted_sub_ca.cer /usr/local/share/ca-certificates/sub.crt
COPY gigachat_cert/russian_trusted_sub_ca_2024.cer /usr/local/share/ca-certificates/sub_2024.crt
COPY gigachat_cert/russian_trusted_sub_ca_gost_2025.cer /usr/local/share/ca-certificates/sub_gost.crt

RUN keytool -importcert -trustcacerts -file /usr/local/share/ca-certificates/root.crt -alias russian-root -keystore $JAVA_HOME/lib/security/cacerts -storepass changeit -noprompt && \
    keytool -importcert -trustcacerts -file /usr/local/share/ca-certificates/root_gost.crt -alias russian-root-gost -keystore $JAVA_HOME/lib/security/cacerts -storepass changeit -noprompt && \
    keytool -importcert -trustcacerts -file /usr/local/share/ca-certificates/sub.crt -alias russian-sub -keystore $JAVA_HOME/lib/security/cacerts -storepass changeit -noprompt && \
    keytool -importcert -trustcacerts -file /usr/local/share/ca-certificates/sub_2024.crt -alias russian-sub-2024 -keystore $JAVA_HOME/lib/security/cacerts -storepass changeit -noprompt && \
    keytool -importcert -trustcacerts -file /usr/local/share/ca-certificates/sub_gost.crt -alias russian-sub-gost -keystore $JAVA_HOME/lib/security/cacerts -storepass changeit -noprompt && \
    addgroup -S app && adduser -S app -G app

COPY --from=builder /build/target/*.jar app.jar
RUN chown app:app app.jar

USER app
ENV SPRING_PROFILES_ACTIVE=prod
ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0"

EXPOSE 8094
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
