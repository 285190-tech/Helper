// ==UserScript==
// @name         Helper Object Graph Explorer
// @namespace    https://github.com/285190-tech/Helper
// @version      0.1.0
// @description  Browse, search, inspect and edit the live page object graph.
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(()=>{var ie=Object.freeze(["number","string","boolean","null","undefined","bigint"]);function T(s){return s!==null&&(typeof s=="object"||typeof s=="function")}function S(s){if(s===null)return"null";let e=typeof s;return e==="number"?"number":e==="string"?"string":e==="boolean"?"boolean":e==="undefined"?"undefined":e==="bigint"?"bigint":e==="symbol"?"symbol":e==="function"?"function":Array.isArray(s)?"array":"object"}function J(s){try{return Object.prototype.toString.call(s).slice(8,-1)}catch{return"Object"}}function M(s,e){try{return{ok:!0,value:s[e]}}catch(t){return{ok:!1,error:t}}}function R(s){return s&&typeof s.message=="string"?s.message:String(s)}function oe(s){if(!T(s))return 0;try{return Array.isArray(s)?s.length:Object.getOwnPropertyNames(s).length}catch{return 0}}function _(s,e={}){let t=e.maxChildren??1e3,n=e.includeSymbols??!0;if(!T(s))return{children:[],total:0,truncated:!1};let r;try{r=Object.getOwnPropertyNames(s)}catch(d){return{children:[],total:0,truncated:!1,error:R(d)}}Array.isArray(s)&&(r=r.filter(d=>d!=="length"));let i=[];if(n)try{i=Object.getOwnPropertySymbols(s)}catch{i=[]}let o=r.length+i.length,a=o>t;return{children:(a?[...r,...i].slice(0,t):[...r,...i]).map(d=>{let c=typeof d=="symbol"?d.description?`Symbol(${d.description})`:"Symbol()":d,u=M(s,d);if(!u.ok)return{key:d,name:c,kind:"error",value:void 0,childCount:0,hasChildren:!1,error:R(u.error)};let m=u.value,f=oe(m);return{key:d,name:c,kind:S(m),value:m,childCount:f,hasChildren:f>0}}),total:o,truncated:a}}function K(s,e={}){let t=e.maxDepth??8,n=e.maxNodes??5e3,r=e.maxChildren??1e3,i=e.rootName??"root",o=[],a=!1,h=!1,p=new Set;function d(c,u,m,f){if(a)return;let v=S(c),b=T(c)&&p.has(c),x=_(c,{maxChildren:r});x.truncated&&(h=!0);let g={path:u,name:m,kind:v,value:c,depth:f,childCount:x.total,hasChildren:x.total>0,truncated:x.truncated,circular:b,depthLimited:!1};if(o.push(g),o.length>=n){a=!0;return}if(!(b||x.total===0)){if(f>=t){g.depthLimited=!0,h=!0;return}p.add(c);for(let w of x.children){let y=u===""?E([w.name]):`${u}.${E([w.name])}`;if(d(w.value,y,w.name,f+1),a)break}p.delete(c)}}return d(s,"",i,0),{nodes:o,scanned:o.length,capped:a,truncated:h}}function N(s){if(typeof s!="string")throw new TypeError(`parsePath expects a string, got ${typeof s}`);if(s==="")return[];let e=[],t="";for(let n=0;n<s.length;n+=1){let r=s[n];r==="\\"&&n+1<s.length?(t+=s[n+1],n+=1):r==="."?(e.push(t),t=""):t+=r}return e.push(t),e}function ae(s){return String(s).replace(/\\/g,"\\\\").replace(/\./g,"\\.")}function E(s){return s.map(ae).join(".")}function L(s,e){let t=N(e);if(t.length===0)return{ok:!0,parent:null,key:null,value:s};let n=s,r=null,i=null;for(let o of t){if(n==null)return{ok:!1,reason:`"${e}" does not exist (hit ${n===null?"null":"undefined"} before "${o}")`};if(!T(n))return{ok:!1,reason:`cannot read "${o}" of a ${S(n)}`};if(!(o in n))return{ok:!1,reason:`"${e}" does not exist ("${o}" is not a property)`};let a=M(n,o);if(!a.ok)return{ok:!1,reason:`reading "${o}" threw: ${R(a.error)}`};r=n,i=o,n=a.value}return{ok:!0,parent:r,key:i,value:n}}function W(s,e,t){let n=L(s,e);if(!n.ok)return n;if(n.parent===null)return{ok:!1,reason:"cannot replace the root object itself"};let r=null;try{r=Object.getOwnPropertyDescriptor(n.parent,n.key)}catch{r=null}if(r&&r.writable===!1&&typeof r.set!="function")return{ok:!1,reason:`"${e}" is not writable`};try{n.parent[n.key]=t}catch(o){return{ok:!1,reason:`assignment threw: ${R(o)}`}}let i=M(n.parent,n.key);return i.ok?Object.is(i.value,t)?{ok:!0,value:i.value}:{ok:!1,reason:"assignment did not take effect"}:{ok:!1,reason:`reading back "${e}" threw: ${R(i.error)}`}}var we=new Set(["name","kind","type","value","path"]),ke=[">=","<=","!=","~=","^=","$=","*=","=",">","<"];function Ce(s){let e=[],t="",n=!1;for(let r=0;r<s.length;r+=1){let i=s[r];i==='"'&&(r===0||s[r-1]!=="\\")?(n=!n,t+=i):!n&&/\s/.test(i)?t!==""&&(e.push(t),t=""):t+=i}return n?{ok:!1,reason:"unterminated quote in query"}:(t!==""&&e.push(t),{ok:!0,tokens:e})}function G(s){return s.length>=2&&s.startsWith('"')&&s.endsWith('"')?s.slice(1,-1).replace(/\\"/g,'"'):s}var Ee=/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;function Y(s){if(typeof s!="string"||!Ee.test(s))return null;let e=Number(s);return Number.isFinite(e)?e:null}function le(s){if(typeof s!="string")return{ok:!1,reason:"query must be a string"};let e=Ce(s);if(!e.ok)return e;let t=[];for(let n of e.tokens){let r=null,i=null,o=n;for(let a of ke){let h=n.indexOf(a);if(h>0){r=n.slice(0,h).toLowerCase(),i=a,o=n.slice(h+a.length);break}}if(r!==null){if(!we.has(r))return{ok:!1,reason:`unknown field "${r}" (expected name, kind, value or path)`};if(o==="")return{ok:!1,reason:`missing value after "${r}${i}"`};t.push({field:r==="type"?"kind":r,op:i,value:G(o),numeric:Y(G(o))})}else t.push({field:null,op:"contains",value:G(n),numeric:null})}return{ok:!0,terms:t}}function j(s,e,t){let n=s.toLowerCase(),r=t.toLowerCase();switch(e){case"=":return n===r;case"!=":return n!==r;case"~=":case"*=":case"contains":return n.includes(r);case"^=":return n.startsWith(r);case"$=":return n.endsWith(r);default:return!1}}function Se(s,e,t){let{op:n,value:r,numeric:i}=t;if(e==="number"||e==="bigint"){let o=typeof s=="bigint"?Number(s):s;if(n==="="||n==="!="||n===">"||n===">="||n==="<"||n==="<="){if(i===null)return!1;switch(n){case"=":return o===i;case"!=":return o!==i;case">":return o>i;case">=":return o>=i;case"<":return o<i;case"<=":return o<=i;default:return!1}}return j(String(s),n,r)}return e==="string"?n===">"||n===">="||n==="<"||n==="<="?!1:j(s,n,r):e==="boolean"?n==="="?r.toLowerCase()===String(s):n==="!="?r.toLowerCase()!==String(s):!1:e==="null"?n==="="?r.toLowerCase()==="null":n==="!="?r.toLowerCase()!=="null":!1:e==="undefined"?n==="="?r.toLowerCase()==="undefined":n==="!="?r.toLowerCase()!=="undefined":!1:n==="!="}function de(s,e){for(let t of e)if(t.field===null){let n=s.name.toLowerCase().includes(t.value.toLowerCase()),r=s.kind==="string"&&typeof s.value=="string"&&s.value.toLowerCase().includes(t.value.toLowerCase());if(!n&&!r)return!1}else if(t.field==="name"){if(!j(s.name,t.op,t.value))return!1}else if(t.field==="path"){if(!j(s.path,t.op,t.value))return!1}else if(t.field==="kind")if(t.op==="="){if(s.kind!==t.value.toLowerCase())return!1}else if(t.op==="!="){if(s.kind===t.value.toLowerCase())return!1}else return!1;else if(t.field==="value"&&!Se(s.value,s.kind,t))return!1;return!0}function H(s,e,t={}){let n=le(e);if(!n.ok)return n;let r=t.maxResults??500,i=K(s,{maxDepth:t.maxDepth??8,maxNodes:t.maxNodes??5e3,maxChildren:t.maxChildren??1e3,rootName:t.rootName??"root"}),o=[],a=!1;for(let h of i.nodes)if(h.path!==""&&de(h,n.terms)){if(o.length>=r){a=!0;break}o.push(h)}return{ok:!0,results:o,scanned:i.scanned,capped:i.capped,truncated:i.truncated||a,resultsTruncated:a}}var ve="[undefined]",Ne="[Circular]",Le="[Max depth]",Ae="[Truncated]";function z(s,e={}){let t=e.maxDepth??10,n=e.maxNodes??2e3,r=0,i=new Set;function o(a,h){if(r+=1,r>n)return Ae;if(a===null)return null;let p=typeof a;if(p==="number"||p==="string"||p==="boolean")return a;if(p==="undefined")return ve;if(p==="bigint")return`${a.toString()}n`;if(p==="symbol")return a.description?`[Symbol(${a.description})]`:"[Symbol]";if(p==="function")return a.name?`[Function ${a.name}]`:"[Function]";if(i.has(a))return Ne;if(h>=t)return Le;let d=J(a);if(d==="Date"){let u=a.getTime();return Number.isNaN(u)?"[Invalid Date]":a.toISOString()}if(d==="RegExp"||d==="Error")return String(a);if(d==="Promise"||d==="WeakMap"||d==="WeakSet"||d==="DataView")return`[${d}]`;if(d==="ArrayBuffer")return`[ArrayBuffer byteLength=${a.byteLength}]`;if(ArrayBuffer.isView(a)){i.add(a);let u=Array.from(a,m=>o(m,h+1));return i.delete(a),u}i.add(a);let c;if(d==="Map"){c=[];for(let[u,m]of a)if(c.push([o(u,h+1),o(m,h+1)]),r>n)break}else if(d==="Set"){c=[];for(let u of a)if(c.push(o(u,h+1)),r>n)break}else if(Array.isArray(a))c=a.map(u=>o(u,h+1));else{c={};let u;try{u=Object.keys(a)}catch(m){return i.delete(a),`[Getter threw: ${R(m)}]`}for(let m of u){let f=M(a,m);if(c[m]=f.ok?o(f.value,h+1):`[Getter threw: ${R(f.error)}]`,r>n)break}}return i.delete(a),c}return o(s,0)}function Q(s,e){if(typeof s!="string")return{ok:!1,reason:"input must be text"};switch(e){case"number":{let t=Y(s);return t===null?{ok:!1,reason:"expected a finite number like 42, -1.5 or 1e3 (no leading zeros, no hex)"}:{ok:!0,value:t}}case"boolean":return s==="true"?{ok:!0,value:!0}:s==="false"?{ok:!0,value:!1}:{ok:!1,reason:'expected "true" or "false"'};case"string":return{ok:!0,value:s};case"null":return s==="null"?{ok:!0,value:null}:{ok:!1,reason:'expected "null"'};case"undefined":return s==="undefined"?{ok:!0,value:void 0}:{ok:!1,reason:'expected "undefined"'};case"bigint":return/^-?(0|[1-9]\d*)n$/.test(s)?{ok:!0,value:BigInt(s.slice(0,-1))}:{ok:!1,reason:"expected an integer followed by n, like 42n"};default:return{ok:!1,reason:`${e} values are not editable`}}}function F(s){return ie.includes(s)}var Ie=80;function De(s,e){return s.length>e?`${s.slice(0,e)}…`:s}function A(s,e=S(s)){switch(e){case"string":return`"${De(String(s),Ie)}"`;case"number":return String(s);case"boolean":return s?"true":"false";case"null":return"null";case"undefined":return"undefined";case"bigint":return`${s.toString()}n`;case"symbol":return s.description?`Symbol(${s.description})`:"Symbol()";case"function":return s.name?`[Function ${s.name}]`:"[Function]";case"array":return s.length===1?"[1 item]":`[${s.length} items]`;case"object":{let t=J(s);if(t==="Date"){let r=s.getTime();return Number.isNaN(r)?"[Invalid Date]":s.toISOString()}if(t==="RegExp")return String(s);if(t==="Map")return`[Map ${s.size}]`;if(t==="Set")return`[Set ${s.size}]`;if(t==="Error")return String(s);if(t==="Promise")return"[Promise]";let n=0;try{n=Object.keys(s).length}catch{n=0}return n===1?"{1 key}":`{${n} keys}`}default:return String(s)}}function U(s){switch(s){case"number":return"num";case"string":return"str";case"boolean":return"bool";case"null":return"null";case"undefined":return"und";case"array":return"arr";case"object":return"obj";case"function":return"fn";case"symbol":return"sym";case"bigint":return"big";case"error":return"err";default:return s}}var Re=/^[A-Za-z_$][A-Za-z0-9_$]*$/;function Z(s,e){let t=N(e),n=s||"window";for(let r of t)n+=Re.test(r)?`.${r}`:`[${JSON.stringify(r)}]`;return n}function q(s,e){if(!T(s))return null;let t;try{t=Object.getOwnPropertyDescriptor(s,e)}catch{return null}return t?{writable:t.writable===!0,enumerable:t.enumerable===!0,configurable:t.configurable===!0,hasGetter:typeof t.get=="function",hasSetter:typeof t.set=="function"}:null}function ee(s,e,t={}){if(!T(e))return[];let n=K(s,{maxDepth:t.maxDepth??6,maxNodes:t.maxNodes??2e3,maxChildren:t.maxChildren??1e3,rootName:t.rootName??"root"}),r=[];for(let i of n.nodes)i.value===e&&r.push(i.path);return r}var ge="0.1.0",xe="helper-explorer-host",be=2147482e3,ye="helper-explorer:v1",ne="helper-explorer:history",Te=760,$e=520,he=360,ce=260,ue=20,te=5,Pe=`
:host { all: initial; }
.panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  color: #e6edf3;
  font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow: hidden;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.55);
}
.titlebar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: #161b22;
  border-bottom: 1px solid #30363d;
  cursor: grab;
  user-select: none;
  flex: 0 0 auto;
}
.titlebar:active { cursor: grabbing; }
.title-glyph { color: #58a6ff; font-weight: bold; }
.title-text { font-weight: bold; letter-spacing: 0.02em; }
.title-version { color: #8b949e; }
.title-spacer { flex: 1 1 auto; }
.btn {
  background: #21262d;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #e6edf3;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
  white-space: nowrap;
}
.btn:hover { background: #30363d; }
.btn:disabled { opacity: 0.45; cursor: default; }
.btn.danger:hover { background: #6e2a2a; }
.body { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.body.minimized { display: none; }
.breadcrumb {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 8px;
  border-bottom: 1px solid #21262d;
  overflow-x: auto;
  white-space: nowrap;
  flex: 0 0 auto;
}
.crumb {
  background: none;
  border: none;
  color: #58a6ff;
  font: inherit;
  padding: 0 2px;
  cursor: pointer;
}
.crumb:hover { text-decoration: underline; }
.crumb-sep { color: #8b949e; }
.main { display: flex; flex: 1 1 auto; min-height: 0; }
.tree-pane {
  display: flex;
  flex-direction: column;
  flex: 1 1 55%;
  min-width: 0;
  border-right: 1px solid #30363d;
}
.tree-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border-bottom: 1px solid #21262d;
  flex: 0 0 auto;
}
.tree-toolbar label { color: #8b949e; display: flex; align-items: center; gap: 3px; cursor: pointer; }
.root-label { color: #8b949e; }
.tree-meta { color: #8b949e; margin-left: auto; }
.tree {
  flex: 1 1 auto;
  overflow: auto;
  padding: 4px 0;
  outline: none;
}
.tree:focus { box-shadow: inset 0 0 0 1px #1f6feb; }
.row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 1px 8px 1px 4px;
  cursor: pointer;
  white-space: nowrap;
}
.row:hover { background: #161b22; }
.row.selected { background: rgba(31, 111, 235, 0.25); box-shadow: inset 2px 0 0 #58a6ff; }
.row.more { color: #8b949e; cursor: default; font-style: italic; }
.toggle { width: 12px; flex: 0 0 12px; color: #8b949e; text-align: center; user-select: none; }
.kind-tag { flex: 0 0 auto; font-size: 10px; padding: 0 3px; border-radius: 3px; background: #21262d; }
.kind-number, .kind-bigint { color: #7ee787; }
.kind-string { color: #a5d6ff; }
.kind-boolean { color: #ffa657; }
.kind-null, .kind-undefined { color: #8b949e; }
.kind-array { color: #d2a8ff; }
.kind-object { color: #79c0ff; }
.kind-function { color: #f778ba; }
.kind-symbol { color: #f0883e; }
.kind-error { color: #f85149; }
.row-name { color: #e6edf3; }
.row-value { color: #8b949e; overflow: hidden; text-overflow: ellipsis; }
.row-badge { color: #d2a8ff; font-size: 10px; }
.row-flag { color: #f0883e; font-size: 10px; }
.detail-pane {
  flex: 1 1 45%;
  min-width: 0;
  overflow: auto;
  padding: 8px;
}
.detail-empty { color: #8b949e; padding: 16px 4px; }
.detail-title { display: flex; align-items: baseline; gap: 6px; margin-bottom: 6px; }
.detail-title .name { font-size: 14px; font-weight: bold; word-break: break-all; }
.detail-fields { margin: 0 0 8px 0; }
.field { display: flex; gap: 8px; padding: 2px 0; border-bottom: 1px solid #161b22; }
.field dt { flex: 0 0 86px; color: #8b949e; }
.field dd { margin: 0; flex: 1 1 auto; word-break: break-all; }
.detail-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.edit-row { display: flex; gap: 6px; align-items: center; margin-top: 8px; }
.edit-row input {
  flex: 1 1 auto;
  min-width: 0;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #e6edf3;
  font: inherit;
  padding: 3px 6px;
}
.edit-error { color: #f85149; margin-top: 4px; min-height: 1.2em; }
.edit-note { color: #8b949e; margin-top: 8px; }
.status-note { color: #7ee787; margin-top: 8px; word-break: break-all; }
.status-note.error { color: #f85149; }
.searchbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  background: #161b22;
  border-top: 1px solid #30363d;
  flex: 0 0 auto;
}
.search-wrap { position: relative; flex: 1 1 auto; min-width: 0; display: flex; }
.search-wrap input, .jump-wrap input {
  flex: 1 1 auto;
  min-width: 0;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #e6edf3;
  font: inherit;
  padding: 3px 6px;
}
.suggestions {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  margin-top: 2px;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 4px;
  max-height: 160px;
  overflow: auto;
  z-index: 10;
}
.suggestion { padding: 3px 6px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.suggestion:hover, .suggestion.active { background: #1f6feb; }
.jump-wrap { display: flex; gap: 4px; flex: 0 1 220px; min-width: 0; }
.search-meta { color: #8b949e; flex: 0 0 auto; }
.search-meta.error { color: #f85149; }
.context-menu {
  position: absolute;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 2px 0;
  min-width: 180px;
  z-index: 20;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
}
.context-item { padding: 3px 10px; cursor: pointer; white-space: nowrap; }
.context-item:hover { background: #1f6feb; }
.context-sep { border-top: 1px solid #30363d; margin: 2px 0; }
.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
}
`;function l(s,e,t,n){let r=s.createElement(e);return t&&(r.className=t),n!=null&&(r.textContent=n),r}var V=class{constructor(e={}){this.win=e.window??globalThis,this.doc=this.win.document,this.root=e.root??this.win,this.rootName=e.rootName??"window",this.storageKey=e.storageKey??ye,this.zIndex=e.zIndex??be,this.autoRefresh=e.autoRefresh??!0,this.refreshInterval=e.refreshInterval??1e3,this.maxDepth=e.maxDepth??8,this.maxChildren=e.maxChildren??1e3,this.maxNodes=e.maxNodes??5e3,this.host=null,this.shadow=null,this.el={},this.mounted=!1,this.hidden=!1,this.minimized=!1,this.expanded=new Set([""]),this.selectedPath=null,this.rows=new Map,this.rowSigs=new Map,this.searchResults=null,this.history=this.loadHistory(),this.suggestionIndex=-1,this.timer=null,this.listeners=new Map,this.watcher=null,this.revealHandler=null,this.aliasCache={path:null,value:void 0,aliases:[]},this.lastBreadcrumbPath=void 0,this.editPath=null}mount(){if(this.mounted)return this;let e=this.doc,t=e.createElement("div");t.id=xe,t.style.position="fixed",t.style.zIndex=String(this.zIndex),t.style.left="24px",t.style.top="24px",t.style.width=`${Te}px`,t.style.height=`${$e}px`,this.shadow=t.attachShadow({mode:"open"});let n=e.createElement("style");return n.textContent=Pe,this.shadow.appendChild(n),this.host=t,this.buildSkeleton(),this.restoreGeometry(),(e.body??e.documentElement).appendChild(t),this.mounted=!0,this.hidden=!1,this.render(),this.updateDetail(),this.startAutoRefresh(),this}destroy(){return this.stopAutoRefresh(),this.host&&this.host.parentNode&&this.host.parentNode.removeChild(this.host),this.host=null,this.shadow=null,this.el={},this.rows.clear(),this.rowSigs.clear(),this.mounted=!1,this.hidden=!1,this}reveal(){return this.mounted?(this.hidden=!1,this.minimized=!1,this.host.style.display="",this.el.body.classList.remove("minimized"),this.timer===null&&this.startAutoRefresh(),this.refresh(),this.el.tree.focus(),this):this.mount()}hide(){return this.mounted?(this.hidden=!0,this.host.style.display="none",this.stopAutoRefresh(),this.saveGeometry(),this):this}isMounted(){return this.mounted}isVisible(){return this.mounted&&!this.hidden}storageGet(e){try{return this.win.localStorage.getItem(e)}catch{return null}}storageSet(e,t){try{this.win.localStorage.setItem(e,t)}catch{}}saveGeometry(){if(!this.host)return;let e=this.host.getBoundingClientRect();this.storageSet(this.storageKey,JSON.stringify({left:Math.round(e.left),top:Math.round(e.top),width:Math.round(e.width),height:Math.round(e.height)}))}restoreGeometry(){let e=this.storageGet(this.storageKey);if(!e)return;let t;try{t=JSON.parse(e)}catch{return}!t||typeof t!="object"||(Number.isFinite(t.left)&&(this.host.style.left=`${t.left}px`),Number.isFinite(t.top)&&(this.host.style.top=`${t.top}px`),Number.isFinite(t.width)&&(this.host.style.width=`${Math.max(he,t.width)}px`),Number.isFinite(t.height)&&(this.host.style.height=`${Math.max(ce,t.height)}px`))}wireDragAndResize(){let{titlebar:e,resizeHandle:t}=this.el,n=null;e.addEventListener("pointerdown",a=>{if(a.target.closest("button"))return;let h=this.host.getBoundingClientRect();n={dx:a.clientX-h.left,dy:a.clientY-h.top};try{e.setPointerCapture(a.pointerId)}catch{}}),e.addEventListener("pointermove",a=>{n&&(this.host.style.left=`${Math.round(a.clientX-n.dx)}px`,this.host.style.top=`${Math.round(a.clientY-n.dy)}px`)});let r=()=>{n&&(n=null,this.saveGeometry())};e.addEventListener("pointerup",r),e.addEventListener("pointercancel",r);let i=null;t.addEventListener("pointerdown",a=>{let h=this.host.getBoundingClientRect();i={x:a.clientX,y:a.clientY,w:h.width,h:h.height};try{t.setPointerCapture(a.pointerId)}catch{}a.preventDefault()}),t.addEventListener("pointermove",a=>{i&&(this.host.style.width=`${Math.max(he,Math.round(i.w+a.clientX-i.x))}px`,this.host.style.height=`${Math.max(ce,Math.round(i.h+a.clientY-i.y))}px`)});let o=()=>{i&&(i=null,this.saveGeometry())};t.addEventListener("pointerup",o),t.addEventListener("pointercancel",o)}buildSkeleton(){let e=this.doc,t=this.shadow,n=l(e,"div","panel");t.appendChild(n);let r=l(e,"div","titlebar");r.appendChild(l(e,"span","title-glyph","⌗")),r.appendChild(l(e,"span","title-text","Helper")),r.appendChild(l(e,"span","title-version",`v${ge}`)),r.appendChild(l(e,"span","title-spacer"));let i=l(e,"button","btn","–");i.title="Minimize";let o=l(e,"button","btn danger","×");o.title="Close",r.appendChild(i),r.appendChild(o),n.appendChild(r);let a=l(e,"div","body");n.appendChild(a);let h=l(e,"div","breadcrumb");a.appendChild(h);let p=l(e,"div","main");a.appendChild(p);let d=l(e,"div","tree-pane");p.appendChild(d);let c=l(e,"div","tree-toolbar");d.appendChild(c);let u=l(e,"button","btn","↻ Refresh");u.title="Re-scan the live tree",c.appendChild(u);let m=l(e,"label"),f=e.createElement("input");f.type="checkbox",f.checked=this.autoRefresh,m.appendChild(f),m.appendChild(e.createTextNode("Auto")),c.appendChild(m),c.appendChild(l(e,"span","root-label",this.rootName));let v=l(e,"span","tree-meta");c.appendChild(v);let b=l(e,"div","tree");b.tabIndex=0,b.setAttribute("role","tree"),d.appendChild(b);let x=l(e,"div","detail-pane");p.appendChild(x);let g=l(e,"div","searchbar");a.appendChild(g);let w=l(e,"div","search-wrap"),y=e.createElement("input");y.type="text",y.placeholder='Search: name~="foo"  kind=number  value>100',y.setAttribute("aria-label","Search the object graph"),w.appendChild(y);let $=l(e,"div","suggestions");$.style.display="none",w.appendChild($),g.appendChild(w);let P=l(e,"button","btn","Search");g.appendChild(P);let k=l(e,"button","btn","Clear");k.style.display="none",g.appendChild(k);let O=l(e,"span","search-meta");g.appendChild(O);let I=l(e,"div","jump-wrap"),C=e.createElement("input");C.type="text",C.placeholder="Jump to path…",C.setAttribute("aria-label","Jump to path"),I.appendChild(C);let X=l(e,"button","btn","Go");I.appendChild(X),g.appendChild(I);let se=l(e,"div","resize-handle");n.appendChild(se),this.el={panel:n,titlebar:r,minBtn:i,closeBtn:o,body:a,breadcrumb:h,treeToolbar:c,refreshBtn:u,autoBox:f,rootLabel:c.querySelector(".root-label"),treeMeta:v,tree:b,detailPane:x,searchbar:g,searchInput:y,suggestions:$,searchGo:P,searchClear:k,searchMeta:O,jumpInput:C,jumpGo:X,resizeHandle:se},i.addEventListener("click",()=>this.toggleMinimize()),o.addEventListener("click",()=>this.hide()),u.addEventListener("click",()=>this.refresh()),f.addEventListener("change",()=>{this.autoRefresh=f.checked,this.autoRefresh?this.startAutoRefresh():this.stopAutoRefresh()}),b.addEventListener("keydown",D=>this.onTreeKeydown(D)),b.addEventListener("contextmenu",D=>this.onTreeContextMenu(D)),P.addEventListener("click",()=>this.runSearch(y.value)),k.addEventListener("click",()=>this.clearSearch()),y.addEventListener("keydown",D=>this.onSearchKeydown(D)),y.addEventListener("input",()=>this.updateSuggestions()),X.addEventListener("click",()=>this.jumpToPath(C.value)),C.addEventListener("keydown",D=>{D.key==="Enter"&&this.jumpToPath(C.value)}),this.wireDragAndResize(),this.buildDetail()}toggleMinimize(){this.minimized=!this.minimized,this.el.body.classList.toggle("minimized",this.minimized),this.saveGeometry()}computeVisibleRows(){if(this.searchResults)return this.searchResults.map(r=>({path:r.path,name:r.name,kind:r.kind,value:r.value,depth:0,childCount:r.childCount,hasChildren:r.hasChildren,truncated:r.truncated,circular:r.circular,error:void 0,inSearch:!0}));let e=[],t=new Set,n=(r,i,o,a)=>{let h=S(r),p=t.has(r),d=_(r,{maxChildren:this.maxChildren});if(e.push({path:i,name:o,kind:h,value:r,depth:a,childCount:d.total,hasChildren:d.total>0&&!p,truncated:d.truncated,circular:p,error:d.error,listed:d}),!(!this.expanded.has(i)||p||d.total===0)){t.add(r);for(let c of d.children){let u=i===""?E([c.name]):`${i}.${E([c.name])}`;n(c.value,u,c.name,a+1)}t.delete(r),d.truncated&&e.push({path:`${i}::more`,name:`… and ${d.total-d.children.length} more`,kind:"more",value:void 0,depth:a+1,childCount:0,hasChildren:!1,truncated:!1,circular:!1,error:void 0,more:!0})}};return n(this.root,"",this.rootName,0),e}rowSignature(e){return[e.name,e.kind,e.error?`err:${e.error}`:A(e.value,e.kind),e.childCount,e.hasChildren?1:0,e.truncated?1:0,e.circular?1:0,e.path===this.selectedPath?1:0,e.depth].join("|")}createRow(e){let t=this.doc,n=l(t,"div","row");n.dataset.path=e.path;let r=l(t,"span","toggle"),i=l(t,"span","kind-tag"),o=l(t,"span","row-name"),a=l(t,"span","row-value"),h=l(t,"span","row-badge"),p=l(t,"span","row-flag");return n.appendChild(r),n.appendChild(i),n.appendChild(o),n.appendChild(a),n.appendChild(h),n.appendChild(p),n.addEventListener("click",d=>{if(!e.more){if(d.target===r){this.toggleExpand(e.path);return}this.searchResults?this.revealPath(e.path):this.select(e.path)}}),n.addEventListener("dblclick",()=>{!e.more&&e.hasChildren&&this.toggleExpand(e.path)}),n.addEventListener("contextmenu",d=>{e.more||(d.preventDefault(),this.select(e.path),this.openContextMenu(d,e.path))}),this.updateRow(n,e,!0),n}updateRow(e,t,n=!1){let r=this.rowSignature(t);if(!n&&this.rowSigs.get(t.path)===r)return;this.rowSigs.set(t.path,r);let[i,o,a,h,p,d]=e.children;e.style.paddingLeft=`${t.depth*14+6}px`,e.classList.toggle("selected",t.path===this.selectedPath),e.classList.toggle("more",!!t.more),i.textContent=t.more?"":t.hasChildren?this.expanded.has(t.path)?"▾":"▸":"·",o.textContent=t.more?"":U(t.kind),o.className=`kind-tag kind-${t.kind}`,a.textContent=t.name,h.textContent=t.error?`⚠ ${t.error}`:t.more?"":A(t.value,t.kind),p.textContent=!t.more&&t.childCount>0&&(t.kind==="array"||t.kind==="object")?`[${t.childCount}]`:"",d.textContent=t.circular?"↺":t.truncated?"…":"",d.title=t.circular?"Circular reference":t.truncated?"Children truncated":""}render(){if(!this.mounted)return;let e=this.el.tree,t=this.computeVisibleRows(),n=new Set(t.map(i=>i.path));for(let[i,o]of[...this.rows])n.has(i)||(o.remove(),this.rows.delete(i),this.rowSigs.delete(i));let r=e.firstChild;for(let i of t){let o=this.rows.get(i.path);o||(o=this.createRow(i),this.rows.set(i.path,o)),o!==r?e.insertBefore(o,r):r=r.nextSibling,this.updateRow(o,i)}this.el.treeMeta.textContent=this.searchResults?`${t.length} results`:`${t.length} rows`,this.renderBreadcrumb()}select(e,t={}){let n=L(this.root,e);return n.ok?(this.selectedPath=e,this.editPath=null,this.render(),this.updateDetail(),t.scrollIntoView&&this.scrollSelectedIntoView(),this.emit("select",e),{ok:!0}):(this.setStatus(n.reason,!0),{ok:!1,reason:n.reason})}getSelected(){return this.selectedPath}revealPath(e){let t=N(e);for(let n=1;n<t.length;n+=1)this.expanded.add(E(t.slice(0,n)));return this.searchResults&&this.clearSearch(),this.select(e,{scrollIntoView:!0})}scrollSelectedIntoView(){let e=this.selectedPath===null?null:this.rows.get(this.selectedPath);if(e&&typeof e.scrollIntoView=="function")try{e.scrollIntoView({block:"nearest"})}catch{}}expand(e){this.expanded.add(e),this.render()}collapse(e){this.expanded.delete(e),this.render()}toggleExpand(e){this.expanded.has(e)?this.collapse(e):this.expand(e)}expandAll(){let e=this.maxNodes,t=[{value:this.root,path:"",depth:0}],n=!1;for(;t.length>0&&!n;){let r=t.shift();if(r.depth>=3)continue;let i=_(r.value,{maxChildren:this.maxChildren});if(e-=i.total,e<0){n=!0;break}this.expanded.add(r.path);for(let o of i.children)o.hasChildren&&t.push({value:o.value,path:r.path===""?E([o.name]):`${r.path}.${E([o.name])}`,depth:r.depth+1})}this.render(),this.setStatus(n?"Expand-all capped at the node budget":"Expanded all (3 levels)",n)}collapseAll(){this.expanded=new Set([""]),this.render()}visibleSelectableRows(){return this.computeVisibleRows().filter(e=>!e.more)}onTreeKeydown(e){let t=this.visibleSelectableRows();if(t.length===0)return;let n=t.findIndex(o=>o.path===this.selectedPath),r=n>=0?t[n]:null,i=!0;switch(e.key){case"ArrowDown":{let o=t[Math.min(t.length-1,n+1)];o&&this.select(o.path,{scrollIntoView:!0});break}case"ArrowUp":{let o=t[Math.max(0,n-1)];o&&this.select(o.path,{scrollIntoView:!0});break}case"ArrowRight":if(r&&r.hasChildren)if(!this.expanded.has(r.path))this.expand(r.path);else{let o=t[n+1];o&&this.select(o.path,{scrollIntoView:!0})}break;case"ArrowLeft":if(r&&this.expanded.has(r.path))this.collapse(r.path);else if(r&&r.path!==""){let o=N(r.path),a=E(o.slice(0,-1));this.select(a,{scrollIntoView:!0})}break;case"Home":this.select(t[0].path,{scrollIntoView:!0});break;case"End":this.select(t[t.length-1].path,{scrollIntoView:!0});break;case"Enter":r&&r.hasChildren?this.toggleExpand(r.path):this.el.editInput?.focus();break;case" ":r&&r.hasChildren&&this.toggleExpand(r.path);break;default:i=!1}i&&e.preventDefault()}openContextMenu(e,t){this.closeContextMenu();let n=this.doc,r=l(n,"div","context-menu"),i=this.el.panel.getBoundingClientRect();r.style.left=`${Math.round(e.clientX-i.left)}px`,r.style.top=`${Math.round(e.clientY-i.top)}px`;let o=[["Copy path JS",()=>this.copyPathExpr(t)],["Copy value",()=>this.copyValue(t)],"sep",["Expand all",()=>this.expandAll()],["Collapse all",()=>this.collapseAll()],"sep",["Snapshot subtree",()=>this.copySnapshot(t)],["Export JSON",()=>this.exportJson(t)]];this.revealHandler&&o.push(["Reveal in watcher",()=>this.revealHandler(t)]);for(let a of o){if(a==="sep"){r.appendChild(l(n,"div","context-sep"));continue}let[h,p]=a,d=l(n,"div","context-item",h);d.addEventListener("click",()=>{this.closeContextMenu(),p()}),r.appendChild(d)}this.el.panel.appendChild(r),this.el.contextMenu=r}closeContextMenu(){this.el.contextMenu&&(this.el.contextMenu.remove(),this.el.contextMenu=null)}buildDetail(){let e=this.doc,t=this.el.detailPane,n=l(e,"div","detail-empty","Select a node in the tree to inspect it.");t.appendChild(n);let r=l(e,"div","detail-content");r.style.display="none",t.appendChild(r);let i=l(e,"div","detail-title"),o=l(e,"span","kind-tag"),a=l(e,"span","name");i.appendChild(o),i.appendChild(a),r.appendChild(i);let h=e.createElement("dl");h.className="detail-fields",r.appendChild(h);let p={},d=[["path","Path"],["kind","Kind"],["value","Value"],["previous","Previous"],["changes","Changes"],["aliases","Aliases"],["descriptor","Descriptor"]];for(let[k,O]of d){let I=l(e,"div","field");I.appendChild(l(e,"dt","",O));let C=l(e,"dd");I.appendChild(C),h.appendChild(I),p[k]=C}let c=l(e,"div","detail-actions");r.appendChild(c);let u=l(e,"button","btn","Copy path JS"),m=l(e,"button","btn","Copy value"),f=l(e,"button","btn","Snapshot"),v=l(e,"button","btn","Export JSON"),b=l(e,"button","btn","Reveal in watcher");b.style.display="none";for(let k of[u,m,f,v,b])c.appendChild(k);let x=l(e,"div","edit-row");x.appendChild(l(e,"span","","Edit"));let g=e.createElement("input");g.type="text",g.setAttribute("aria-label","Edit value");let w=l(e,"button","btn","Apply");x.appendChild(g),x.appendChild(w),r.appendChild(x);let y=l(e,"div","edit-error");r.appendChild(y);let $=l(e,"div","edit-note");r.appendChild($);let P=l(e,"div","status-note");t.appendChild(P),this.el.detailEmpty=n,this.el.detailContent=r,this.el.titleTag=o,this.el.titleName=a,this.el.fieldEls=p,this.el.copyExprBtn=u,this.el.copyValueBtn=m,this.el.snapshotBtn=f,this.el.exportBtn=v,this.el.revealBtn=b,this.el.editRow=x,this.el.editInput=g,this.el.editApply=w,this.el.editError=y,this.el.editNote=$,this.el.statusNote=P,u.addEventListener("click",()=>{this.selectedPath!==null&&this.copyPathExpr(this.selectedPath)}),m.addEventListener("click",()=>{this.selectedPath!==null&&this.copyValue(this.selectedPath)}),f.addEventListener("click",()=>this.copySnapshot(this.selectedPath??"")),v.addEventListener("click",()=>this.exportJson(this.selectedPath??"")),b.addEventListener("click",()=>{this.revealHandler&&this.selectedPath!==null&&this.revealHandler(this.selectedPath)}),w.addEventListener("click",()=>this.applyEdit()),g.addEventListener("keydown",k=>{k.key==="Enter"&&this.applyEdit(),k.key==="Escape"&&this.updateDetail()})}updateDetail(){if(!this.mounted)return;let{detailEmpty:e,detailContent:t,fieldEls:n}=this.el;if(this.selectedPath===null){e.style.display="",t.style.display="none";return}e.style.display="none",t.style.display="";let r=this.selectedPath,i=L(this.root,r),o=N(r),a=o.length>0?o[o.length-1]:this.rootName;if(this.el.revealBtn.style.display=this.revealHandler?"":"none",!i.ok){this.el.titleTag.textContent="err",this.el.titleTag.className="kind-tag kind-error",this.el.titleName.textContent=a,n.path.textContent=r===""?this.rootName:r,n.kind.textContent="—",n.value.textContent=i.reason,n.previous.textContent="—",n.changes.textContent="—",n.aliases.textContent="—",n.descriptor.textContent="—",this.el.editRow.style.display="none",this.el.editNote.style.display="",this.el.editNote.textContent="This path no longer exists in the live tree.";return}let{value:h,parent:p,key:d}=i,c=S(h);this.el.titleTag.textContent=U(c),this.el.titleTag.className=`kind-tag kind-${c}`,this.el.titleName.textContent=a,n.path.textContent=r===""?this.rootName:r,n.kind.textContent=c,n.value.textContent=A(h,c);let u=this.getChangeInfo(r);n.previous.textContent=u?A(u.previous):"—",n.changes.textContent=u?String(u.count):"—";let m=this.getAliases(r,h);n.aliases.textContent=m.length?m.slice(0,te).join(", ")+(m.length>te?` … (+${m.length-te})`:""):"—";let f=p===null?null:q(p,d);n.descriptor.textContent=f?`${f.writable?"writable":"read-only"}${f.enumerable?", enumerable":""}${f.configurable?", configurable":""}${f.hasGetter?", getter":""}${f.hasSetter?", setter":""}`:"—",F(c)?(this.el.editRow.style.display="",this.el.editNote.style.display="none",this.doc.activeElement!==this.el.editInput&&(this.el.editInput.value=Me(h,c)),this.editPath=r):(this.el.editRow.style.display="none",this.el.editNote.style.display="",this.el.editNote.textContent=`Not editable (kind: ${c}).`)}getChangeInfo(e){if(!this.watcher||typeof this.watcher.rows!="function")return null;let t=n=>{if(!Array.isArray(n))return null;let r=n.filter(i=>i&&i.path===e);return r.length===0?null:(r.sort((i,o)=>(o.seq??0)-(i.seq??0)),{previous:r[0].previous,count:r[0].count??r.length})};try{let n=t(this.watcher.rows({filter:e,maxRows:5}));if(n)return n}catch{}try{return t(this.watcher.rows({maxRows:200}))}catch{return null}}getAliases(e,t){if(this.watcher&&typeof this.watcher.aliasesFor=="function")try{let r=this.watcher.aliasesFor(e);if(Array.isArray(r))return r}catch{}if(this.aliasCache.path===e&&this.aliasCache.value===t)return this.aliasCache.aliases;let n=ee(this.root,t,{maxDepth:6,maxNodes:2e3,rootName:this.rootName});return this.aliasCache={path:e,value:t,aliases:n},n}applyEdit(){let e=this.selectedPath;if(e===null)return;let t=L(this.root,e);if(!t.ok){this.setEditError(t.reason);return}let n=S(t.value),r=Q(this.el.editInput.value,n);if(!r.ok){this.setEditError(r.reason);return}let i=this.write(e,r.value);if(!i.ok){this.setEditError(i.reason);return}this.setEditError(""),this.setStatus(`Wrote ${e===""?this.rootName:e} = ${A(i.value,n)}`),this.refresh()}write(e,t){if(this.watcher&&typeof this.watcher.write=="function")try{let n=this.watcher.write(e,t);return n&&typeof n=="object"&&"ok"in n?n:{ok:!1,reason:"watcher.write returned an unexpected result"}}catch(n){return{ok:!1,reason:`watcher.write threw: ${n.message}`}}return W(this.root,e,t)}async copyText(e,t){let n=this.win.navigator;if(n&&n.clipboard&&typeof n.clipboard.writeText=="function")try{return await n.clipboard.writeText(e),this.setStatus(`Copied ${t}`),!0}catch{}try{let r=this.doc.createElement("textarea");r.value=e,r.style.position="fixed",r.style.opacity="0",this.el.panel.appendChild(r),r.select();let i=this.doc.execCommand("copy");if(r.remove(),i)return this.setStatus(`Copied ${t}`),!0}catch{}return this.setStatus(`Clipboard blocked — copy manually: ${e}`,!0),!1}copyPathExpr(e){return this.copyText(Z(this.rootName,e),"path expression")}copyValue(e){let t=L(this.root,e);if(!t.ok)return this.setStatus(t.reason,!0),Promise.resolve(!1);let n=S(t.value),r=n==="string"?t.value:F(n)?A(t.value,n):JSON.stringify(z(t.value,{maxDepth:this.maxDepth,maxNodes:this.maxNodes}));return this.copyText(r,"value")}snapshotSubtree(e=this.selectedPath??""){let t=L(this.root,e);return t.ok?{ok:!0,value:z(t.value,{maxDepth:10,maxNodes:2e3})}:{ok:!1,reason:t.reason}}copySnapshot(e){let t=this.snapshotSubtree(e);return t.ok?this.copyText(JSON.stringify(t.value,null,2),"snapshot JSON"):(this.setStatus(t.reason,!0),Promise.resolve(!1))}exportJson(e=this.selectedPath??""){let t=this.snapshotSubtree(e);if(!t.ok)return this.setStatus(t.reason,!0),!1;let n=JSON.stringify(t.value,null,2),r=this.win.URL;if(r&&typeof r.createObjectURL=="function"&&typeof this.win.Blob=="function")try{let i=new this.win.Blob([n],{type:"application/json"}),o=r.createObjectURL(i),a=this.doc.createElement("a");return a.href=o,a.download=`helper-snapshot-${e===""?"root":e.replace(/[^A-Za-z0-9_.-]+/g,"_")}.json`,this.el.panel.appendChild(a),a.click(),a.remove(),typeof r.revokeObjectURL=="function"&&r.revokeObjectURL(o),this.setStatus(`Exported ${n.length} bytes of JSON`),!0}catch(i){this.setStatus(`Export failed: ${i.message} — copied JSON instead`,!0)}return this.copyText(n,"snapshot JSON"),!1}search(e){return this.el.searchInput.value=e,this.runSearch(e)}runSearch(e){let t=(e??"").trim();if(t==="")return this.clearSearch(),{ok:!0,results:[]};let n=H(this.root,t,{maxDepth:this.maxDepth,maxNodes:this.maxNodes,maxChildren:this.maxChildren,rootName:this.rootName});if(!n.ok)return this.el.searchMeta.textContent=n.reason,this.el.searchMeta.classList.add("error"),n;this.searchResults=n.results,this.el.searchMeta.classList.remove("error");let r=[`${n.results.length} results`,`scanned ${n.scanned} nodes`];return n.capped&&r.push("scan capped"),n.truncated&&r.push("truncated"),this.el.searchMeta.textContent=r.join(" · "),this.el.searchClear.style.display="",this.pushHistory(t),this.hideSuggestions(),this.render(),n}clearSearch(){this.searchResults=null,this.el.searchMeta.textContent="",this.el.searchMeta.classList.remove("error"),this.el.searchClear.style.display="none",this.render()}loadHistory(){try{let e=this.win.localStorage.getItem(ne),t=e?JSON.parse(e):[];return Array.isArray(t)?t.filter(n=>typeof n=="string").slice(0,ue):[]}catch{return[]}}pushHistory(e){this.history=[e,...this.history.filter(t=>t!==e)].slice(0,ue),this.storageSet(ne,JSON.stringify(this.history))}updateSuggestions(){let e=this.el.searchInput.value.trim();if(e===""){this.hideSuggestions();return}let t=this.history.filter(r=>r.toLowerCase().includes(e.toLowerCase())&&r!==e),n=[];if(e.length>=2){let r=H(this.root,`name~="${e.replace(/"/g,"")}"`,{maxDepth:4,maxNodes:500,maxResults:8,rootName:this.rootName});if(r.ok)for(let i of r.results)n.push(i.path)}this.showSuggestions([...new Set([...t,...n])].slice(0,8))}showSuggestions(e){let t=this.el.suggestions;if(t.textContent="",this.suggestionIndex=-1,e.length===0){t.style.display="none";return}for(let n of e){let r=l(this.doc,"div","suggestion",n);r.addEventListener("click",()=>{this.el.searchInput.value=n,this.hideSuggestions(),this.runSearch(n)}),t.appendChild(r)}t.style.display=""}hideSuggestions(){this.el.suggestions.style.display="none",this.suggestionIndex=-1}onSearchKeydown(e){let t=[...this.el.suggestions.children];e.key==="ArrowDown"&&t.length>0?(this.suggestionIndex=Math.min(t.length-1,this.suggestionIndex+1),t.forEach((n,r)=>n.classList.toggle("active",r===this.suggestionIndex)),e.preventDefault()):e.key==="ArrowUp"&&t.length>0?(this.suggestionIndex=Math.max(0,this.suggestionIndex-1),t.forEach((n,r)=>n.classList.toggle("active",r===this.suggestionIndex)),e.preventDefault()):e.key==="Enter"?(this.suggestionIndex>=0&&t[this.suggestionIndex]&&(this.el.searchInput.value=t[this.suggestionIndex].textContent),this.hideSuggestions(),this.runSearch(this.el.searchInput.value)):e.key==="Escape"&&this.hideSuggestions()}jumpToPath(e){let t=(e??"").trim();if(t==="")return{ok:!1,reason:"empty path"};let n=this.revealPath(t);return n.ok||this.setStatus(n.reason,!0),n}renderBreadcrumb(){if(this.lastBreadcrumbPath===this.selectedPath)return;this.lastBreadcrumbPath=this.selectedPath;let e=this.el.breadcrumb;e.textContent="";let t=this.selectedPath===null?[]:N(this.selectedPath),n=l(this.doc,"button","crumb",this.rootName);n.addEventListener("click",()=>this.select("")),e.appendChild(n),t.forEach((r,i)=>{e.appendChild(l(this.doc,"span","crumb-sep","›"));let o=l(this.doc,"button","crumb",r);o.addEventListener("click",()=>this.select(E(t.slice(0,i+1)))),e.appendChild(o)})}startAutoRefresh(){this.stopAutoRefresh(),!(!this.autoRefresh||!this.mounted||this.hidden)&&(this.timer=this.win.setInterval(()=>{if(this.hidden||this.minimized||this.doc.hidden)return;let e=this.doc.activeElement;e===this.el.searchInput||e===this.el.editInput||e===this.el.jumpInput||this.refresh()},this.refreshInterval))}stopAutoRefresh(){this.timer!==null&&(this.win.clearInterval(this.timer),this.timer=null)}refresh(){this.mounted&&(this.render(),this.updateDetail())}setWatcher(e){return this.watcher=e,this.aliasCache={path:null,value:void 0,aliases:[]},this.updateDetail(),this}setRevealHandler(e){return this.revealHandler=typeof e=="function"?e:null,this.updateDetail(),this}on(e,t){return this.listeners.has(e)||this.listeners.set(e,new Set),this.listeners.get(e).add(t),this}off(e,t){let n=this.listeners.get(e);return n&&n.delete(t),this}emit(e,t){let n=this.listeners.get(e);if(n)for(let r of[...n])try{r(t)}catch{}}setRoot(e,t){return this.root=e,t!==void 0&&(this.rootName=t),this.expanded=new Set([""]),this.selectedPath=null,this.searchResults=null,this.aliasCache={path:null,value:void 0,aliases:[]},this.lastBreadcrumbPath=void 0,this.el.rootLabel&&(this.el.rootLabel.textContent=this.rootName),this.render(),this.updateDetail(),this}getRoot(){return this.root}setStatus(e,t=!1){this.el.statusNote&&(this.el.statusNote.textContent=e,this.el.statusNote.classList.toggle("error",!!t))}setEditError(e){this.el.editError&&(this.el.editError.textContent=e)}};function Me(s,e){switch(e){case"string":return s;case"number":return String(s);case"boolean":return s?"true":"false";case"null":return"null";case"undefined":return"undefined";case"bigint":return`${s.toString()}n`;default:return""}}function re(s={}){return new V(s)}var B=globalThis.window??globalThis;if(B.helper?.isMounted?.())B.helper.reveal();else{let s=re({window:B});s.mount(),B.helper=s}})();
