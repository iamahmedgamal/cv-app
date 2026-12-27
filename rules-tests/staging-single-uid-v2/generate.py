#!/usr/bin/env python3
"""Create private staging rules only; no deployment. UID is read from stdin."""
from pathlib import Path
import argparse
import re
import sys
p=argparse.ArgumentParser(description=__doc__)
p.add_argument("--project",required=True)
p.add_argument("--output",type=Path,required=True)
args=p.parse_args()
if args.project!="cvlineo-staging": p.error("Only exact isolated staging project supported")
uid=sys.stdin.readline().rstrip("\n")
if not re.fullmatch(r"[A-Za-z0-9_-]{20,128}",uid) or uid.lower().startswith(("example","placeholder","testuid","youruid")):
    p.error("Missing or invalid verified staging Firebase UID")
if args.output.name!="firestore.staging.generated.rules" or args.output.exists():
    p.error("Refuse unnamed or existing output")
template=Path(__file__).with_name("firestore.staging.template.rules").read_text()
literal="function qaUid() { return ''; }"
if template.count(literal)!=1: p.error("Unexpected template")
try:
    with args.output.open("x",encoding="utf-8") as f: f.write(template.replace(literal,f"function qaUid() {{ return '{uid}'; }}"))
    args.output.chmod(0o600)
except OSError: p.error("Cannot create private output")
print("Private staging-only rules generated; not deployed.")
