package cn.between.common;

import java.util.List;

/** 圈子复合边界页；空游标表示已到末页。 */
public record CursorPage<T>(List<T> items, String nextCursor) {}
