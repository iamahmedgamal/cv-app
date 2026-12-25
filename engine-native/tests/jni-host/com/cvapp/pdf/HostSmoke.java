package com.cvapp.pdf;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/** Actual host library is loaded through JNI; test fixture is synthetic and block-free. */
public final class HostSmoke {
    private static void check(boolean b,String m){if(!b)throw new AssertionError(m);}
    private static void pdf(RenderOut x){check(x!=null&&x.pageCount>0&&x.pdf.length>5&&new String(x.pdf,0,5,StandardCharsets.US_ASCII).equals("%PDF-"),"invalid native PDF");}
    private static void reject(Runnable action){try{action.run();throw new AssertionError("bad native request accepted");}catch(TypstRenderException expected){check(expected.getMessage()!=null&&!expected.getMessage().isEmpty(),"missing diagnostic");}}
    public static void main(String[] args)throws Exception {
        if(args.length!=2)throw new IllegalArgumentException("contracts fonts directory and output directory required");
        Path dir=Path.of(args[0]),out=Path.of(args[1]);Files.createDirectories(out);
        byte[][] fonts=new byte[5][];
        String[] names={"NotoSans-Regular.ttf","NotoSans-Bold.ttf","NotoNaskhArabic-Regular.ttf","NotoNaskhArabic-Bold.ttf","NotoEmoji-Regular.ttf"};
        for(int i=0;i<fonts.length;i++)fonts[i]=Files.readAllBytes(dir.resolve(names[i]));
        String template="#set document(keywords: (\"tpl-\" + sys.inputs.at(\"tplhash\"),))\n#set text(font: (\"Noto Sans\", \"Noto Naskh Arabic\"))\nSynthetic CV — اختبار\n#pagebreak()\nFooter flag: #sys.inputs.at(\"foot\")";
        String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(template.getBytes(StandardCharsets.UTF_8))).substring(0,12);
        RenderOut legacy=TypstNative.renderLevel(template,"{}",0,fonts,hash),foot0=TypstNative.renderLevelFoot(template,"{}",0,fonts,hash,0),foot1=TypstNative.renderLevelFoot(template,"{}",0,fonts,hash,1);
        pdf(legacy);pdf(foot0);pdf(foot1);check(legacy.pageCount==2&&foot0.pageCount==2&&foot1.pageCount==2,"unexpected page count");
        Files.write(out.resolve("legacy.pdf"),legacy.pdf);Files.write(out.resolve("foot0.pdf"),foot0.pdf);Files.write(out.resolve("foot1.pdf"),foot1.pdf);
        reject(()->TypstNative.renderLevel(template,"{}",0,fonts,"000000000000"));
        reject(()->TypstNative.renderLevel(template,"{}",0,fonts,null));
        reject(()->TypstNative.renderLevelFoot(template,"{}",0,fonts,hash,2));
        reject(()->TypstNative.renderLevel(template,"{}",0,new byte[0][],hash));
        byte[] original=fonts[0].clone();fonts[0][500]^=1;reject(()->TypstNative.renderLevel(template,"{}",0,fonts,hash));fonts[0]=original;
        System.out.println("PASS actual host JNI legacy and footer0/footer1, five malformed requests rejected");
    }
}
