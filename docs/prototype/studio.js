// ViewPass 交互原型。仅在当前窗口内维护模拟数据，不向外发送请求。
const $=sel=>document.querySelector(sel)
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function ico(name,size=16){
 if(!icons[name]) throw Error('找不到图标 '+name)
 return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
}
function btn(action,label,icon='',cls='',attrs=''){
 return `<button data-do="${action}" class="${cls}" ${attrs}>${icon?ico(icon):''}${label}</button>`
}
function ib(action,icon,title,cls=''){
 return btn(action,'',icon,'ib '+cls,`title="${title}" aria-label="${title}"`)
}
const modules=[
 {name:'课程与预约',icon:'Layers',pages:['catalog','filter','quiz','detail','book','cancel']},
 {name:'我的学习',icon:'BookOpen',pages:['study']},
 {name:'个人中心',icon:'UserRound',pages:['account']}
]
const pageMap={
 catalog:['课程目录','/courses','FileText'],
 filter:['筛选抽屉','/courses','PanelRight','catalog'],
 quiz:['选课问卷','/courses','PanelRight','catalog'],
 detail:['课程详情','/courses/:id','FileText'],
 book:['预约弹窗','/courses/:id','AppWindow','detail'],
 cancel:['取消确认','/courses/:id','AppWindow','book'],
 study:['学习记录','/my/classes','FileText'],
 account:['个人资料','/profile','FileText']
}
const scenes={
 catalog:[['有数据','data','Database'],['空数据','empty','Inbox','ok'],['加载中','load','LoaderCircle','ok'],['加载失败','error','CircleAlert','ok'],['长文本','long','Type','ok']],
 filter:[['日期展开','date','CalendarDays','issue']],
 quiz:[['选择方向','quiz','ListChecks']],
 detail:[['课程介绍','detail','BookOpen','ok']],
 book:[['选时段','slot','Clock','ok'],['填写资料','form','FileText','issue'],['校验失败','invalid','CircleAlert','review']],
 cancel:[['二次确认','cancel','TriangleAlert','blocked']],
 study:[['有数据','data','Database'],['空数据','empty','Inbox']],
 account:[['编辑资料','form','UserRound']]
}
const items=Object.entries(scenes).flatMap(([page,rows])=>rows.map(([label,mode,icon,status='todo'],i)=>({
 id:page+i,page,label,mode,icon,status,reason:status==='blocked'?'已有预约的会员样本待核实':'',
 group:modules.findIndex(m=>m.pages.includes(page)),changed:['filter','catalog','book'].includes(page)
})))
const get=id=>items.find(it=>it.id===id)
const group=g=>items.filter(it=>it.group===g)
const pending=it=>!['ok','issue'].includes(it.status)
const progress=g=>group(g).filter(it=>!pending(it)).length
const statuses={todo:'未审查',ok:'已通过',issue:'有问题',review:'待复核',blocked:'受阻'}
const issues=[
 {id:'R18',text:'日期面板的确认按钮被底栏遮挡',scene:'filter0',rect:[57,70,40,16]},
 {id:'R17',text:'通知邮箱标签换行后挤住提交按钮',scene:'book1',rect:[25,53,50,19]}
]
const components=[
 ['课程卡片','CourseCard','catalog','study'],['日期选择器','DatePicker','filter','book'],['预约按钮','BookingButton','detail','study']
]
const devs=[['Monitor','桌面','1440'],['Tablet','平板','768'],['Smartphone','手机','390']]
let current=items[0], device=innerWidth<560?2:0, chosen='inspect', search='', filter='all', historyStack=[], signed=new Set()
let drawing=false, marking, toastTimer, task, dialogMode, baseline='V01', mcp=false, planEnabled=false, loadingTimer, focusedIssue, lastPass
const dlg=$('#popup')
const path=()=>pageMap[current.page][0]+' · '+current.label
const counts=g=>group(g).filter(pending).length
function toast(message){
 clearTimeout(toastTimer)
 $('#toast').textContent=message
 $('#toast').classList.add('show')
 toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2700)
}
function header(){
 $('#header').innerHTML=`<div class="wordmark"><svg width="32" height="32" viewBox="0 0 34 34" aria-hidden="true"><rect x="1" y="1" width="32" height="32" rx="9" fill="#584be6"/><path fill="#c9c8ff" d="M5 11h6l7 11-3 5Z"/><path fill="white" d="M12 22 22 7h7L16 27h-1Z"/></svg>ViewPass</div>
 <span class="vline"></span>
 ${btn('project','森屿学社 <span class="minor">Web</span>'+ico('ChevronsUpDown',14),'FolderOpen','project')}
 ${btn('version','V02 <code>b31e920f</code>'+ico('ChevronDown',14),'GitBranch','version')}
 <div class="grow"></div>
 <span class="online"><i></i>本地预览</span><span class="vline"></span>
 ${btn('connect','ChatGPT','Sparkles','connect'+(planEnabled?' on':''))}
 ${ib('help','CircleHelp','原型使用指南')}`
}
function tree(){
 const view=$('#tree')
 const position=view.scrollTop
 view.innerHTML=modules.map((m,g)=>{
 const active=g===current.group
 const entries=m.pages.map(id=>{
 const [title,url,icon,parent]=pageMap[id]
 const all=items.filter(it=>it.page===id),todo=all.filter(pending)
 const shown=all.filter(it=>!search||[title,url,m.name,it.label,...elements(it).map(r=>r[1])].join(' ').toLowerCase().includes(search.toLowerCase()))
 .filter(it=>filter==='all'||filter==='pending'&&pending(it)||filter==='changed'&&it.changed)
 if(!shown.length)return ''
 const selected=id===current.page
 const status=selected?current.status:all.some(r=>r.status==='issue')?'issue':todo.some(r=>r.status==='blocked')?'blocked':todo.length?'todo':'ok'
 const marker=`<span class="treeStatus ${status}" title="${statuses[status]}">${ico({issue:'CircleAlert',ok:'CircleCheck',blocked:'Ban',todo:'CircleDashed',review:'RefreshCw'}[status],14)}</span>`
 return btn('at:'+shown[0].id,`${title}${marker}`,icon,'leaf '+(parent?'child ':'')+(selected?'selected':''),selected?'aria-current="page"':'')
 }).join('')
 if(!entries)return ''
 return `<section class="branch ${active?'current':''}">${btn('module:'+g,`<b>${m.name}</b>${g===0&&locked?ico("LockKeyhole",12):""}<span class="fraction">${signed.has(g)?'已审完':progress(g)+' / '+group(g).length}</span>${ico(active?'ChevronDown':'ChevronRight',14)}`,m.icon,'groupbutton')}
 ${active?`<div class="progress"><i style="width:${100*progress(g)/group(g).length}%"></i></div>`:''}
 ${active||search||filter!=='all'?`<div class="children">${entries}</div>`:''}</section>`
 }).join('')||'<p class="hint centered">没有匹配的入口</p>'
 view.scrollTop=position
}
function nav(){
 $('#nav').innerHTML=`<div class="navHead"><strong>审查目录</strong>${ib('filterTree','ListFilter','筛选审查目录',filter==='all'?'':'active')}</div>
 <label class="find">${ico('Search')}<input id="find" placeholder="搜索页面、场景" aria-label="搜索页面、场景" value="${esc(search)}"><kbd>/</kbd></label>
 ${filter!=='all'?btn('view:all',(filter==='changed'?'仅看变化':'仅看待审')+'　×','','tag'):''}
 <div id="tree"></div>
 <div class="navFoot">${btn('components','公共组件 <span class="fraction">3</span>','Component')+btn('version','版本对比','GitCompareArrows')}
 <div class="navNote">${ico('HardDrive',14)}交互原型 · 模拟数据</div></div>`
 tree()
}
function toolbar(){
 const [title,url]=pageMap[current.page]
 $('#toolbar').innerHTML=`<div class="tooltop">
 ${ib('left','PanelLeft','审查目录','showLeft')}
 <h1>${title}</h1><code>${url}</code>
 <span class="grow"></span>
 <div class="switch">${devs.map(([icon,label,w],i)=>ib('device:'+i,icon,label+' · '+w+' px',i===device?'selected':'')).join('')}</div>
 <span class="vline"></span>
 ${ib('refresh','RotateCw','重新加载场景')+ib('tools','SquareTerminal','开发者工具')+ib('fullscreen',document.body.classList.contains('wide')?'Minimize':'Maximize','切换专注模式')+ib('right','PanelRight','审查清单','showRight')}
 </div><div class="scenes">${items.filter(it=>it.page===current.page).map(it=>btn('at:'+it.id,it.label,it.icon,it===current?'scene active':'scene',`aria-pressed="${it===current}"`)).join('')}</div>`
}
function canvas(){
 $('#frame').className='d'+device
 $('#preview').innerHTML=webpage(current,current.page==='filter'&&issues[0].applied)
 $('#caption').innerHTML=`<span>${ico(devs[device][0],14)} ${devs[device][1]} · ${devs[device][2]} px</span><i></i>适应画布<i></i>${'中文'}<i></i>会员`
 $('#cover').hidden=true
}
function footer(){
 const st=current.status, has=issues.some(r=>r.scene===current.id&&r.applied&&!r.local)
 $('#bottom').innerHTML=drawing?`<span class="ink">${ico('Scan')} 在预览中拖出矩形或点选位置</span><div class="grow"></div>${btn('stopMark','取消标注')}`:
 `${ib('prev','ChevronLeft','上一项','border')+btn('skip','跳过','SkipForward')+btn('block','受阻','Ban',st==='blocked'?'amber':'')}
 <div class="grow"></div>${btn('mark','标注问题','MessageSquarePlus','border')+btn(has?'verify':st==='issue'?'seeIssue':'pass',has?'本地复核并下一项':st==='issue'?'查看问题':st==='blocked'?'核实受阻原因':'通过并下一项',st==='issue'&&!has?'CircleAlert':'Check','primary')}`
}
function elements(it){
 const lists={
 catalog:[['search','课程搜索','Search','输入框'],['categories','课程分类','List','单选 · 4'],['filter','筛选','SlidersHorizontal','按钮'],...(['data','long'].includes(it.mode)?[['like','收藏课程','Heart','按钮']]:[])],
 filter:[['type','课程类型','CircleDot','单选 · 3'],['date','开课日期','CalendarDays','日期'],['confirm','确认日期','Check','按钮']],
 quiz:[['topic','兴趣方向','CircleDot','单选 · 3'],['submit','查看推荐','ArrowRight','按钮']],
 detail:[['cover','课程封面','Image','图片'],['book','预约试听','CalendarDays','按钮']],
 book:it.mode==='slot'?[['slot','上课时间','Clock','单选 · 3']]:[['subject','课程主题','List','下拉 · 4'],['memo','备注','AlignLeft','输入框'],['method','上课方式','CircleDot','单选 · 2'],['email','通知邮箱','Mail','输入框']],
 cancel:[['dialog','取消提示','Info','文本'],['submit','确认取消','Check','按钮']],
 study:it.mode==='empty'?[]:[['book','预约试听','CalendarDays','按钮']],
 account:[['nickname','昵称','UserRound','输入框']]
 }
 return lists[it.page]
}
function section(title,n,rows){
 return `<section class="inspectGroup"><h3>${title} <span>${n}</span></h3>${rows}</section>`
}
function inspect(){
 const g=current.group
 const modulePages=modules[g].pages
 const numbers=['FileText','AppWindow','PanelRight'].map((type,i)=>`<div><b>${modulePages.filter(p=>pageMap[p][2]===type).length}</b>${['页面','弹窗','抽屉'][i]}</div>`).join('')
 const adjacent=modulePages.filter(id=>pageMap[id][3]===current.page||(current.page==='detail'&&id==='cancel'))
 const fields=elements(current), inputs=fields.filter(f=>!['按钮','图片','文本'].includes(f[3])).length
 const shared=components.map(([title,,...pages],i)=>pages.includes(current.page)?btn('component:'+i,`${title}<small>${pages.length} 页共用</small>${ico('ChevronRight',14)}`,'Component','item violet'):'').filter(Boolean)
 return `<section class="moduleStats"><div class="summaryTitle"><b>${modules[g].name}</b><span>模块概览</span></div><div class="figures">${numbers}</div></section>
 ${current.status==='blocked'?btn('block',esc(current.reason)+' · 重新检查','TriangleAlert','hint amber'):''}
 ${section('当前元素',fields.length,`<p class="micro">表单元素 ${inputs} 个 · 点击定位</p>`+fields.map(([id,text,icon,type])=>btn('locate:'+id,`${text}<small>${type}</small>`,icon,'item')).join(''))}
 ${adjacent.length?section('隐藏入口',adjacent.length,adjacent.map(id=>btn('go:'+id,pageMap[id][0]+`<small>${pageMap[id][2]==='PanelRight'?'抽屉':'弹窗'}</small>`+ico('ChevronRight',14),pageMap[id][2],'item')).join('')):''}
 ${shared.length?section('公共组件',shared.length,shared.join('')):''}`
}
function right(){
 const g=current.group, n=counts(g)
 const list=issues.filter(r=>get(r.scene).group===g)
 const stage=chosen==='inspect'?inspect():chosen==='issues'?`<div class="issueList">${btn('mark','标注当前画面','MessageSquarePlus','border')}
 ${list.map(r=>btn('issue:'+r.id,`<span class="row"><b>${r.id}</b><span class="tag ${r.local?'green':'warning'}">${r.local?'本地已复核':r.applied?'待复核':r.candidate?'有候选':'待处理'}</span></span><strong>${esc(r.text)}</strong><small>${pageMap[get(r.scene).page][0]} · ${get(r.scene).label}</small>`,'','issueCard')).join('')||'<p class="hint">本模块暂无问题</p>'}</div>`:
 `<div class="source"><h3>项目入口</h3><code>src/pages/${current.page}/index.tsx</code><h3>当前样本</h3><code>${current.mode}.json</code><h3>预览状态</h3><p>V02 · b31e920f<br>模拟预览已就绪</p>${btn('tools','开发者工具','SquareTerminal','border')}</div>`
 $('#inspector').innerHTML=`<div class="tabs">${[['inspect','检查清单'],['issues','问题 <em>'+list.length+'</em>'],['source','源码']].map(([k,v])=>btn('tab:'+k,v,'',chosen===k?'active':'')).join('')}</div>
 <div id="rightBody">${stage}</div>
 <div class="sign">${btn('finish',signed.has(g)?'查看模块结论':'完成模块审查','SquareCheckBig','border')}<small>已审 ${progress(g)} / ${group(g).length} 项　·　剩余 ${n} 项</small></div>`
}
function render(){
 header();nav();toolbar();canvas();right();footer()
}
function move(id,record=true){
 if(!get(id))return
 if(current.id!==id&&record)historyStack.push(current.id)
 if(current.page!==get(id).page)draft={}
 if(current.page==='book'&&current.mode!==get(id).mode) delete draft.email
 current=get(id);drawing=false;chosen='inspect';query='';category='全部'
 document.body.classList.remove('left','right');render()
}
function go(page){move(page+'0')}
function next(unseen=true){
 const arr=group(current.group),idx=arr.indexOf(current)
 const rest=arr.slice(idx+1).concat(arr.slice(0,idx)), target=rest.find(it=>!unseen||pending(it))
 if(target)move(target.id)
 else if(!counts(current.group))finish()
 else toast('本模块只剩当前项')
}

