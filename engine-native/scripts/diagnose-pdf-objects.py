#!/usr/bin/env python3
"""Read-only diagnostic of serialized PDF deltas, NOT a replacement acceptance gate.
The existing normalise-pdf.mjs strict digest result remains authoritative. This reports
whether identical decoded streams/objects differ in compressed representation/xref.
Requires pypdf; prints only object numbers, sizes and hashes, not CV text/links.
"""
import argparse, hashlib, json, pathlib, re
from pypdf import PdfReader
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject, StreamObject

# Exactly the existing gate's wall-clock/ID fields; no content/glyph/layout value is normalized.
MASKS = [
    (rb'/CreationDate\s*\(D:[^)]*\)', b'/CreationDate (D:MASKED)'),
    (rb'/ModDate\s*\(D:[^)]*\)', b'/ModDate (D:MASKED)'),
    (rb'/ID\s*\[\s*<[^>]*>\s*<[^>]*>\s*\]', b'/ID [<MASKED><MASKED>]'),
    (rb'/ID\s*\[\s*\([^)]*\)\s*\([^)]*\)\s*\]', b'/ID [(MASKED)(MASKED)]'),
    (rb'<xmp:CreateDate>[^<]*</xmp:CreateDate>', b'<xmp:CreateDate>MASKED</xmp:CreateDate>'),
    (rb'<xmp:ModifyDate>[^<]*</xmp:ModifyDate>', b'<xmp:ModifyDate>MASKED</xmp:ModifyDate>'),
    (rb'<xmpMM:InstanceID>[^<]*</xmpMM:InstanceID>', b'<xmpMM:InstanceID>MASKED</xmpMM:InstanceID>'),
    (rb'<xmpMM:DocumentID>[^<]*</xmpMM:DocumentID>', b'<xmpMM:DocumentID>MASKED</xmpMM:DocumentID>'),
]
def mask(b):
    for p,r in MASKS:b=re.sub(p,r,b)
    return b

def sha(b):return hashlib.sha256(b).hexdigest()

def refs(x, number, path=''):
    if isinstance(x,IndirectObject):
        if x.idnum==number:yield path
    elif isinstance(x,DictionaryObject):
        for key in x:yield from refs(x.raw_get(key),number,path+'/'+str(key).lstrip('/'))
    elif isinstance(x,ArrayObject):
        for i,v in enumerate(x):yield from refs(v,number,path+f'[{i}]')

def canonical(x, skip=frozenset()):
    if isinstance(x,IndirectObject):return ('ref',x.idnum,x.generation)
    if isinstance(x,DictionaryObject):return ('dict',tuple((str(k),canonical(x.raw_get(k))) for k in sorted(x.keys(),key=str) if str(k) not in skip))
    if isinstance(x,ArrayObject):return ('array',tuple(canonical(v) for v in x))
    if isinstance(x,bytes):return ('bytes',len(x),sha(bytes(x)))
    return(type(x).__name__,str(x))

def objects(reader):
    # This diagnostic intentionally refuses compressed/object-stream xrefs it cannot account for.
    if reader.xref_objStm:raise ValueError('object stream xref present; diagnostic cannot classify raw object slices')
    return {n:off for gen,entries in reader.xref.items() if gen!=65535 for n,off in entries.items() if n>0 and off>0}

def slices(blob,offsets):
    xref=re.search(rb'startxref\s+(\d+)\s+%%EOF\s*$',blob)
    if not xref:raise ValueError('could not locate xref tail')
    end=int(xref.group(1));starts=sorted((off,n) for n,off in offsets.items());out={}
    for i,(off,n) in enumerate(starts):out[n]=blob[off:starts[i+1][0] if i+1<len(starts) else end]
    return out,blob[end:]

