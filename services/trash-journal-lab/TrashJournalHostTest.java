package cv.app;

import java.io.*;
import java.nio.file.*;
import java.util.*;

/** Exercises the exact production Java journal on host NIO. All bytes are synthetic. */
public final class TrashJournalHostTest {
    static int passed=0;
    interface Case { void run() throws Exception; }
    static final String[] files=RestoreJournalV2.TRASH_FILES;
    static Map<String,String> old(boolean restore){
        Map<String,String> m=new LinkedHashMap<>();
        m.put("document.json",restore?"old-other-cv":"old-active-cv+other");
        m.put("versions.json","versions-old");m.put("sync.json",restore?"old-delete-intent":"old-no-intent");
        m.put("draft.json","latest-unsaved-draft");m.put("trash.json",restore?"stash-complete-cv":"existing-empty-trash");
        return m;
    }
    static Map<String,String> next(boolean restore){
        Map<String,String> m=new LinkedHashMap<>();
        m.put("document.json",restore?"other+restored-new-id":"other-only");
        m.put("versions.json","versions-new");m.put("sync.json",restore?"old-delete-intent":"new-explicit-delete-intent");
        m.put("draft.json",null);m.put("trash.json",restore?"retired-stash":"stash-complete-latest-cv");
        return m;
    }
    static void write(File root,Map<String,String> bytes)throws IOException{
        for(var e:bytes.entrySet())if(e.getValue()!=null)Files.writeString(new File(root,e.getKey()).toPath(),e.getValue());
    }
    static File fixture(File parent,String label,boolean restore)throws IOException {
        File root=new File(parent,label);if(!root.mkdir())throw new IOException("fixture exists");write(root,old(restore));return root;
    }
    static File stage(File root,boolean restore)throws IOException {
        File s=new File(root,".cv-restore-stage-"+UUID.randomUUID());
        if(!s.mkdir())throw new IOException("stage exists");write(s,next(restore));return s;
    }
    static Map<String,String> read(File root)throws IOException{
        Map<String,String> m=new LinkedHashMap<>();
        for(String name:files){File f=new File(root,name);m.put(name,f.exists()?Files.readString(f.toPath()):null);}return m;
    }
    static void check(boolean ok,String m){if(!ok)throw new AssertionError(m);}
    static void same(File root,Map<String,String> wanted)throws IOException{check(read(root).equals(wanted),"fixture bytes differ");}
    static void expectedIO(Case c)throws Exception{try{c.run();throw new AssertionError("Expected IOException");}catch(IOException expected){}}
    static void test(String label,Case c)throws Exception{c.run();passed++;System.out.println("PASS "+label);}
    static void childKill(File parent,String operation,int at)throws Exception {
        boolean restore=operation.equals("restore");File s=stage(parent,restore);
        RestoreJournalV2.commitWithTrash(parent,s,i->{if(i==at)Runtime.getRuntime().halt(77);});
        throw new AssertionError("No crash injected");
    }
    static void kill(File root,boolean restore,int at)throws Exception{
        String java=new File(System.getProperty("java.home"),"bin/java").getPath();
        Process p=new ProcessBuilder(java,"-cp",System.getProperty("java.class.path"),TrashJournalHostTest.class.getName(),"child",root.getPath(),restore?"restore":"delete",Integer.toString(at)).inheritIO().start();
        check(p.waitFor()==77,"child must terminate at exact stage");
    }
    public static void main(String[] args)throws Exception {
        if(args[0].equals("child")){childKill(new File(args[1]),args[2],Integer.parseInt(args[3]));return;}
        File parent=Files.createTempDirectory("cv-trash-journal-synthetic-").toFile();
        for(boolean restore:new boolean[]{false,true}){
            String op=restore?"restore":"delete";
            test(op+" commit all five and retire draft",()->{
                File r=fixture(parent,op+"-success",restore);RestoreJournalV2.commitWithTrash(r,stage(r,restore),RestoreJournalV2.NONE);
                same(r,next(restore));check(!RestoreJournalV2.recover(r),"no pending");
            });
            for(int i=-1;i<5;i++){final int at=i;
                test(op+" IOException at "+at+" exact rollback",()->{
                    File r=fixture(parent,op+"-io-"+at,restore);
                    expectedIO(()->RestoreJournalV2.commitWithTrash(r,stage(r,restore),n->{if(n==at)throw new IOException("synthetic");}));
                    same(r,old(restore));check(!RestoreJournalV2.recover(r),"journal retired");
                });
                test(op+" real process halt at "+at+" startup recovery",()->{
                    File r=fixture(parent,op+"-kill-"+at,restore);kill(r,restore,at);
                    check(new File(r,RestoreJournalV2.PENDING).isDirectory(),"pending remains");
                    check(RestoreJournalV2.recover(r),"rollback performed");same(r,old(restore));check(!RestoreJournalV2.recover(r),"idempotent");
                });
            }
        }
        test("legacy four-file pending manifest retains independent trash",()->{
            File r=fixture(parent,"legacy",false);File s=stage(r,false);
            try{RestoreJournalV2.commit(r,s,i->{if(i==2)throw new Crash();});throw new AssertionError();}catch(Crash expected){}
            check(RestoreJournalV2.recover(r),"legacy recovery");same(r,old(false));
        });
        test("missing staged trash rejects before mutation",()->{
            File r=fixture(parent,"missing-stage",false);File s=stage(r,false);Files.delete(new File(s,"trash.json").toPath());
            expectedIO(()->RestoreJournalV2.commitWithTrash(r,s,RestoreJournalV2.NONE));same(r,old(false));check(!RestoreJournalV2.recover(r),"not armed");
        });
        test("corrupt saved trash refuses recovery before touching any current target",()->{
            File r=fixture(parent,"bad-trash",true);kill(r,true,2);Map<String,String> split=read(r);
            Files.writeString(new File(r,RestoreJournalV2.PENDING+"/trash.json").toPath(),"tampered");
            expectedIO(()->RestoreJournalV2.recover(r));same(r,split);check(new File(r,RestoreJournalV2.PENDING).isDirectory(),"pending retained");
        });
        test("rollback obstruction retains journal, retry restores complete old copy",()->{
            File r=fixture(parent,"rollback-retry",false);kill(r,false,4);
            File t=new File(r,"trash.json");Files.delete(t.toPath());check(t.mkdir(),"obstruction");
            expectedIO(()->RestoreJournalV2.recover(r));check(new File(r,RestoreJournalV2.PENDING).isDirectory(),"pending");
            Files.delete(t.toPath());check(RestoreJournalV2.recover(r),"retry");same(r,old(false));
        });
        test("original absent trash is explicitly restored as absent",()->{
            File r=fixture(parent,"absent-trash",false);Files.delete(new File(r,"trash.json").toPath());Map<String,String> orig=read(r);
            kill(r,false,4);check(RestoreJournalV2.recover(r),"recover");same(r,orig);
        });
        System.out.println(passed+"/"+passed+" actual host Java journal cases passed");
    }
    static final class Crash extends Error {}
}
