package cn.between.preservation;

import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;

public final class PreservationContracts {
  private PreservationContracts() {}
  public record SettingsInput(@NotNull @PositiveOrZero Long revision, boolean remindersEnabled,
      @NotNull Integer reminderDays, boolean emailReminders, boolean notifyContacts, @NotNull Integer retentionDays) {}
  public record Settings(String state, OffsetDateTime lastActiveAt, boolean remindersEnabled, int reminderDays,
      boolean emailReminders, boolean notifyContacts, int retentionDays, OffsetDateTime retentionEnabledAt,
      OffsetDateTime deleteAfter, long revision, boolean mailAvailable, boolean emailVerified) {}
  public record Status(String state, OffsetDateTime lastActiveAt, OffsetDateTime deleteAfter, long revision) {}
  public record SavedInput(boolean saved) {}
  public record SavedRecord(long id, String title, String preview, String circleName, boolean saved, OffsetDateTime updatedAt) {}
  public record RecordPage(List<SavedRecord> items, Long nextCursor) {}
  public record CircleArchive(long id, String name, String status, long otherMembers) {}
  public record ContactInput(@NotBlank @Size(max=32) String username) {}
  public record AcceptInput(boolean accepted) {}
  public record Contact(long id, long userId, String displayName, String status, OffsetDateTime createdAt) {}
  public record Notice(long id, String kind, String body, boolean read, OffsetDateTime createdAt) {}
  public record NoticePage(List<Notice> items, Long nextCursor, long unreadCount) {}
  public record NoticeRead(@NotNull @Positive Long throughId) {}
  public record PasswordInput(@NotBlank @Size(max=72) String currentPassword) {}
  public record StateInput(@NotBlank @Size(max=72) String currentPassword, @NotNull @AssertTrue Boolean confirmed) {}
  public record DeleteInput(@NotBlank @Size(max=72) String currentPassword, @NotBlank @Size(max=32) String username,
      @NotNull @AssertTrue Boolean confirmed, @NotBlank @Size(max=36) String exportReceipt,
      @NotNull @AssertTrue Boolean savedExport) {}
  public record Exported(java.nio.file.Path path, String receipt) implements AutoCloseable {
    public byte[] bytes() throws java.io.IOException { return java.nio.file.Files.readAllBytes(path); }
    @Override public void close() throws java.io.IOException { java.nio.file.Files.deleteIfExists(path); }
    public org.springframework.core.io.Resource resource() {
      return new org.springframework.core.io.FileSystemResource(path) {
        @Override public java.io.InputStream getInputStream() throws java.io.IOException {
          return new java.io.FilterInputStream(super.getInputStream()) {
            @Override public void close() throws java.io.IOException { try { super.close(); } finally { Exported.this.close(); } }
          };
        }
      };
    }
  }
}