// 审查记录、模块结论和问题快照
function modal(title,body,actions='',size=''){
 if(!dlg.open)dlg.showModal()
 dlg.className=size
 dlg.innerHTML=`<header><h2 id="dialogName">${title}</h2>${ib('close','X','关闭对话框')}</header>
 <div class="content">${body}</div>${actions?`<footer class="actions">${actions}</footer>`:''}`
 dlg.scrollTop=0;dlg.querySelector('button').focus({preventScroll:true})
}
const primary=(action,label,icon)=>btn(action,label,icon,'primary')
const cancel=(label='取消')=>btn('close',label,'','border')
const note=(s,icon='Info')=>`<div class="note">${ico(icon)}<span>${s}</span></div>`
const check=(id,text,on=false)=>`<label class="check"><input type="checkbox" id="${id}" ${on?'checked':''}>${text}</label>`
function close(){
 clearTimeout(loadingTimer)
 if(dlg.open)dlg.close()
 if(drawing)stopMark()
}
function finish(){
 const g=current.group
 const missing=group(g).filter(pending)
 const left=group(g).filter(it=>it.status==='issue').length
 const rows=missing.map(it=>btn('jump:'+it.id,pageMap[it.page][0]+' · '+it.label+`<small>${statuses[it.status]}</small>`,'CircleDashed','item')).join('')
 modal(modules[g].name+' · '+progress(g)+' / '+group(g).length+' 项',
  (missing.length?`<p>还有 ${missing.length} 个场景待处理，点击下方条目继续审查。</p>${rows}`:`<p>${left?'已审完，仍有 '+left+' 项问题':'已审完，全部通过'}</p>`)+
  note('V02 固定提交 · 本地试改与复核结果单独记录。'),
  cancel('返回')+(missing.length?primary('jump:'+missing[0].id,'继续审查'):primary('sign',signed.has(g)?'重新打开模块':'确认模块结论','Check')))
}
function setStatus(status){
 current.status=status;signed.delete(current.group)
}
function pass(){
 if(issues.some(r=>r.scene===current.id)||current.status==='issue')return showIssue(issues.find(x=>x.scene===current.id))
 if(current.status==='blocked')return blocked()
 if(current.status!=='ok')lastPass={id:current.id,status:current.status}
 setStatus('ok');render();next();toast('已通过 · 可用 ⌘Z 撤销')
}
function blocked(){
 if(issues.some(r=>r.scene===current.id)){toast('此项已登记问题，请从问题卡继续处理');return}
 const blocked=current.status==='blocked'
 modal(blocked?'检查受阻原因':'标记受阻',`<p>${path()}</p><label>原因<textarea id="reason" maxlength="180" placeholder="例如，缺少已有预约的样本">${esc(current.reason||'')}</textarea></label><span role="alert" class="bad"></span>`,
 cancel()+(blocked?btn('recover','恢复为待复核','','border'):'')+primary('blockSave','保存并跳过'))
}
function startMark(){
 close(); drawing=true;origin=null;marking=null
 const cover=$('#cover')
 cover.innerHTML='';cover.hidden=false
 $('#preview').inert=true
 document.body.classList.remove('left','right');footer()
}
function stopMark(){
 drawing=false;origin=null;$('#cover').hidden=true;$('#preview').inert=false;footer()
}
const box=([x,y,w,h])=>`<div class="markBox" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></div>`
function point(e){
 const r=$('#cover').getBoundingClientRect()
 return [Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)),Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100))]
}
const cover=$('#cover')
let origin
cover.onpointerdown=e=>{
 origin=point(e);cover.setPointerCapture(e.pointerId)
}
cover.onpointermove=e=>{
 if(!origin)return
 const [x,y]=point(e),[a,b]=origin
 marking=[Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)]
 cover.innerHTML=box(marking)
}
cover.onpointercancel=()=>{origin=null;marking=null;cover.innerHTML=''}
cover.onpointerup=e=>{
 if(!origin)return
 cover.onpointermove(e)
 if(marking[2]<2||marking[3]<2)marking=[Math.min(81,Math.max(0,origin[0]-9)),Math.min(89,Math.max(0,origin[1]-5)),18,10]
 origin=null;cover.innerHTML=box(marking)
 modal('标注问题',`<p>${path()}　·　${devs[device][1]}</p><div class="snapshot"></div>
 <label>哪里有问题？<textarea maxlength="300" id="description" placeholder="描述实际效果和你希望看到的变化"></textarea></label>
 <small>包含当前场景、标注区域和示例画面，仅保留在本次演示。</small><div role="alert" class="bad"></div>`,
 cancel()+btn('saveNext','保存并下一项','','border')+primary('save','保存问题','Check'))
 snapshot(capture(),marking)
 $('#description').focus()
}
function capture(){
 const frame=$('#preview'),clone=frame.cloneNode(true)
 clone.removeAttribute('id')
 clone.querySelectorAll('[id]').forEach(el=>{el.removeAttribute('id')})
 clone.querySelectorAll('.located').forEach(el=>el.classList.remove('located'))
 const scroll=[...frame.querySelectorAll('.mBody,.bodyM')].map(el=>el.scrollTop)
 return {clone,w:frame.clientWidth,h:frame.clientHeight,scroll}
}
function snapshot(img,rect){
 const mount=dlg.querySelector('.snapshot')
 if(!mount)return
 const {clone,w,h,scroll}=img, layer=clone.cloneNode(true)
 layer.inert=true;layer.className='evidence'
 const scale=Math.min(mount.clientWidth/w,260/h)
 mount.style.height=(h*scale)+'px';mount.style.width=(w*scale)+'px'
 layer.style.cssText=`width:${w}px;height:${h}px;transform:scale(${scale})`
 layer.insertAdjacentHTML('beforeend',box(rect));mount.append(layer)
 layer.querySelectorAll('.mBody,.bodyM').forEach((el,i)=>el.scrollTop=scroll[i])
}
function saveIssue(advance){
 const text=$('#description').value.trim()
 if(!text){dlg.querySelector('[role=alert]').textContent='请先填写问题描述';$('#description').focus();return}
 const r={id:'R'+(issues.length+17),text,scene:current.id,rect:marking,img:capture(),device}
 issues.push(r);setStatus('issue');close();chosen='issues';right();tree();footer()
 if(advance){next();toast('已保存 '+r.id)}
 else showIssue(r)
}
function evidence(r){
 return r.id==='R18'?'<div class="fragment" inert>'+calendar(false)+'</div>':'<div class="snapshot"></div>'
}
function showIssue(r){
 if(!r)return
 close()
 device=r.device??(r.id==='R18'?2:0)
 if(r.id==='R18')date=15
 if(current.id!==r.scene)move(r.scene)
 else canvas()
 focusedIssue=r;chosen='issues';right();footer()
 if(!r.img&&r.id!=='R18')r.img=capture()
 modal(r.id+' · '+pageMap[current.page][0],`<h3>${esc(r.text)}</h3><p>V02　·　${current.label}　·　${devs[device][2]} px</p>
 ${evidence(r)}
 ${r.local?note('本地 W03 已人工复核，固定提交 V02 的原问题保留。','Check'):r.applied?note('本地修改已模拟加载。请关闭弹窗，在预览中检查后人工复核。'):r.diagnosis?note(esc(r.diagnosis),'Sparkles'):''}`,
 cancel('回到现场')+(r.applied?btn('undoCandidate','撤回试改','Undo2','border'):r.candidate?primary('compare','查看对比','Columns2'):primary('ask','交给 ChatGPT','Sparkles')))
 if(r.id!=='R18')snapshot(r.img,r.rect)
}
let completedHere=0, limited=false
function connect(){
 modal('ChatGPT 账号与协作',`<div class="accountRow"><span class="accountMark">${ico('UserRound')}</span><div><strong>ChatGPT 已登录</strong><small>演示账号 · 个人工作区</small></div>${btn('logout','退出登录','','border')}</div>
 <div class="connection"><div><strong>工作台 → ChatGPT</strong><small>${limited?'已达使用上限 · 模拟':planEnabled?'使用 ChatGPT 套餐 · 模拟':'未授权 · 使用 ChatGPT 套餐'}</small></div>${btn('togglePlan',planEnabled?'暂停使用':'授权套餐','','border')}</div>
 <div class="connection"><div><strong>ChatGPT → ViewPass</strong><small>本地 MCP · ${mcp?'已开启':'已关闭'}</small></div>${btn('toggleMcp',mcp?'关闭':'模拟开启','','border')}</div>
 ${note('登录只验证身份。关闭 AI 协作后仍可人工审查。模拟环境不消耗额度。','ShieldCheck')}`,
 btn('usage','管理用量','Clock',limited?'primary':'border')+cancel('返回工作台')+primary('analyze','分析模块','Layers'))
}
function authorize(kind){
 dialogMode=kind
 const r=focusedIssue
 const repair=kind==='repair'
 const details=kind==='module'?'路由代号、组件关系和变更摘要':r.id+' · '+esc(r.text)
 modal('交给 ChatGPT',`<div class="row"><b>${({module:'分析业务模块',repair:'生成修复候选',diagnose:'分析问题'})[kind]}</b><span class="tag">模拟任务</span></div>
 <p class="hint">森屿学社 Web · V02 · b31e920f</p>
 <div class="materials"><h3>确认本次发送的内容</h3>
 <div class="detailLine">${ico('Check')}<span>${details}</span></div>
 ${kind==='module'?'':check('crop','附带脱敏裁切图')+ (repair?check('code','附带 FilterDrawer.css 布局片段')+`<code>.calendar { overflow: hidden }</code>`+check('sandbox','允许在隔离副本中试改并重放此场景'):'')}</div>
 <label>任务入口<select id="route"><option value="local">从 ViewPass 发起</option><option value="mcp">由 ChatGPT 会话领取（MCP）</option></select></label>
 <div id="permit"></div>
 <details><summary>模拟异常</summary>${check('fail','本次模拟请求失败')}</details><div role="alert" class="bad"></div>`,
 cancel()+(r?.id==='R18'&&kind!=='module'?btn(repair?'justAnalysis':'ask',repair?'只分析':'改为修复','','border'):'')+primary('send','确认发送','Send'))
 updatePermission()
}
function updatePermission(){
 const external=$('#route').value==='mcp'
 const grant=external?mcp:planEnabled
 $('#permit').innerHTML=note(external?'仅本次任务可领取，授权有效期 15 分钟。原型不启动 MCP 服务。':'正式请求会消耗 ChatGPT 额度。请检查超额积分和自动购买设置。本次演示不联网、不扣费。','LockKeyhole')+
 (grant?'':check('allow',external?'模拟开启本机 MCP 并授权此任务':'模拟授权使用 ChatGPT 套餐'))
 dlg.querySelector('[data-do=send]').innerHTML=ico('Send')+(external?'准备任务':'确认发送')
}
function send(){
 const err=dlg.querySelector('[role=alert]')
 if($('#allow')&&!$('#allow').checked){err.textContent='请先授权该入口，或取消并继续本地审查。';return}
 if(dialogMode==='repair'&&!$('#code').checked){err.textContent='生成补丁需要布局片段。也可以选择「只分析」。';return}
 const external=$('#route').value==='mcp'
 if(!external&&limited)return limitInfo()
 if(external)mcp=true;else planEnabled=true
 header()
 task={kind:dialogMode,r:focusedIssue,sandbox:$('#sandbox')?.checked,crop:$('#crop')?.checked,failed:$('#fail').checked,external}
 if(external){
   const id=dialogMode==='module'?'V02-A1':focusedIssue.id+'-2'
   modal('等待 ChatGPT 领取',`<p>在已连接的 ChatGPT 桌面会话中使用以下指令。</p><div class="command">处理 ViewPass 任务 ${id}，仅使用本次获准的材料，把结果写回原任务。</div>${note('模拟 MCP 已准备。此时 ChatGPT 还没有读取材料。')}`,cancel('撤销授权')+primary('claim','模拟领取并回写'))
 }else executeTask()
}
function executeTask(){
 modal(task.external?'ChatGPT 已领取':'ChatGPT 分析中',`<p class="processing">${ico('LoaderCircle',22)} ${task.kind==='repair'?'正在检查筛选抽屉的样式…':'正在整理依据…'}</p><small>本地模拟 · 可停止演示</small>`,cancel('停止演示'))
 loadingTimer=setTimeout(()=>{
   const {kind,r,sandbox,crop,failed}=task
   if(failed)return modal('连接失败',`<p>模拟请求未发出，材料已保留。可重新发送，或返回人工审查。</p>`,cancel('返回工作台')+primary('retryTask','重试','RefreshCw'))
   if(!task.external)completedHere++
   if(kind==='module')return modal('业务拆分建议',`<p>V02 · 来自目录与引用关系的模拟建议</p><div class="proposal"><s>功能页</s> → <b>课程与预约</b><p>课程目录和课程详情共用课程标识。建议将筛选抽屉和选课问卷归入课程目录，将预约与取消确认归入课程详情。</p><code>/courses → /courses/:id</code></div>${note('当前目录已采用这一分组。可锁定归属，后续扫描保留人工选择。')}`,cancel('暂不处理')+primary('lockGroup','锁定此分组','LockKeyhole'))
   if(kind==='diagnose'){
    r.diagnosis=(crop?'含裁切图。':'只分析描述。')+(r.id==='R18'?'检查固定底栏与日期面板的安全间距。':'建议在同一视口复现，检查父容器的尺寸、换行及溢出规则。当前示例未定位具体源码。')
    return showIssue(r)
   }
   if(!sandbox)return modal('已生成补丁',diff()+note('尚未执行。只在本机隔离副本中模拟试改，原项目保持不变。'),cancel('丢弃')+primary('sandbox','允许隔离试改'))
   compare()
 },650)
}
function diff(){
 return `<div class="diff"><code>src/pages/filter/FilterDrawer.css</code><pre><s>− .calendar { overflow: hidden }</s><b>+ .calendar { overflow: auto }
+ .drawer-body { padding-bottom: 72px }</b></pre></div>`
}
function compare(){
 focusedIssue.candidate=true;right()
 modal('R18 · 修复对比',`<h3>日期面板的确认按钮被底栏遮挡</h3><p>390 × 844　·　同一会员与日期　·　仅影响筛选抽屉</p>
 <div class="pair"><div><b>修复前 · V02</b><div class="fragment" inert>${calendar(false)}</div></div>
 <div><b class="green">候选 · 隔离副本</b><div class="fragment" inert>${calendar(true)}</div></div></div>
 ${diff()}${note('应用后回到当前抽屉。本地复核与版本验收分别记录。','ShieldCheck')}`,
 btn('discard','丢弃候选')+cancel('稍后处理')+primary('apply','应用到本地副本','Check'),'large')
}
function applyPatch(){
 focusedIssue.applied=true;focusedIssue.candidate=false;close();canvas();footer();right()
 toast('W03 已热更新 · 请在当前画面复核')
}
function verify(){
 const r=issues.find(x=>x.applied&&x.scene===current.id)
 if(!r)return
 r.local=true;right();footer();next();toast('已记录本地复核 · V02 原结论保留')
}

