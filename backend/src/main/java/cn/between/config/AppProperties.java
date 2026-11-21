package cn.between.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "between")
public record AppProperties(
  boolean demo,
  String mediaDirectory,
  long maxImageBytes,
  long maxImagePixels
) {}
