package cn.between.migration;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class MigrationContracts {
  private MigrationContracts() {}
  public record ItemInput(
    @NotBlank @Pattern(regexp="[a-zA-Z0-9-]{1,36}") String id,
    @NotBlank @Pattern(regexp="PHOTO|TEXT") String kind,
    @NotNull @Size(max=255) String filename,
    @Pattern(regexp="[a-f0-9]{64}") String fingerprint, LocalDate occurredOn,
    @NotNull @Size(max=100) String title, @NotNull @Size(max=10000) String body,
    @Pattern(regexp="[a-zA-Z0-9-]{1,36}") String sourceKey
  ) {}
  public record Create(@NotBlank @Pattern(regexp="[a-zA-Z0-9-]{1,36}") String requestKey,
    @Positive Long circleId, @NotEmpty @Size(max=200) List<@Valid ItemInput> items) {}
  public record Commit(@NotBlank @Size(max=64) String groupKey) {}
  public record Counts(long records,long photos) {}
  public record Item(String id,int order,String kind,String filename,String fingerprint,LocalDate occurredOn,
    String title,String body,String groupKey,String status,String mediaId,Long postId) {}
  public record Report(int total,int imported,int duplicates,int remaining,int newRecords,int newPhotos,
    Counts before,Counts current,Counts expected,boolean reconciled,boolean sourcesIntact) {}
  public record Job(String id,Long circleId,String circleName,LocalDateTime createdAt,List<Item> items,Report report) {}
  public record JobPage(List<Job> items,String nextCursor) {}
  public record Export(@Positive Long circleId,LocalDate from,LocalDate to,
    @NotBlank @Pattern(regexp="JSON|ZIP|PDF") String format,boolean confirmed) {}
  public record ExportPreview(Counts counts,String scope) {}
}
