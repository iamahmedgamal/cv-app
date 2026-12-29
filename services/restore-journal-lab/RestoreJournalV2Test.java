import java.io.*;
import java.nio.file.*;
import java.util.*;

final class RestoreJournalV2Test {
    interface Throwing { void run() throws Exception; }
    static final class Crash extends Error {}
    static int passed=0;
    private static File root;
    static File fixture(String id) throws IOException {
        File r=new File(root,id);if(!r.mkdir())throw new IOException("fixture exists");
        write(new File(r,"document.json"),"old-document");write(new File(r,"versions.json"),"old-versions");write(new File(r,"draft.json"),"old-draft"); // no sync.json
        return r;
    }
    static File stage(File r) throws IOException {
        File s=new File(r,".cv-restore-stage-"+UUID.randomUUID());if(!s.mkdir())throw new IOException("stage exists");
        write(new File(s,"document.json"),"new-document");write(new File(s,"versions.json"),"new-versions");write(new File(s,"sync.json"),"new-sync");return s;
    }
    static void write(File f,String s)throws IOException {Files.writeString(f.toPath(),s);}
    static void eq(File r,String name,String s)throws IOException {File f=new File(r,name);if(s==null){if(f.exists())throw new AssertionError(name+" should be absent");}else if(!s.equals(Files.readString(f.toPath())))throw new AssertionError(name);}
    static void old(File r)throws IOException{eq(r,"document.json","old-document");eq(r,"versions.json","old-versions");eq(r,"sync.json",null);eq(r,"draft.json","old-draft");}
    static void fresh(File r)throws IOException{eq(r,"document.json","new-document");eq(r,"versions.json","new-versions");eq(r,"sync.json","new-sync");eq(r,"draft.json",null);}
    static void test(String name,Throwing f)throws Exception{f.run();System.out.println("PASS "+name);passed++;}
    static void expectedIo(Throwing f)throws Exception{try{f.run();throw new AssertionError("Expected IOException");}catch(IOException e){}}
    public static void main(String[] args)throws Exception {
        root=new File(args[0]);if(!root.mkdir())throw new IOException("run dir exists");
        test("commit replaces four files preserving absent draft",()->{File r=fixture("success");RestoreJournalV2.commit(r,stage(r),RestoreJournalV2.NONE);fresh(r);if(RestoreJournalV2.recover(r))throw new AssertionError();});
        for(int k=0;k<4;k++){final int at=k;
            test("IOException after file "+at+" restores exact original bytes",()->{File r=fixture("io"+at);expectedIo(()->RestoreJournalV2.commit(r,stage(r),i->{if(i==at)throw new IOException("injected");}));old(r);if(RestoreJournalV2.recover(r))throw new AssertionError();});
            test("process-crash simulation after file "+at+" startup rollback",()->{File r=fixture("crash"+at);try{RestoreJournalV2.commit(r,stage(r),i->{if(i==at)throw new Crash();});throw new AssertionError();}catch(Crash expected){}if(!RestoreJournalV2.recover(r))throw new AssertionError();old(r);if(RestoreJournalV2.recover(r))throw new AssertionError();});
        }
        test("missing original journal payload fails closed before changing any current target",()->{
            File r=fixture("missing");try{RestoreJournalV2.commit(r,stage(r),i->{if(i==1)throw new Crash();});}catch(Crash expected){}
            File pend=new File(r,RestoreJournalV2.PENDING);Files.delete(new File(pend,"versions.json").toPath());
            expectedIo(()->RestoreJournalV2.recover(r));eq(r,"document.json","new-document");eq(r,"versions.json","new-versions");if(!pend.isDirectory())throw new AssertionError();
        });
        test("tampered saved payload fails closed before mutation",()->{
            File r=fixture("badHash");try{RestoreJournalV2.commit(r,stage(r),i->{if(i==1)throw new Crash();});}catch(Crash expected){}
            File pend=new File(r,RestoreJournalV2.PENDING);write(new File(pend,"versions.json"),"corrupt");
            expectedIo(()->RestoreJournalV2.recover(r));eq(r,"document.json","new-document");eq(r,"versions.json","new-versions");if(!pend.isDirectory())throw new AssertionError();
        });
        test("rollback failure retains pending; retry restores complete original",()->{
            File r=fixture("retry");try{RestoreJournalV2.commit(r,stage(r),i->{if(i==2)throw new Crash();});}catch(Crash expected){}
            File target=new File(r,"versions.json");Files.delete(target.toPath());if(!target.mkdir())throw new IOException("fixture directory");
            expectedIo(()->RestoreJournalV2.recover(r));if(!new File(r,RestoreJournalV2.PENDING).isDirectory())throw new AssertionError();
            Files.delete(target.toPath());if(!RestoreJournalV2.recover(r))throw new AssertionError();old(r);
        });
        test("incomplete stage rejected before any change",()->{File r=fixture("invalid");File s=stage(r);Files.delete(new File(s,"versions.json").toPath());expectedIo(()->RestoreJournalV2.commit(r,s,RestoreJournalV2.NONE));old(r);});
        System.out.println(passed+"/"+passed+" host journal tests passed (not device or app lifecycle proof)");
    }
}
