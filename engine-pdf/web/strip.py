import pikepdf, re, sys, os
src_dir, dst_dir = sys.argv[1], sys.argv[2]
os.makedirs(dst_dir, exist_ok=True)
for f in sorted(os.listdir(src_dir)):
    if not f.endswith('.pdf'): continue
    pdf = pikepdf.open(os.path.join(src_dir,f))
    total=0
    for page in pdf.pages:
        try: data = page.Contents.read_bytes().decode('latin-1')
        except Exception: continue
        n = data.count('/ReversedChars BMC')
        if not n: continue
        data = re.sub(r'/ReversedChars BMC(.*?)EMC', r'\1', data, flags=re.S)
        page.Contents.write(data.encode('latin-1')); total+=n
    pdf.save(os.path.join(dst_dir,f))
    print(f, 'stripped', total)
