export function downloadFormat(filename:string):{name:string;extensions:string[]}|null {
 if(/[<>:"/\\|?*\x00-\x1f]/.test(filename))return null;
 if(filename.includes("..")||filename.endsWith(".")||filename.endsWith(" "))return null;
 if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\s*\.|\s*$)/i.test(filename))return null;
 const extension=/\.(yaml|json|owproject)$/i.exec(filename)?.[1]?.toLowerCase();
 if(extension==='yaml')return {name:'Auto Ontology 原生模型',extensions:['yaml']};
 if(extension==='json')return {name:'本地诊断报告',extensions:['json']};
 if(extension==='owproject')return {name:'语义工作台项目备份（含审核历史）',extensions:['owproject']};
 return null;
}
