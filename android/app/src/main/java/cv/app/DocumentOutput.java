package cv.app;

import java.io.IOException;
import java.io.OutputStream;

/** A document-provider save succeeds only after a real stream wrote and closed. */
public final class DocumentOutput {
    private DocumentOutput() {}

    public static void write(OutputStream stream, byte[] contents) throws IOException {
        if (stream == null) throw new IOException("No output stream");
        try (OutputStream out = stream) {
            out.write(contents);
        }
    }
}
