package com.cvapp.pdf;
/** Host-side ABI fixture with the exact JVM signatures of the Kotlin production object. */
public final class TypstNative {
    static { System.loadLibrary("cvtypst"); }
    public static native RenderOut renderLevel(String template, String data, int level, byte[][] fonts, String hash);
    public static native RenderOut renderLevelFoot(String template, String data, int level, byte[][] fonts, String hash, int foot);
}