// 次级工作流
function versions(){
 const data=baseline==='V01'?[['filter','日期面板改用了固定底栏'],['book','通知邮箱文案变长'],['catalog','新增两处课程卡片']]:[['filter','候选版本调整了日期面板间距']]
 modal('版本对比',`<p>森屿学社 Web　/　固定提交独立记录</p>
 <div class="versions"><div><small>比较基准</small><select id="baseline" aria-label="比较基准"><option value="V01">V01 · 春季版</option><option value="V03">V03 · 日期调整</option></select><code>${baseline==='V01'?'tag v1.0 · a80c1f41':'commit · c7d392be'}</code></div>
 ${ico('ArrowRight')}<div><small>审查版本</small><strong>V02 · 改版候选</strong><code>feature · b31e920f</code></div></div>
 <h3>受影响的入口 · ${data.length}</h3>
 ${data.map(([pg,why])=>btn('jump:'+pg+'0',`<span><b>${pageMap[pg][0]}</b><small>${why}</small></span>${ico('ChevronRight')}`,'','result')).join('')}
 ${note('比较只影响当前展示的差异，保留 V02 的人工审查记录。')}`,cancel('返回')+primary('changed','只看变化','ListFilter'))
 $('#baseline').value=baseline
}
function component(i=0){
 const [name,code,...pages]=components[i]
 modal('公共组件',`<div class="choicesRow">${components.map(([v],idx)=>btn('component:'+idx,v,'',idx===i?'picked':'')).join('')}</div>
 <div class="row"><h3>${name}</h3><code>${code}.tsx</code></div>
 <div class="sample">${i===0?`<img src="${art[1]}" alt="图形与空间"><div><b>构成之美：图形与空间</b><p>林念 · 12 节课</p></div>`:i===1?`<div class="fragment" inert>${calendar(true)}</div>`:'<span class="bookSample">预约试听</span><span class="bookSample off">已约满</span>'}</div>
 <h3>页面中的使用位置</h3>${pages.map(pg=>btn('jump:'+pg+'0',pageMap[pg][0]+'<small>'+pageMap[pg][1]+'</small>'+ico('ChevronRight',14),'FileText','item')).join('')}
 ${note('共用组件可集中查看。不同容器内的布局和交互仍需分别核对。')}`,cancel('回到原项'))
}
function tool(tab='Console'){
 const response={Console:'[mock] GET '+pageMap[current.page][1]+' · '+current.mode+'\n[preview] '+path(),Elements:'<main class="mori">\n  <header> 森屿学社 </header>\n  <section> '+path()+' </section>\n</main>',Network:'GET /api/courses　·　'+({load:'pending',error:'500',empty:'200 · []'}[current.mode]||'200 · mock')}
 modal('开发者工具 · 模拟',`<div class="choicesRow">${Object.keys(response).map(v=>btn('devtab:'+v,v,'',tab===v?'picked':'')).join('')}</div>
 <pre class="terminal">${esc(response[tab])}</pre>
 ${note('原型展示当前页面的模拟信息，不执行命令。桌面应用计划打开被审网页的 Chromium DevTools。')}`,cancel('回到预览'))
}
function locate(id){
 document.body.classList.remove('right')
 const el=$('#preview [data-el="'+id+'"]')
 if(!el){toast('当前画面没有这个元素，重置场景后再试');return}
 el.scrollIntoView({block:'nearest',behavior:'instant'})
 el.classList.add('located');setTimeout(()=>el.classList.remove('located'),2100)
}
function undo(){
 if(!lastPass||get(lastPass.id).status!=='ok')return toast('暂无可撤销的通过记录')
 move(lastPass.id);setStatus(lastPass.status);lastPass=null;render();toast('已撤销上一次通过')
}
let locked=false
function project(){
 modal('森屿学社 Web',`<p>本地示例项目　·　V02 改版候选</p>
 ${modules.map((m,g)=>btn('jump:'+m.pages[0]+'0',m.name+`<small>${progress(g)} / ${group(g).length} 已审</small>`,m.icon,'item')).join('')}
 ${note('本轮按模块续审，已通过与有问题都计入已审。切换项目与创建版本不在本次模拟范围内。')}`,
 btn('version','版本对比','GitCompareArrows','border')+primary('analyze',locked?'重新分析模块':'分析模块','Sparkles'))
}
function limitInfo(){
 modal('已达使用上限',`<p>可能是 ViewPass 的应用限额，也可能是 ChatGPT 套餐限额。请在官方用量页核对。</p>
 ${note('已暂停工作台主动请求。问题和审查进度仍保留，不会自动重试。','CircleAlert')}`,cancel('继续本地审查')+primary('usage','管理用量','ArrowUpRight'))
}
function usage(){
 modal('管理 ChatGPT 用量',`<div class="proposal">
 <div class="row"><b>本次演示 · 已完成的主动请求</b><strong>${completedHere} 次</strong></div>
 <div class="row"><span>账号剩余额度</span><b>在 ChatGPT 查看</b></div></div>
 <p>正式版将打开 ChatGPT 的「设置 → 用量」。账号和应用可能有各自的限制，本机请求次数不能用来推算余额。</p>
 ${note('要避免超额付费，请检查应用使用额外积分和自动购买设置。此处仅模拟流程，不读取账号或修改付费设置。')}
 ${btn('limit',limited?'模拟恢复可用':'模拟达到限额','CircleAlert','border')}`,cancel('返回工作台')+primary('connect','返回协作设置'))
}
function help(){
 modal('试用 ViewPass',`<p>这是本地交互原型。刷新即可重置，所有项目、账号和修复均为示例。</p>
 <div class="guide"><b>01　切换场景</b><p>查看空数据、长文本或加载失败。从右侧清单直接打开隐藏入口。</p>
 <b>02　标注与修复</b><p>点「标注问题」拖出矩形并保存。要看完整的修复对比，打开示例问题 R18。</p>
 <b>03　人工复核</b><p>复核本地修改后继续下一项。逐项确认，再手动完成模块审查。</p></div>
 <p><kbd>/</kbd> 搜索　<kbd>Esc</kbd> 返回　<kbd>⌘ Z</kbd> 撤销通过</p>`,cancel('开始审查')+primary('issue:R18','体验 R18 修复','ArrowRight'))
}
function jump(id){
 close();filter='all';search='';move(id)
}
function changeScene(id){
 if(!id)return
 move(id)
}
const handlers={
 limit:()=>{limited=!limited;if(limited)limitInfo();else usage()},
 close,help,project,connect,usage,finish,pass,apply:applyPatch,compare,verify,versions,version:versions,
 left:()=>document.body.classList.add('left'),
 right:()=>document.body.classList.add('right'),
 hide:()=>document.body.classList.remove('left','right'),
 filterTree:()=>modal('筛选审查目录',`<div class="menuOptions">${[['all','全部入口'],['pending','仅看待审'],['changed','仅看变化']].map(([key,val])=>btn('view:'+key,val,filter===key?'CircleCheck':'Circle',filter===key?'active':'')).join('')}</div>`),
 view:k=>{filter=k;close();nav()},
 changed:()=>{filter='changed';search='';close();nav();if(innerWidth<=820)handlers.left();toast('已筛选变化入口 · 相对 '+baseline)},
 module:g=>jump(modules[g].pages[0]+'0'), jump,at:changeScene,go,locate,
 tab:t=>{chosen=t;right()},
 tools:()=>tool(),devtab:tool,components:()=>component(),component:i=>component(+i),
 device:d=>{device=+d;toolbar();canvas()},
 fullscreen:()=>{document.body.classList.toggle('wide');toolbar()},
 refresh:()=>{query='';category='全部';draft={};date=15;canvas();toast('已重置当前场景')},
 prev:()=>historyStack.length?move(historyStack.pop(),false):toast('已是第一个访问的场景'),
 skip:()=>{next(false);toast('已跳过，不改变原结论')},
 block:blocked,
 blockSave:()=>{
  const reason=$('#reason').value.trim()
  if(!reason){dlg.querySelector('[role=alert]').textContent='请填写受阻原因';return}
  current.reason=reason;setStatus('blocked');close();render();next(false)
 },
 recover:()=>{current.reason='';setStatus('review');close();render();toast('请重新核对该场景')},
 sign:()=>{const g=current.group;if(counts(g))return;signed.has(g)?signed.delete(g):signed.add(g);close();render();toast(signed.has(g)?'已记录模块结论':'模块已重新打开')},
 mark:startMark,stopMark,save:()=>saveIssue(false),saveNext:()=>saveIssue(true),
 seeIssue:()=>showIssue(issues.find(r=>r.scene===current.id)),issue:id=>showIssue(issues.find(r=>r.id===id)),
 ask:()=>authorize(focusedIssue.id==='R18'?'repair':'diagnose'),
 justAnalysis:()=>authorize('diagnose'),analyze:()=>authorize('module'),
 logout:()=>askLogout(),signout:()=>leaveStudio(),
 togglePlan:()=>{if(!planEnabled)return planDialog();planEnabled=false;header();connect()},approvePlan:()=>{planEnabled=true;header();connect()},toggleMcp:()=>{mcp=!mcp;connect()},
 send,claim:executeTask,retryTask:()=>{task.failed=false;executeTask()},sandbox:compare,
 lockGroup:()=>{locked=true;close();tree();toast('已锁定「课程与预约」分组')},
 discard:()=>{focusedIssue.candidate=false;close();right();toast('已丢弃候选，原问题保留')},
 undoCandidate:()=>{focusedIssue.applied=false;focusedIssue.local=false;close();render();toast('已撤回本次模拟修改')},
 // 演示网页内部的动作
 retry:()=>{move('catalog0');toast('已使用正常样本重试')},
 cat:v=>{category=v;canvas()},
 course:i=>{course=+i;go('detail')},
 like:(i,el)=>{i=+i;favorites.has(i)?favorites.delete(i):favorites.add(i);el.classList.toggle('liked',favorites.has(i));el.setAttribute('aria-pressed',favorites.has(i))},
 day:(v,el)=>{date=+v;$('#preview .picked')?.classList.remove('picked');el.classList.add('picked')},
 confirmDate:()=>toast('已选择 12 月 '+date+' 日'),
 recommend:()=>{const v=draft.topic;go('catalog');category=v||'设计';canvas()},
 backPage:()=>go(pageMap[current.page][3]||'catalog'),
 cancelBook:()=>{go('detail');toast('已模拟取消预约')},
 saveProfile:()=>toast('资料已模拟保存'),
 reserve:()=>{
  const email=$('#preview input[type=email]')
  if(!email?.value||!email.validity.valid){const value=email.value;move('book2');draft.email=value;canvas();return}
  go('study');toast('已模拟提交预约')
 }
}
document.addEventListener('click',e=>{
 if(!activeSession())return
 const el=e.target.closest('button[data-do]')
 if(!el||el.disabled||el.closest('.fragment,.evidence'))return
 if(drawing&&!dlg.open&&!['stopMark'].includes(el.dataset.do)){toast('请先完成或取消标注');return}
 const [action,param]=el.dataset.do.split(':')
 if(handlers[action])handlers[action](param,el)
})
document.addEventListener('input',e=>{
 if(!activeSession())return
 const el=e.target
 if(dlg.open&&dlg.contains(el)){
   const warning=dlg.querySelector('[role=alert]')
   if(warning)warning.textContent=''
 }
 if(el.id==='find'){search=el.value.trim();tree()}
 if(el.id==='webSearch'){
   query=el.value
   if($('#tiles'))$('#tiles').innerHTML=tiles(current.mode==='long')
 }
 if(el.name&&el.closest('#preview'))draft[el.name]=el.value
})
document.addEventListener('change',e=>{
 if(!activeSession())return
 if(e.target.id==='route')updatePermission()
 if(e.target.id==='baseline'){baseline=e.target.value;versions()}
})
dlg.addEventListener('cancel',e=>{e.preventDefault();close()})
document.addEventListener('keydown',e=>{
 if(!activeSession()||e.isComposing||dlg.open)return
 if(e.key==='Escape'){if(drawing)stopMark();handlers.hide();if(document.body.classList.contains('wide'))handlers.fullscreen();return}
 if(e.target.matches('input,select,textarea')||drawing)return
 if(e.key==='/'){e.preventDefault();if(innerWidth<=820)handlers.left();$('#find').focus()}
 if(e.key.toLowerCase()==='z'&&(e.metaKey||e.ctrlKey)){e.preventDefault();undo()}
})
