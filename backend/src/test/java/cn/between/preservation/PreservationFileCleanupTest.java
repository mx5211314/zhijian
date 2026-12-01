package cn.between.preservation;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import cn.between.media.MediaStorage;
import java.io.IOException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest
@ActiveProfiles("test")
class PreservationFileCleanupTest {
  @Autowired PreservationFileCleanupService cleanup;
  @Autowired JdbcTemplate db;
  @MockitoBean MediaStorage images;

  @Test void failedFilesRemainQueuedAndSuccessfulRetryRemovesOnlyItsItem()throws Exception{
    var key=UUID.randomUUID()+".png";
    db.update("INSERT INTO preservation_file_cleanup(storage_kind,storage_key,created_at,attempts) VALUES('IMAGE',?,CURRENT_TIMESTAMP,0)",key);
    try{
      doThrow(new IOException("临时文件系统故障")).when(images).delete(key);
      cleanup.retryPending();
      assertThat(db.queryForObject("SELECT attempts FROM preservation_file_cleanup WHERE storage_key=?",Integer.class,key)).isEqualTo(1);
      doNothing().when(images).delete(key);cleanup.retryPending();
      assertThat(db.queryForObject("SELECT COUNT(*) FROM preservation_file_cleanup WHERE storage_key=?",Long.class,key)).isZero();
      verify(images,times(2)).delete(key);
    }finally{db.update("DELETE FROM preservation_file_cleanup WHERE storage_key=?",key);}
  }
}
