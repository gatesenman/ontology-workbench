import React from "react";
import "./icons.css";
export const iconNames = ["add","folder-opened","save","export","beaker","sparkle","book","settings-gear","ellipsis","refresh","chevron-down","chevron-right","database","table","symbol-class","pass","circle-outline","references","symbol-namespace","close","loading","warning","error","info","check","shield","circle-filled","history","search","file-code","key","eye","debug-stop","play","package","verified","question","edit","files","project","checklist"] as const;
export type IconName = (typeof iconNames)[number];
export function Icon({name,spin=false}:{name:IconName;spin?:boolean}){return <span aria-hidden="true" className={`codicon codicon-${name}${spin?" icon-spin":""}`}/>;}
