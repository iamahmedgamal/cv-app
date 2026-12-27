import pathlib, subprocess, sys, tempfile, unittest
HERE=pathlib.Path(__file__).resolve().parent
UID="fictional_qa_google_subject_01"
class Generator(unittest.TestCase):
 def run_g(self,project,target,uid=UID):
  return subprocess.run([sys.executable,str(HERE/"generate.py"),"--project",project,"--output",str(target)],input=uid+"\n",text=True,capture_output=True)
 def test_private_generation_exactly_one_guard(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)/"firestore.staging.generated.rules"
   r=self.run_g("cvlineo-staging",p);self.assertEqual(r.returncode,0)
   self.assertEqual(p.read_text(),(HERE/"firestore.staging.template.rules").read_text().replace("function qaUid() { return ''; }",f"function qaUid() {{ return '{UID}'; }}"))
   self.assertEqual(p.stat().st_mode & 0o777,0o600)
   self.assertNotIn(UID,r.stdout)
   self.assertNotEqual(self.run_g("cvlineo-staging",p).returncode,0)
 def test_wrong_project_or_filename(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)/"firestore.staging.generated.rules"
   self.assertNotEqual(self.run_g("rafeeq-cv",p).returncode,0);self.assertFalse(p.exists())
   q=p.with_name("firestore.rules");self.assertNotEqual(self.run_g("cvlineo-staging",q).returncode,0);self.assertFalse(q.exists())
 def test_injection_or_placeholder(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)/"firestore.staging.generated.rules"
   for uid in ("", "example_placeholder_uid_1234", "x"*20+"'; allow read: if true;"):
    self.assertNotEqual(self.run_g("cvlineo-staging",p,uid).returncode,0);self.assertFalse(p.exists())
if __name__=="__main__": unittest.main()
