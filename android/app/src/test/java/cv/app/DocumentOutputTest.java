package cv.app;

import org.junit.Test;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import static org.junit.Assert.*;

public class DocumentOutputTest {
    private static final byte[] BYTES = { 0, 1, 2, -1 };
    private static class Recording extends ByteArrayOutputStream {
        boolean closed;
        @Override public void close() throws IOException { closed = true; super.close(); }
    }

    @Test public void writesAllBytesAndCloses() throws IOException {
        Recording out = new Recording();
        DocumentOutput.write(out, BYTES);
        assertArrayEquals(BYTES, out.toByteArray());
        assertTrue(out.closed);
    }

    @Test public void nullProviderStreamIsFailure() {
        assertThrows(IOException.class, () -> DocumentOutput.write(null, BYTES));
    }

    @Test public void writeExceptionIsFailureAndStreamCloses() {
        final boolean[] closed = { false };
        OutputStream out = new OutputStream() {
            @Override public void write(int b) throws IOException { throw new IOException("write"); }
            @Override public void close() { closed[0] = true; }
        };
        assertThrows(IOException.class, () -> DocumentOutput.write(out, BYTES));
        assertTrue(closed[0]);
    }

    @Test public void closeExceptionIsFailure() {
        OutputStream out = new ByteArrayOutputStream() {
            @Override public void close() throws IOException { throw new IOException("close"); }
        };
        assertThrows(IOException.class, () -> DocumentOutput.write(out, BYTES));
    }
}
