package cn.between.occasion;

import java.time.*;

public final class OccasionDates {
  public static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
  private OccasionDates() {}
  /** MonthDay 在非闰年将二月二十九日收敛到二月二十八日。 */
  public static LocalDate inYear(LocalDate original, int year) {
    return MonthDay.from(original).atYear(year);
  }
  public static LocalDate next(LocalDate original, LocalDate today) {
    int year = Math.max(original.getYear(), today.getYear());
    var date = inYear(original, year);
    return date.isBefore(today) ? inYear(original, year + 1) : date;
  }
}
