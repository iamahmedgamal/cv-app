package cv.app;

import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

/**
 * Restore journal v2; all callers serialize the entire collection lifecycle. A caller must serialize the entire
 * collection lifecycle and recover before any store/draft read. Android rename uses its API24-compatible path. Host NIO never deletes first.
 */
public final class RestoreJournalV2 {
    static final String[] FILES = {"document.json","versions.json","sync.json","draft.json"};
    static final String[] TRASH_FILES = {"document.json","versions.json","sync.json","draft.json","trash.json"};
    static final String PENDING = ".cv-restore-pending";
    static final String MANIFEST = ".manifest";
    public interface Fault { void afterInstall(int i) throws IOException; }
    static final Fault NONE = i -> {};
    private RestoreJournalV2() {}

    static void commit(File root, File stage, Fault fault) throws IOException {
        commitFiles(root,stage,fault,FILES);
    }
    /** Same rollback protocol, with the private trash included in the atomic group. */
    static void commitWithTrash(File root, File stage, Fault fault) throws IOException {
        commitFiles(root,stage,fault,TRASH_FILES);
    }
    private static void commitFiles(File root, File stage, Fault fault, String[] files) throws IOException {
        if (!root.isDirectory() || !stage.isDirectory() || !stage.getCanonicalFile().getParentFile().equals(root.getCanonicalFile())
                || !stage.getName().startsWith(".cv-restore-stage-")) throw new IOException("Invalid stage");
        if (!new File(stage, "document.json").isFile() || !new File(stage, "versions.json").isFile()
                || new File(stage, "draft.json").exists()
                || (files==TRASH_FILES && (!new File(stage,"trash.json").isFile() || !new File(stage,"sync.json").isFile()))) throw new IOException("Incomplete stage");
        File pending = new File(root,PENDING);
        if (pending.exists()) throw new IOException("Recovery required");
        File prep = new File(root,".cv-restore-prepare-"+UUID.randomUUID());
        if (!prep.mkdir()) throw new IOException("Cannot create journal");
        boolean armed=false;
        try {
            // Manifest is explicit about absent files, never infer absence from a missing payload.
            Properties expected=new Properties();
            for (String name:files) {
                File old=new File(root,name), saved=new File(prep,name);
                if (old.exists()) { copySync(old,saved); expected.setProperty(name,digest(saved)); }
                else expected.setProperty(name,"absent");
            }
            try(FileOutputStream f=new FileOutputStream(new File(prep,MANIFEST))) {
                expected.store(f,"CV restore original bytes");f.getFD().sync();
            }
            validate(prep); move(prep,pending); armed=true;
            if(files==TRASH_FILES)fault.afterInstall(-1); // armed, no source file mutated yet
            for(int i=0;i<files.length;i++) { install(new File(stage,files[i]),new File(root,files[i]));fault.afterInstall(i); }
            retire(root,pending);armed=false;
        } catch(IOException failure) {
            if(armed) {
                try { recover(root); armed=false; }
                catch(IOException rollback) { failure.addSuppressed(rollback); }
            }
            throw failure;
        } finally { if(!armed) removeFlat(prep); }
    }

    /** Validate ALL originals before touching ANY current target. Fail closed if journal is inconsistent. */
    static boolean recover(File root) throws IOException {
        File pending=new File(root,PENDING);
        if(!pending.exists())return false;
        Properties p=validate(pending);
        for(String name:manifestFiles(p)) {
            if("absent".equals(p.getProperty(name)))deleteRegularIfPresent(new File(root,name));
            else install(new File(pending,name),new File(root,name));
        }
        retire(root,pending);return true;
    }

    private static Properties validate(File dir) throws IOException {
        if(!dir.isDirectory())throw new IOException("Invalid restore journal");
        Properties p=new Properties();
        try(InputStream f=new FileInputStream(new File(dir,MANIFEST))){p.load(f);}
        for(String n:manifestFiles(p)) {
            String v=p.getProperty(n);File f=new File(dir,n);
            if(v==null || ("absent".equals(v)?f.exists():!v.matches("[a-f0-9]{64}")||!f.isFile()||!v.equals(digest(f))))
                throw new IOException("Original missing or corrupt: "+n);
        }
        return p;
    }
    /** Old four-file pending manifests remain recoverable after upgrade. Reject unknown keys. */
    private static String[] manifestFiles(Properties p) throws IOException {
        Set<String> keys=p.stringPropertyNames();
        if(keys.equals(new HashSet<>(Arrays.asList(FILES))))return FILES;
        if(keys.equals(new HashSet<>(Arrays.asList(TRASH_FILES))))return TRASH_FILES;
        throw new IOException("Invalid journal manifest paths");
    }
    private static void install(File source,File target) throws IOException {
        if(!source.exists()){deleteRegularIfPresent(target);return;}
        File tmp=File.createTempFile(".cv-restore-",".tmp",target.getParentFile());
        try{copySync(source,tmp);if(target.exists()&&!target.isFile())throw new IOException("Refusing non-file target");move(tmp,target);}
        finally{tmp.delete();}
    }
    private static void deleteRegularIfPresent(File f) throws IOException {
        if(f.exists()&&(!f.isFile()||!f.delete()))throw new IOException("Refusing or cannot remove "+f.getName());
    }
    private static void retire(File root,File pending) throws IOException {
        File retired=new File(root,".cv-restore-retired-"+UUID.randomUUID());
        move(pending,retired);removeFlat(retired);
    }
    static void move(File from,File to) throws IOException {
        if(System.getProperty("java.vm.name","").contains("Dalvik") || System.getProperty("java.runtime.name","").contains("Android")) {
            if(!from.renameTo(to))throw new IOException("Android rename failed: "+to.getName());
        } else JvmMove.atomically(from,to);
    }
    /** Isolated helper keeps Android runtime path independent of API26 Files.move. */
    private static final class JvmMove {
        static void atomically(File a,File b) throws IOException { Files.move(a.toPath(),b.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING); }
    }
    private static void copySync(File from,File to) throws IOException {
        if(!from.isFile())throw new IOException("Not regular file");
        try(InputStream in=new FileInputStream(from);FileOutputStream out=new FileOutputStream(to)) {
            byte[] buf=new byte[16384];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);out.getFD().sync();
        }
    }
    private static String digest(File f) throws IOException {
        try(InputStream in=new FileInputStream(f)) {
            MessageDigest d=MessageDigest.getInstance("SHA-256");byte[] buf=new byte[16384];int n;while((n=in.read(buf))!=-1)d.update(buf,0,n);
            StringBuilder s=new StringBuilder();for(byte b:d.digest())s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();
        }catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
    /** Only flat generated journal folders (no recursive deletion). Orphan cleanup not production-wired. */
    private static void removeFlat(File dir){File[] f=dir.listFiles();if(f!=null)for(File child:f)if(child.isFile())child.delete();dir.delete();}
}
