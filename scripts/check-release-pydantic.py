"""Validate current exports with unmodified pinned NVIDIA schemas; no DB service."""
from pathlib import Path
import sys,json,subprocess
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'upstream'))
import yaml,pydantic
from auto_ontology.server.model_interchange.schemas import AutoOntologyModelDocument
commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'upstream',text=True).strip()
assert commit=='f3c310c7a279fcdfadf559d3fd7cd34e976d73e0'
evidence=root/'evidence/release-candidate-v8'
files=[evidence/'real-packaged-e2e/real-ai-reviewed-mapping.yaml',*sorted((evidence/'matrix').glob('*.yaml'))]
assert len(files)==6
results=[]
for file in files:
    value=AutoOntologyModelDocument.model_validate(yaml.safe_load(file.read_text()))
    results.append({'file':file.relative_to(root).as_posix(),'status':'passed','concepts':len(value.semantic_layer.concepts),'semanticFKs':len(value.semantic_layer.semantic_fks)})
report={'status':'passed','pinnedUpstream':commit,'pydantic':pydantic.__version__,'documents':results,'livePostgresIngest':False}
(evidence/'upstream-pydantic.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
