ARG MAVEN_IMAGE=maven:3.9-eclipse-temurin-21
ARG JAVA_IMAGE=eclipse-temurin:21-jre-jammy
FROM ${MAVEN_IMAGE} AS build
WORKDIR /source
COPY pom.xml maven-settings.xml ./
RUN --mount=type=cache,id=between-maven-repository,target=/root/.m2/repository,sharing=locked \
    mvn -B -s /source/maven-settings.xml dependency:go-offline
COPY src ./src
RUN --mount=type=cache,id=between-maven-repository,target=/root/.m2/repository,sharing=locked \
    mvn -B -s /source/maven-settings.xml -DskipTests package

FROM ${JAVA_IMAGE}
RUN groupadd --system between && useradd --system --gid between --create-home between
WORKDIR /app
RUN mkdir -p /app/data/uploads && chown -R between:between /app
COPY --from=build --chown=between:between /source/target/zhijian-api.jar app.jar
USER between
EXPOSE 18082
ENTRYPOINT ["java", "-jar", "app.jar"]
