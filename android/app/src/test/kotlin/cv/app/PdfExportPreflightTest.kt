package cv.app

import cv.core.PdfResult
import org.junit.Test
import kotlin.test.*

class PdfExportPreflightTest {
 @Test fun unknownOrUnmeasuredLayoutNeverLaunchesPicker() {
  assertFalse(PdfExportPreflight.canLaunch(true,true,true,false,true,false))
  assertFalse(PdfExportPreflight.canLaunch(true,true,true,true,false,false))
  assertFalse(PdfExportPreflight.canLaunch(true,true,true,true,true,true))
  assertFalse(PdfExportPreflight.canLaunch(false,true,true,true,true,false))
  assertTrue(PdfExportPreflight.canLaunch(true,true,true,true,true,false))
  assertTrue(PdfExportPreflight.canLaunch(true,true,false,false,false,false))
 }
 @Test fun preparedResultIsOneShotAndRejectsStaleOrNonPdfBytes() {
  val slot=PreparedPdfSlot();val stamp=PdfExportStamp("test",1,2,false)
  assertFalse(slot.stage(stamp,stamp,PdfResult(byteArrayOf(),1,0,true)))
  val pdf=PdfResult("%PDF-test".toByteArray(),1,0,true)
  assertFalse(slot.stage(stamp,stamp.copy(revision=3),pdf))
  assertTrue(slot.stage(stamp,stamp,pdf));assertTrue(slot.hasPending(stamp))
  assertNull(slot.take(stamp.copy(epoch=2)));assertFalse(slot.hasPending(stamp))
  assertTrue(slot.stage(stamp,stamp,pdf));assertSame(pdf,slot.take(stamp));assertNull(slot.take(stamp))
 }
}
