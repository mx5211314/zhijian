package cn.between.ledger;

import com.fasterxml.jackson.core.*;
import com.fasterxml.jackson.databind.*;
import java.io.IOException;

/** 金额只接受十进制文本，防止客户端浮点计算误差被静默转换。 */
public class LedgerAmountDeserializer extends JsonDeserializer<String> {
  @Override public String deserialize(JsonParser parser, DeserializationContext context) throws IOException {
    if (!parser.hasToken(JsonToken.VALUE_STRING)) {
      context.reportInputMismatch(String.class, "金额必须使用十进制字符串");
    }
    return parser.getText();
  }
}