def diagnose(native,web):
    raw_a,raw_b=native.read_bytes(),web.read_bytes();a,b=PdfReader(native),PdfReader(web)
    xa,xb=objects(a),objects(b);same_ids=set(xa)==set(xb)
    obj_a,tail_a=slices(raw_a,xa);obj_b,tail_b=slices(raw_b,xb)
    differences=[];compressed=[];volatile=[];annotations=0;page_contents=0;total_streams=0
    if not same_ids:differences.append({'objectIdSetDiff':True})
    for n in sorted(set(xa)&set(xb)):
        p,q=a.get_object(IndirectObject(n,0,a)),b.get_object(IndirectObject(n,0,b))
        stream=isinstance(p,StreamObject) and isinstance(q,StreamObject)
        if isinstance(p,DictionaryObject) and ('/Subtype' in p and str(p.get('/Subtype'))=='/Link'):annotations+=1
        if stream:
            total_streams+=1;dp,dq=p.get_data(),q.get_data();rp,rq=p._data,q._data
            is_metadata=str(p.get('/Type'))=='/Metadata' and str(q.get('/Type'))=='/Metadata'
            decoded_equal=mask(dp)==mask(dq) if is_metadata else dp==dq
            if not decoded_equal:differences.append({'object':n,'decodedStreamDiff':True,'metadata':is_metadata})
            if canonical(p,frozenset({'/Length'}))!=canonical(q,frozenset({'/Length'})):differences.append({'object':n,'streamDictDiff':True})
            if rp!=rq:
                # Incoming references distinguish page drawing streams from fonts, structure, annotations etc.
                parents=[]
                for k in sorted(set(xa)&set(xb)):
                    parent=a.get_object(IndirectObject(k,0,a))
                    for location in refs(parent,n):parents.append([k,str(parent.get('/Type','')) if isinstance(parent,DictionaryObject) else '',location])
                is_contents=any(t=='/Page' and loc.startswith('/Contents') for _,t,loc in parents)
                if is_contents:page_contents+=1
                if is_metadata and decoded_equal:volatile.append(n)
                elif decoded_equal:
                    compressed.append({'object':n,'filter':str(p.get('/Filter')),'pageContents':is_contents,'parents':parents,'nativeBytes':len(rp),'webBytes':len(rq),'decodedBytes':len(dp),'decodedSHA256':sha(dp),'nativeCompressedSHA256':sha(rp),'webCompressedSHA256':sha(rq)})
                # Raw object headers/trailers must also agree, except length when decoded data agrees.
                if decoded_equal:
                    pa=obj_a[n];pb=obj_b[n];sa=pa.find(b'stream\n');sb=pb.find(b'stream\n')
                    if sa<0 or sb<0: differences.append({'object':n,'unrecognizedStreamSyntax':True})
                    else:
                        ha=re.sub(rb'/Length\s+\d+',b'/Length MASKED_FOR_DIAGNOSIS',mask(pa[:sa]));hb=re.sub(rb'/Length\s+\d+',b'/Length MASKED_FOR_DIAGNOSIS',mask(pb[:sb]));ta=pa.rsplit(b'endstream',1)[-1];tb=pb.rsplit(b'endstream',1)[-1]
                        if ha!=hb or ta!=tb:differences.append({'object':n,'rawStreamHeaderTailDiffBeyondLength':True})
            elif mask(obj_a[n])!=mask(obj_b[n]):differences.append({'object':n,'rawStreamObjectDiffWithSameCompressedData':True})
        elif mask(obj_a[n])!=mask(obj_b[n]):differences.append({'object':n,'nonStreamRawObjectDiffBeyondVolatileMetadata':True})
    trailer_equal=canonical(a.trailer,frozenset({'/ID'}))==canonical(b.trailer,frozenset({'/ID'}))
    if not trailer_equal:differences.append({'trailerBeyondIDDiff':True})
    # Every object and decoded stream equal after original volatile fields only; xref offsets necessarily shift
    # because compressed bytes differ, not an independent semantic change. Never marks existing strict digest green.
    return {'case':native.name.removesuffix('.native.pdf'),'objectIdsEqual':same_ids,'objectsCompared':len(set(xa)&set(xb)),'streamsCompared':total_streams,'linkAnnotationObjects':annotations,'decodedObjectDifferences':differences,'sameDecodedObjectsExceptExistingVolatileMetadata':not differences,'equalDecodedDifferentCompressionStreams':compressed,'changedPageContentCompressionStreams':page_contents,'volatileMetadataStreams':volatile,'xrefOffsetsShifted':sum(xa[n]!=xb[n] for n in set(xa)&set(xb)),'nativeBytes':len(raw_a),'webBytes':len(raw_b),'trailerEqualExceptID':trailer_equal}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('directory',type=pathlib.Path);a=p.parse_args()
    cases=sorted(a.directory.glob('*.native.pdf'));assert cases,'no native PDFs';failures=0
    for f in cases:
        result=diagnose(f,f.with_name(f.name.replace('.native.pdf','.web.pdf')))
        failures+=not result['sameDecodedObjectsExceptExistingVolatileMetadata'];print(json.dumps(result))
    print(f'Diagnostic only: {len(cases)-failures}/{len(cases)} have equal raw non-stream and decoded semantic objects after existing volatile metadata.',file=__import__('sys').stderr)
    raise SystemExit(bool(failures))
