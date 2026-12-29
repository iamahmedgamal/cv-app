"""Verify exact packaged candidate ARM native binary and 16KB local data offset."""
import hashlib,json,struct,sys,zipfile
apk,expected=sys.argv[1:]
assert len(expected)==64 and all(c in '0123456789abcdef' for c in expected)
with zipfile.ZipFile(apk) as z,open(apk,"rb") as raw:
    native=[i for i in z.infolist() if i.filename.startswith("lib/") and i.filename.endswith(".so")]
    assert native and all(i.filename.startswith("lib/arm64-v8a/") for i in native),[i.filename for i in native]
    candidate=[i for i in native if i.filename=="lib/arm64-v8a/libcvtypst.so"]
    assert len(candidate)==1
    digest=hashlib.sha256(z.read(candidate[0])).hexdigest();assert digest==expected,digest
    for i in native:
        assert i.compress_type==zipfile.ZIP_STORED,"native library compressed: "+i.filename
        raw.seek(i.header_offset);header=raw.read(30);assert header[:4]==b'PK\x03\x04'
        name_len,extra_len=struct.unpack_from("<HH",header,26)
        off=i.header_offset+30+name_len+extra_len
        assert off%16384==0,(i.filename,off)
        print(json.dumps({"file":i.filename,"abi":"arm64-v8a","sha256":hashlib.sha256(z.read(i)).hexdigest(),"bytes":i.file_size,"local_data_offset":off,"stored":True,"page_alignment":16384}))
