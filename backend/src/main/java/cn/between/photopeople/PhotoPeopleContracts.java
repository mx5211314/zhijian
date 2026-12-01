package cn.between.photopeople;

import jakarta.validation.constraints.*;
import java.util.List;

public final class PhotoPeopleContracts {

  private PhotoPeopleContracts() {}

  public record Person(Long userId, String name) {}

  public record Tag(
    Long id,
    Long userId,
    String name,
    int x,
    int y,
    String state,
    boolean canConfirm,
    boolean canRemove
  ) {}

  public record Detail(
    String mediaId,
    Long circleId,
    List<Tag> tags,
    List<Person> members,
    String story,
    long revision,
    boolean canAdd,
    boolean canEditStory
  ) {}

  public record AddTag(
    @NotNull @Min(0) @Max(10000) Integer x,
    @NotNull @Min(0) @Max(10000) Integer y,
    @Positive Long userId,
    @Size(max = 60) String name
  ) {}

  public record UpdateStory(
    @NotNull @Size(max = 2000) String story,
    @NotNull @Min(0) Long revision
  ) {}
}
