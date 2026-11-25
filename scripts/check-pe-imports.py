"""Static PE import/delay-import analysis only; does not execute Windows binaries."""
from pathlib import Path
import struct,json,re
root=Path('release-v8/win-unpacked')

def inspect(path):
    data=path.read_bytes()
    def u16(offset):return struct.unpack_from('<H',data,offset)[0]
    def u32(offset):return struct.unpack_from('<I',data,offset)[0]
    if data[:2]!=b'MZ':raise ValueError('not PE')
    pe=u32(0x3c)
    if data[pe:pe+4]!=b'PE\0\0':raise ValueError('bad PE signature')
    machine=u16(pe+4);count=u16(pe+6);optional=pe+24;magic=u16(optional)
    directories=optional+(112 if magic==0x20b else 96)
    image_base=struct.unpack_from('<Q' if magic==0x20b else '<I',data,optional+(24 if magic==0x20b else 28))[0]
    section_start=optional+u16(pe+20)
    sections=[(u32(section_start+i*40+12),max(u32(section_start+i*40+8),u32(section_start+i*40+16)),u32(section_start+i*40+20))for i in range(count)]
    def offset(rva):
        for base,length,raw in sections:
            if base<=rva<base+length:return raw+rva-base
        if rva<u32(optional+60):return rva
        raise ValueError('unmapped RVA')
    def text(rva):
        start=offset(rva);end=data.index(b'\0',start,start+1024);return data[start:end].decode('ascii')
    imports=[]
    rva=u32(directories+8)
    if rva:
        table=offset(rva)
        for i in range(10000):
            entry=table+i*20
            fields=struct.unpack_from('<IIIII',data,entry)
            if not any(fields):break
            imports.append(text(fields[3]))
    delayed=[];rva=u32(directories+13*8)
    if rva:
        table=offset(rva)
        for i in range(10000):
            fields=struct.unpack_from('<IIIIIIII',data,table+i*32)
            if not any(fields):break
            name_rva=fields[1] if fields[0]&1 else fields[1]-image_base
            delayed.append(text(name_rva))
    return {'file':path.relative_to(root).as_posix(),'machine':hex(machine),'imports':sorted(set(imports)),'delay_imports':sorted(set(delayed))}

results=[inspect(path)for path in sorted(root.rglob('*'))if path.is_file()and path.suffix.lower()in['.dll','.exe']]
assert results
assert next(r for r in results if r['file']=='语义工作台 Ontology Workbench.exe')['machine']=='0x8664'
present={p.name.lower()for p in root.rglob('*')if p.is_file()}
missing_crt=sorted({name for r in results for name in r['imports']+r['delay_imports']if re.match(r'^(vcruntime|msvcp|msvcr|concrt)\d+.*\.dll$',name,re.I)and name.lower()not in present})
assert not missing_crt, missing_crt
print(json.dumps({'status':'passed','target_application_machine':'AMD64 / x64','pe_files_analyzed':len(results),'unbundled_direct_or_delay_vc_runtime_imports':missing_crt,'limitations':'Static imports only; Windows OS DLL resolution, driver paths and native clean-machine startup remain untested.','files':results},indent=2))
