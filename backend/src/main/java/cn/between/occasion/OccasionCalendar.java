package cn.between.occasion;

import cn.between.activity.ActivityContracts.ActivityView;
import static cn.between.occasion.OccasionContracts.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

public final class OccasionCalendar {
  private static final DateTimeFormatter UTC=DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
  private OccasionCalendar() {}
  public static String activity(ActivityView row) {
    return event("activity-"+row.id(),row.revision(),row.title(),row.description(),row.location(),row.startsAt().toInstant(),row.endsAt().toInstant(),null,row.reminder(),"CANCELLED".equals(row.status()));
  }
  public static String anniversary(AnniversaryView row) {
    var start=row.nextDate().atTime(9,0).atZone(OccasionDates.ZONE).toInstant();
    String rule= row.occurredOn().getMonthValue()==2 && row.occurredOn().getDayOfMonth()==29
      ? "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1" : "FREQ=YEARLY";
    return event("anniversary-"+row.id(),row.revision(),row.title(),row.description(),"",start,start.plusSeconds(3600),rule,row.reminder(),false);
  }
  private static String event(String uid,long revision,String title,String description,String location,Instant start,Instant end,String rule,Reminder reminder,boolean cancelled) {
    var lines=new ArrayList<String>(List.of("BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Between//Occasions//ZH-CN","CALSCALE:GREGORIAN","BEGIN:VEVENT",
      "UID:"+uid+"@between.local","DTSTAMP:"+UTC.format(Instant.now()),"SEQUENCE:"+revision,"DTSTART:"+UTC.format(start),"DTEND:"+UTC.format(end),
      "SUMMARY:"+escape(title),"DESCRIPTION:"+escape(description),"LOCATION:"+escape(location),"STATUS:"+(cancelled?"CANCELLED":"CONFIRMED")));
    if(rule!=null) lines.add("RRULE:"+rule);
    if(reminder.enabled() && !cancelled) lines.addAll(List.of("BEGIN:VALARM","ACTION:DISPLAY","DESCRIPTION:"+escape(title),"TRIGGER:-PT"+reminder.minutesBefore()+"M","END:VALARM"));
    lines.addAll(List.of("END:VEVENT","END:VCALENDAR"));
    return String.join("\r\n",lines.stream().map(OccasionCalendar::fold).toList())+"\r\n";
  }
  private static String escape(String value) {return value.replace("\\","\\\\").replace("\r\n","\n").replace("\r","\n").replace("\n","\\n").replace(";","\\;").replace(",","\\,");}
  private static String fold(String line) {
    var result=new StringBuilder(); int bytes=0;
    for(int cp:line.codePoints().toArray()) {
      String value=new String(Character.toChars(cp)); int length=value.getBytes(StandardCharsets.UTF_8).length;
      if(bytes+length>75) {result.append("\r\n " );bytes=1;}
      result.append(value);bytes+=length;
    }
    return result.toString();
  }
}
